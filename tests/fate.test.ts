import { describe, expect, it } from 'vitest';
import { playRandomGame } from '../scripts/random-player.ts';
import { ALL_SETS } from '../src/data/sets.ts';
import { newGame } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import { definition } from '../src/engine/state.ts';
import { act, arrange as arrangeBase, choose, endTurn, names, options, pick } from './helpers.ts';

type Layout = Parameters<typeof arrangeBase>[0];
const QUIET = ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'tormented-soul'];
/** The center deck's last card is drawn first. Every other card is out of the way. */
const arrange = (layout: Layout) =>
  arrangeBase({ sets: ALL_SETS, row: QUIET, centerDeck: [], deck: Array(12).fill('mystic'), power: 20, ...layout });
/** Defeats Tormented Soul, on the far right, so the given cards arrive on the left. */
const reveal = (centerDeck: string[], layout: Layout = {}) =>
  act(arrange({ ...layout, centerDeck }), 'defeat', 'tormented-soul');
const fates = (state: GameState) =>
  state.log.flatMap((entry) => (entry.type === 'fate' ? [definition(state, entry.card).id] : []));
const row = (state: GameState) => names(state, state.row);

describe('each Fate', () => {
  it('Arbiter of Fate: you may banish a card from your hand or discard pile', () => {
    const asked = reveal(['arbiter-of-fate'], { hand: ['apprentice'], discard: ['militia'] });
    expect(options(asked)).toEqual(['apprentice', 'militia', 'mystic']); // After the reward's draw.
    expect(names(asked, choose(asked, 'militia').box)).toContain('militia');
    expect(choose(asked, null).pending).toBeNull();
  });

  it('Askara of Fate: you may draw a card', () => {
    const asked = reveal(['askara-of-fate']);
    expect(asked.hand).toHaveLength(1);
    expect([pick(asked, 0).hand.length, pick(asked, 1).hand.length]).toEqual([2, 1]);
  });

  it('Reclamax: you may put a Construct from your discard pile into your hand', () => {
    const asked = reveal(['reclamax'], { discard: ['muramasa', 'militia'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['muramasa'], true]);
    expect(names(asked, choose(asked, 'muramasa').hand)).toEqual(['mystic', 'muramasa']);
    expect(reveal(['reclamax'], { discard: ['militia'] }).pending).toBeNull();
  });

  it('Stone Circle: you may put a free Mystic on top of your deck', () => {
    const asked = reveal(['stone-circle']);
    expect([options(asked), asked.pending!.optional]).toEqual([['mystic'], true]);
    const after = choose(asked, 'mystic');
    expect([after.deck.length, after.runes, after.piles.mystic!.length]).toEqual([
      asked.deck.length + 1, 0, asked.piles.mystic!.length - 1,
    ]);
  });

  it('Ravenous Gorph: banishes the cards beside it', () => {
    const start = arrange({ row: ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'avatar-of-the-fallen'], centerDeck: ['shadow-star', 'muramasa', 'ravenous-gorph'] });
    const after = act(start, 'defeat', 'avatar-of-the-fallen');
    const done = choose(after, null); // The Avatar's reward comes first.
    expect(fates(after)).toEqual([]);
    // It arrives on the far left, so only its right neighbor goes.
    expect(row(done)).toEqual(['muramasa', 'ravenous-gorph', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker']);
    expect(names(done, done.void)).toEqual(['avatar-of-the-fallen', 'wolf-shaman']);
    expect(done.honorTokens.player).toBe(4); // Nobody defeated it.
  });
});

describe('Ravenous Gorph', () => {
  /** On the opponent's turn two cards go, so a Gorph drawn first ends up with a card on each side. */
  const between = (left: string, right: string, rest: string[] = [], layout: Layout = {}) =>
    endTurn(arrange({ row: [right, 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'muramasa'], centerDeck: [...rest, left, 'ravenous-gorph'], ...layout }));

  it('banishes left, then right, and spares cards that slide in', () => {
    const next = between('mephit', 'wolf-shaman', ['cetra-weaver-of-stars', 'shadow-star', 'snapdragon']);
    expect(names(next, next.void)).toEqual(['mephit', 'wolf-shaman']);
    expect(row(next)).toEqual(['shadow-star', 'snapdragon', 'ravenous-gorph', 'arha-initiate', 'spike-vixen', 'demon-slayer']);
  });

  it('cannot banish Samael the Fallen or Avatar of the Fallen', () => {
    const next = between('samael-the-fallen', 'avatar-of-the-fallen');
    expect(next.void).toEqual([]);
    expect(row(next).slice(0, 3)).toEqual(['samael-the-fallen', 'ravenous-gorph', 'avatar-of-the-fallen']);
  });

  it('lets a new card have its Fate between the two', () => {
    const asked = between('mephit', 'wolf-shaman', ['shadow-star', 'askara-of-fate']);
    expect(names(asked, asked.void)).toEqual(['mephit']);
    expect(asked.pending!.step).toMatchObject({ do: 'chooseOne', fateOf: asked.row[0] });
    const next = pick(asked, 0);
    expect(names(next, next.void)).toEqual(['mephit', 'wolf-shaman']);
    expect([next.hand.length, next.turn]).toEqual([6, 2]);
  });

  it('does nothing if it has left the row', () => {
    // The Avatar's reward defeats it before its Fate.
    const start = arrange({ row: [...QUIET.slice(0, 5), 'avatar-of-the-fallen'], centerDeck: ['shadow-star', 'ravenous-gorph'] });
    const asked = act(start, 'defeat', 'avatar-of-the-fallen');
    const after = choose(asked, 'ravenous-gorph'); // Asks about the cards that were beside it.
    const done = choose(after, null);
    expect(fates(done)).toEqual(['ravenous-gorph']);
    expect(names(done, done.void)).toEqual(['avatar-of-the-fallen', 'ravenous-gorph']);
  });

  it('chains, each at most once a turn, even when they can only find each other', () => {
    // Everything else is owned: banished Gorphs are all the center deck there is.
    const start = arrange({ row: ['wolf-shaman', 'tormented-soul'], centerDeck: ['ravenous-gorph', 'ravenous-gorph', 'ravenous-gorph'] });
    const after = act(start, 'defeat', 'tormented-soul');
    expect(fates(after).length).toBeLessThanOrEqual(3);
    expect(after.pending).toBeNull();
    expect(after.steps).toEqual([]);
  });

  it('can have its Fate again next turn', () => {
    const start = arrange({ row: [...QUIET.slice(0, 5), 'ravenous-gorph'], centerDeck: ['shadow-star', 'muramasa', 'mephit', 'mephit'] });
    const gorph = start.row[5]!;
    const used = { ...start, used: [`${gorph}:fate`] };
    expect(endTurn(used).used).not.toContain(`${gorph}:fate`);
  });
});

describe('order', () => {
  it('goes from the center deck outward when several arrive', () => {
    const asked = endTurn(arrange({ centerDeck: ['askara-of-fate', 'stone-circle'] }));
    expect(row(asked).slice(0, 2)).toEqual(['askara-of-fate', 'stone-circle']);
    expect(asked.pending!.step.fateOf).toBe(asked.row[0]);
    const second = pick(asked, 1);
    expect(second.pending!.step.fateOf).toBe(asked.row[1]);
    expect(choose(second, null).turn).toBe(2);
  });

  it('comes after a reward that asks something', () => {
    const start = arrange({ row: [...QUIET.slice(0, 5), 'mephit'], centerDeck: ['askara-of-fate'] });
    const asked = act(start, 'defeat', 'mephit');
    expect(asked.pending!.step.do).toBe('banish');
    expect(choose(asked, null).pending!.step.do).toBe('chooseOne');
  });

  it('comes after the first hand, for the cards dealt at the start', () => {
    let found = 0;
    for (let seed = 0; seed < 60; seed++) {
      const state = newGame(seed, 'samael', 50, ALL_SETS);
      const events = state.log.map((entry) => entry.type);
      if (!events.includes('fate')) continue;
      found++;
      expect(events.slice(0, 2)).toEqual(['turn', 'draw']);
      expect([state.turn, state.hand.length]).toEqual([1, 5]);
    }
    expect(found).toBeGreaterThan(5);
  });
});

describe("on the opponent's turn", () => {
  it('waits until Samael has taken both cards', () => {
    const asked = endTurn(arrange({ centerDeck: ['shadow-star', 'askara-of-fate'] }));
    expect([asked.honorTokens.opponent, asked.opponentCards.length > 0, asked.turn]).toEqual([2, true, 1]);
    expect(asked.pending!.step.do).toBe('chooseOne');
    const next = pick(asked, 0);
    expect([next.hand.length, next.turn]).toEqual([6, 2]);
  });

  it.each(['nemesis', 'nemesis-hard'] as const)('is read as the trigger before its Fate, against %s', (mode) => {
    // Askara of Fate is the newest card: Enlightened, so it takes the two on the right.
    const asked = endTurn(arrange({ mode, centerDeck: ['shadow-star', 'shadow-star', 'askara-of-fate', 'muramasa'] }));
    const events = asked.log.map((entry) => entry.type);
    expect(events.indexOf('trigger')).toBeLessThan(events.indexOf('fate'));
    expect(events.lastIndexOf('acquire')).toBeLessThan(events.indexOf('fate'));
    expect(pick(asked, 1).turn).toBe(2);
  });

  it('comes before the final count when the pool runs out', () => {
    const asked = endTurn(arrange({ honorPool: 1, centerDeck: ['shadow-star', 'stone-circle'] }));
    expect([asked.honorPool, asked.result]).toEqual([0, null]);
    expect(choose(asked, 'mystic').result!.player).toBe(1 + 12);
  });
});

it('is always answered before the next action, in whole games', () => {
  let asked = 0;
  for (let seed = 0; seed < 30; seed++) {
    playRandomGame(seed, 'saver', (state) => {
      if (state.pending?.step.fateOf !== undefined) asked++;
      if (state.pending === null) expect(state.fates).toEqual([]);
    }, 'nemesis', 50, ALL_SETS);
  }
  expect(asked).toBeGreaterThan(20);
});
