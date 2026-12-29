import { describe, expect, it } from 'vitest';
import { playRandomGame } from '../scripts/random-player.ts';
import { newGame, positionAtTrigger } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import { current, perform, startSession } from '../src/session.ts';
import { cardMoves, placesOf } from '../src/ui/cardMoves.ts';
import { opponentFrames, replayFrames } from '../src/ui/opponentTurn.ts';
import { describeReveal } from '../src/ui/text.ts';
import { arrange, endTurn } from './helpers.ts';

it.each(['nemesis', 'nemesis-hard'] as const)('stops at the trigger on the way to the real result, against %s', (mode) => {
  let stops = 0;
  for (let seed = 0; seed < 60; seed++) {
    let before = newGame(seed, mode, 200);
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
    }, mode, 200);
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
