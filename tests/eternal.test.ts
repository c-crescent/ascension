import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/cards.generated.ts';
import { ALL_SETS } from '../src/data/sets.ts';
import { legalActions } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import { act, arrange as arrangeBase, choose, names, options, pick, WITH_ETERNAL } from './helpers.ts';

type Layout = Parameters<typeof arrangeBase>[0];
const OTHERS = ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'temple-librarian'];
const FILLER = Array<string>(4).fill('mystic');
const arrange = (layout: Layout) => arrangeBase({ sets: WITH_ETERNAL, row: [], centerDeck: [], deck: FILLER, ...layout });
const play = (id: string, layout: Layout = {}) => act(arrange({ ...layout, hand: [id, ...(layout.hand ?? [])] }), 'playCard', id);
const defeat = (id: string, layout: Layout = {}) => act(arrange({ power: 9, ...layout, row: [id, ...(layout.row ?? [])] }), 'defeat', id);
const honor = (state: GameState) => state.honorTokens.player;
const canUse = (state: GameState) => legalActions(state).some((action) => action.type === 'useConstruct');

function honorOnly(id: string, power: number, reward: number): void {
  const state = defeat(id, { power, constructs: ['voidthirster'] });
  expect([honor(state), state.pending]).toEqual([reward + 1, null]); // It counts as a defeated Monster.
}

/** One main test for each card that is in no other set of the game. */
const TESTS: Record<string, () => void> = {
  'animus-of-the-wild'() {
    const state = play('animus-of-the-wild', { row: ['wolf-shaman'], runes: 3 });
    expect(act(state, 'acquire', 'wolf-shaman').runes).toBe(5 - 2);
  },
  'arha-medium'() {
    const asked = play('arha-medium', { row: OTHERS });
    const kept = pick(asked, 1);
    expect([names(kept, kept.played), kept.hand]).toEqual([['arha-medium'], []]);
    const take = pick(asked, 0);
    expect([options(take), names(take, take.void)]).toEqual([['heavy-infantry', 'mystic'], ['arha-medium']]);
    const after = choose(take, 'mystic');
    expect([names(after, after.hand), after.played]).toEqual([['mystic'], []]);
    // A copy banishes the card that copies, so it works only once each.
    const copy = pick(choose(act(arrange({ row: OTHERS, played: ['arha-medium'], hand: ['two-fold-askara'] }), 'playCard', 'two-fold-askara'), 'arha-medium'), 0);
    expect(names(copy, copy.void)).toEqual(['two-fold-askara']);
  },
  'cheerful-consort'() {
    const state = play('cheerful-consort');
    expect([honor(state), state.hand.length]).toEqual([1, 1]);
  },
  'delirium-pixies'() {
    const state = defeat('delirium-pixies');
    expect([honor(state), state.runes]).toEqual([2, 3]);
  },
  'faithful-guide'() {
    const state = play('faithful-guide', { hand: ['heavy-infantry', 'militia'] });
    expect([state.hand.length, honor(state)]).toEqual([3, 0]);
    expect(honor(act(state, 'playCard', 'militia'))).toBe(0);
    const helped = act(state, 'playCard', 'heavy-infantry');
    expect(honor(helped)).toBe(2);
    expect(honor(act(helped, 'playCard', 'mystic'))).toBe(2); // Once.
    expect(honor(play('faithful-guide', { played: ['mystic'] }))).toBe(2);
  },
  'fist-of-the-dragon'() {
    const row = OTHERS;
    const monster = play('fist-of-the-dragon', { row, centerDeck: ['muramasa', 'earth-tyrant'], power: 0 });
    expect([monster.hand.length, options(monster), monster.pending!.optional]).toEqual([1, [...row].sort(), false]);
    const free = choose(monster, 'landtalker');
    // Its reward counts too: two cards.
    expect([honor(free), names(free, free.void), free.hand.length]).toEqual([5, ['landtalker', 'earth-tyrant'], 3]);
    const other = choose(play('fist-of-the-dragon', { row, centerDeck: ['earth-tyrant', 'muramasa'] }), 'landtalker');
    expect([honor(other), other.defeatNext]).toEqual([0, false]); // Only the next card.
    // An Event does not enter the center row, so the card after it is the next one.
    const event = choose(play('fist-of-the-dragon', { sets: ALL_SETS, row, centerDeck: ['muramasa', 'mephit', 'void-rising'] }), 'landtalker');
    expect(honor(event)).toBe(2 + 1);
  },
  'haunting-specter'() {
    const asked = defeat('haunting-specter', { hand: ['militia'], discard: ['apprentice', 'apprentice'] });
    expect([honor(asked), asked.pending!.optional]).toEqual([4, true]);
    const two = choose(choose(asked, 'militia'), 'apprentice');
    expect([two.pending, two.power]).toEqual([null, 4]);
  },
  'kiri-meadow-witch'() {
    const state = play('kiri-meadow-witch', { hand: ['wolf-shaman'] });
    expect([state.hand.length, honor(state), honor(act(state, 'playCard', 'wolf-shaman'))]).toEqual([2, 0, 5]);
    expect(honor(play('kiri-meadow-witch', { played: ['wolf-shaman'] }))).toBe(5);
  },
  'kor-master-innovator'() {
    const one = play('kor-master-innovator', { constructs: ['shadow-star'] });
    expect(one.hand).toHaveLength(0);
    const two = play('kor-master-innovator', { constructs: ['shadow-star', 'muramasa'] });
    expect([two.power, two.hand.length]).toEqual([4 + 1 + 3, 2]);
  },
  'lagoon-troll'() {
    const state = defeat('lagoon-troll');
    expect([honor(state), state.hand.length]).toEqual([2, 1]);
  },
  phasefiend() {
    const asked = defeat('phasefiend', { hand: ['militia'], discard: ['apprentice'] });
    expect([honor(asked), options(asked), asked.pending!.optional]).toEqual([1, ['apprentice', 'militia'], true]);
  },
  'piercing-eye'() {
    const start = arrange({ constructs: ['piercing-eye'], row: ['tidestalker', 'tidestalker'], power: 9 });
    const cultist = act(start, 'defeat', 'cultist');
    expect(cultist.hand).toHaveLength(0);
    const once = act(cultist, 'defeat', 'tidestalker');
    expect(once.hand).toHaveLength(1);
    expect(act(once, 'defeat', 'tidestalker').hand).toHaveLength(1);
    expect(act(act(arrange({ hand: ['piercing-eye'], row: ['tidestalker'], power: 9 }), 'defeat', 'tidestalker'), 'playCard', 'piercing-eye').hand).toHaveLength(1);
  },
  'plasma-cannon'() {
    const constructs = ['watchmakers-altar', 'burrower-mark-ii', 'hedron-cannon'];
    const row = ['muramasa', 'mephit'];
    const asked = act(play('plasma-cannon', { constructs, row }), 'useConstruct', 'plasma-cannon');
    expect([options(asked), asked.pending!.optional]).toEqual([['mephit', 'muramasa'], false]);
    const after = choose(asked, 'muramasa');
    expect([names(after, after.discard), after.runes, canUse(after)]).toEqual([['muramasa'], 0, false]);
    expect(canUse(play('plasma-cannon', { constructs: constructs.slice(1), row }))).toBe(false);
    expect(canUse(play('plasma-cannon', { constructs }))).toBe(false); // Nothing in the row.
  },
  'processing-hub'() {
    const two = play('processing-hub', { constructs: ['burrower-mark-ii'], hand: ['hedron-cannon'] });
    expect([two.runes, act(two, 'playCard', 'hedron-cannon').runes]).toEqual([0, 2]);
  },
  'protean-sea-slug': () => honorOnly('protean-sea-slug', 6, 5),
  'samael-eternal-sinner'() {
    const row = OTHERS.slice(1);
    const centerDeck = ['mephit', 'earth-tyrant', 'muramasa', 'shadow-star', 'demon-slayer'];
    const asked = defeat('samael-eternal-sinner', { row, centerDeck, constructs: ['voidthirster'] });
    // Demon Slayer fills the row first. The next three are revealed.
    expect([honor(asked), options(asked), asked.pending!.optional]).toEqual([7, ['earth-tyrant', 'muramasa', 'shadow-star'], true]);
    expect(names(asked, choose(asked, null).void).sort()).toEqual(['earth-tyrant', 'muramasa', 'samael-eternal-sinner', 'shadow-star']);
    const taken = choose(asked, 'muramasa');
    expect([names(taken, taken.discard), taken.void.length]).toEqual([['muramasa'], 3]);
    const beaten = choose(asked, 'earth-tyrant');
    expect([honor(beaten), beaten.hand.length, beaten.rowMonstersDefeated]).toEqual([7 + 5, 2, 1]); // Not from the center row.
    // With other sets on: a revealed Event goes to the Void, a revealed Trophy can be won.
    const more = defeat('samael-eternal-sinner', { sets: ALL_SETS, row, centerDeck: ['void-rising', 'minotaur', 'samael-the-fallen', 'mephit'] });
    expect(options(more)).toEqual(['minotaur', 'samael-the-fallen']);
    expect([more.event, names(more, more.void)]).toEqual([null, expect.arrayContaining(['void-rising'])]);
    const won = choose(more, 'minotaur');
    expect(names(won, won.trophies)).toEqual(['minotaur']);
  },
  'shadowblade-sentry'() {
    const state = play('shadowblade-sentry', { discard: ['shadow-star'] });
    expect([state.power, state.hand.length]).toEqual([3, 1]);
    expect(play('shadowblade-sentry', { discard: ['wolf-shaman'] }).hand).toHaveLength(0);
  },
  'tectonic-thrasher': () => honorOnly('tectonic-thrasher', 5, 4),
  'temple-of-arha'() {
    const state = play('temple-of-arha', { hand: ['militia', 'mystic', 'heavy-infantry'] });
    expect(act(state, 'playCard', 'militia').hand).toHaveLength(2);
    const drawn = act(state, 'playCard', 'mystic');
    expect(drawn.hand).toHaveLength(3);
    expect(act(drawn, 'playCard', 'heavy-infantry').hand).toHaveLength(2); // Once per turn.
  },
  'teyn-wolf-king'() {
    const state = play('teyn-wolf-king', { hand: ['wolf-shaman'] });
    expect([state.runes, state.power, act(state, 'playCard', 'wolf-shaman').power]).toEqual([4, 0, 4]);
  },
  tidestalker: () => honorOnly('tidestalker', 3, 4),
  voidspeaker() {
    const state = play('voidspeaker', { discard: ['demon-slayer'] });
    expect([state.power, state.runes, play('voidspeaker').runes]).toEqual([2, 3, 0]);
  },
  'workshop-gargoyle'() {
    const start = arrange({ constructs: ['workshop-gargoyle'], row: ['wolf-shaman', 'reactor-monk', 'hedron-cannon'], runes: 20 });
    const other = act(start, 'acquire', 'wolf-shaman');
    expect(honor(other)).toBe(0);
    const hero = act(other, 'acquire', 'reactor-monk'); // Any Mechana card, not only a Construct.
    expect(honor(hero)).toBe(1);
    expect(honor(act(hero, 'acquire', 'hedron-cannon'))).toBe(1); // Once per turn.
  },
};

/** The ones that came with Eternal. Immortal Heroes has Arha Medium too. */
describe('cards that no older set has', () => {
  it('each have a test', () => {
    const others = new Set(CARDS.filter(({ set }) => !['eternal', 'immortal-heroes'].includes(set)).map(({ id }) => id));
    const only = CARDS.filter(({ id, set }) => set === 'eternal' && !others.has(id)).map(({ id }) => id);
    expect(Object.keys(TESTS).sort()).toEqual(only.sort());
  });
  it.each(Object.entries(TESTS))('%s', (_id, test) => test());
});
