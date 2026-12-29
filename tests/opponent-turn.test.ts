import { describe, expect, it } from 'vitest';
import { playRandomGame } from '../scripts/random-player.ts';
import { BASE_SETS } from '../src/data/sets.ts';
import { newGame, positionAtTrigger } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import type { Session } from '../src/session.ts';
import { current, perform, startSession } from '../src/session.ts';
import { cardMoves, placesOf } from '../src/ui/cardMoves.ts';
import { opponentFrames, replayFrames } from '../src/ui/opponentTurn.ts';
import { describeReveal, opponentSummary } from '../src/ui/text.ts';
import { arrange, endTurn, WITH_FALLEN } from './helpers.ts';

it.each(['nemesis', 'nemesis-hard'] as const)('stops at the trigger on the way to the real result, against %s', (mode) => {
  let stops = 0;
  for (let seed = 0; seed < 60; seed++) {
    const sets = seed % 2 ? WITH_FALLEN : BASE_SETS;
    let before = newGame(seed, mode, 200, sets);
    playRandomGame(seed, 'saver', (after, action) => {
      const at = positionAtTrigger(before, action);
      if (at) {
        stops++;
        // The same history, so the same cards and the same luck.
        expect(after.log.slice(0, at.log.length)).toEqual(at.log);
        expect(at.log.at(-1)).toMatchObject({ type: 'trigger', card: at.row.find((card) => card !== null) });
        const places = placesOf(at);
        for (const { card, from, to } of cardMoves(at, after, { type: 'choose', card: null })) {
          expect(places[card]).toBe(from);
          places[card] = to;
        }
        expect(places).toEqual(placesOf(after));
        const { lines } = describeReveal(at, after);
        expect(lines.join(' ')).not.toMatch(/undefined|NaN|: \.|: ,/);
      }
      before = after;
    }, mode, 200, sets);
  }
  expect(stops).toBeGreaterThan(500);
}, 60_000);

it('has no trigger to stop at against Samael', () => {
  const start = arrange({});
  expect(positionAtTrigger(start, { type: 'endTurn' })).toBeNull();
  expect(opponentFrames(start, endTurn(start))).toHaveLength(1);
});

describe('what the trigger card means', () => {
  /** The two rightmost cards are discarded; `drawn` arrives on the left, the trigger last. */
  const reveal = (trigger: string, row: string[], more: Partial<Parameters<typeof arrange>[0]> = {}) => {
    const start = arrange({ mode: 'nemesis', row: [...row, 'mephit', 'mephit'], centerDeck: ['shadow-star', 'void-initiate', 'muramasa', trigger, 'temple-librarian'], ...more });
    const at = positionAtTrigger(start, { type: 'endTurn' })!;
    const after = endTurn(start);
    const { lines, targets } = describeReveal(at, after);
    return { lines, targets: targets.map((card) => (at as GameState).cards[card]) };
  };
  const HEROES = ['wolf-shaman', 'arha-initiate', 'seer-of-the-forked-path', 'demon-slayer'];

  it('Monster', () => {
    expect(reveal('mephit', ['earth-tyrant', ...HEROES.slice(0, 3)])).toEqual({
      lines: ['A Monster: it defeats the Monster with the highest cost: Earth Tyrant, for 5 Honor.'],
      targets: ['earth-tyrant'],
    });
  });

  it('a Construct with nothing to lose, and one with something', () => {
    const first = reveal('watchmakers-altar', HEROES);
    expect(first.lines[0]).toBe('A Construct: you would lose your Constructs, but you have none.');
    expect(first.targets).toEqual(['watchmakers-altar']);
    const second = reveal('watchmakers-altar', HEROES, { constructs: ['snapdragon'] });
    expect(second.lines[0]).toBe('A Construct: you lose all your Constructs.');
    expect(second.targets).toEqual(['watchmakers-altar', 'snapdragon']);
  });

  it('Void, in both difficulties', () => {
    const deck = ['militia', 'militia', 'apprentice', 'apprentice', 'apprentice'];
    const { lines, targets } = reveal('demon-slayer', HEROES.slice(0, 3).concat('spike-vixen'), { deck });
    expect(lines[0]).toBe('Void: it gains 5 Honor.');
    expect(lines[1]).toMatch(/^You lose 2 random cards from your Hand: \w+ and \w+\.$/);
    expect(targets).toHaveLength(2);
    const hard = reveal('demon-slayer', HEROES.slice(0, 3).concat('spike-vixen'), { deck, mode: 'nemesis-hard', honorTokens: { player: 9, opponent: 0 } });
    expect(hard.lines[0]).toBe('Void: it steals 5 Honor from you.');
  });

  it('Enlightened', () => {
    expect(reveal('temple-librarian', ['wolf-shaman', 'arha-initiate', 'demon-slayer', 'earth-tyrant'], { centerDeck: ['arha-initiate', 'muramasa', 'wolf-shaman', 'temple-librarian', 'spike-vixen'] })).toEqual({
      lines: ['Enlightened: it takes the two cards on the right: Earth Tyrant and Demon Slayer, for 5 Honor.'],
      targets: ['earth-tyrant', 'demon-slayer'],
    });
  });

  it('nothing to take', () => {
    const { lines, targets } = reveal('yggdrasil-staff', ['earth-tyrant', 'sea-tyrant', 'corrosive-widow', 'muramasa'], {
      centerDeck: ['shadow-star', 'yggdrasil-staff', 'shadow-star'],
    });
    expect(lines[1]).toBe('Lifebound: it takes the Hero with the highest cost. There is none, so it gains 5 Honor instead.');
    expect(targets).toEqual([]);
  });
});

it('replays the last turn that ended, with the broken tie', () => {
  expect(replayFrames(startSession(1, 'nemesis'))).toEqual([]);
  for (let seed = 0; seed < 300; seed++) {
    let session = startSession(seed, 'nemesis');
    for (const action of playRandomGame(seed, 'saver', undefined, 'nemesis').actions) {
      const before = session;
      session = perform(session, action);
      if (current(before).pending?.step.do !== 'breakTie') continue;
      const frames = replayFrames(session);
      expect(frames).toHaveLength(5);
      expect(frames[0]!.state).toBe(session.states.at(-3));
      expect(frames[2]!.reveal!.lines.at(-1)).toMatch(/There is a tie, so you choose\.$/);
      expect(frames.at(-1)!.state).toBe(current(session));
      return;
    }
  }
  throw new Error('No tie found');
});

describe('with Return of the Fallen', () => {
  const QUIET = ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'tormented-soul'];
  const at = (centerDeck: string[], more: Partial<Parameters<typeof arrange>[0]> = {}) =>
    arrange({ sets: WITH_FALLEN, row: QUIET, deck: Array(9).fill('mystic'), centerDeck, ...more });

  it("stops at Ravenous Gorph before its Fate, on Samael's turn", () => {
    const start = at(['shadow-star', 'ravenous-gorph']);
    const frames = opponentFrames(start, endTurn(start));
    expect(frames).toHaveLength(3);
    const [stop, , end] = frames;
    expect(stop!.state.row[1]).toBe(frames[1]!.fate); // One more card came in after it.
    expect(stop!.state.row).not.toEqual(end!.state.row);
    expect(opponentSummary(end!.state)).toMatch(/ Ravenous Gorph banished .+\.$/);
  });

  it("reads the Nemesis's trigger first, then stops at the Fate", () => {
    // Gorph is the trigger: a Monster, so it defeats the only one left, which is Gorph itself.
    const start = at(['shadow-star', 'mephit', 'ravenous-gorph', 'muramasa'], { mode: 'nemesis' });
    const frames = opponentFrames(start, endTurn(start));
    expect(frames[1]!.reveal!.card.id).toBe('ravenous-gorph');
    expect(frames.at(-1)!.state.log.map(({ type }) => type)).toContain('fate');
  });

  it("goes on with the opponent's turn once Dhartha's Retreat is answered, and replays it", () => {
    const start = at(['shadow-star', 'muramasa', 'snapdragon', 'mephit'], { mode: 'nemesis', constructs: ['dharthas-retreat'] });
    let session: Session = { seed: 1, mode: 'nemesis', honorPool: 50, sets: WITH_FALLEN, eventPile: false, actions: [], states: [start] };
    session = perform(session, { type: 'endTurn' });
    expect(opponentFrames(start, current(session))).toHaveLength(1);
    expect(current(session).pending!.step.do).toBe('chooseOne');
    const asked = current(session);
    session = perform(session, { type: 'pick', option: 0 });
    const frames = opponentFrames(asked, current(session), { type: 'pick', option: 0 });
    expect(frames[1]!.reveal).toBeDefined();
    expect(replayFrames(session)).toHaveLength(1 + 1 + frames.length);
    // The next turn's own moves are not part of the replay.
    const later = perform(session, { type: 'playCard', card: current(session).hand[0]! });
    expect(replayFrames(later)).toEqual(replayFrames(session));
  });
});
