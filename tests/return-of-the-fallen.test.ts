import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/cards.generated.ts';
import { ALL_SETS } from '../src/data/sets.ts';
import { legalActions, whyIllegal } from '../src/engine/game.ts';
import { score } from '../src/engine/score.ts';
import type { GameState } from '../src/engine/state.ts';
import { definition } from '../src/engine/state.ts';
import { act, arrange as arrangeBase, choose, endTurn, names, options, pick } from './helpers.ts';

type Layout = Parameters<typeof arrangeBase>[0];
/** A full center row, so nothing refills it. */
const OTHERS = ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'temple-librarian'];
const FILLER = Array<string>(4).fill('mystic');
/** Nothing in the center unless a test asks for it, so no Fate gets in the way. */
const arrange = (layout: Layout) => arrangeBase({ sets: ALL_SETS, row: [], centerDeck: [], deck: FILLER, ...layout });
const play = (id: string, layout: Layout = {}) => act(arrange({ ...layout, hand: [id, ...(layout.hand ?? [])] }), 'playCard', id);
const honor = (state: GameState) => state.honorTokens.player;
const canUse = (state: GameState) => legalActions(state).some(({ type }) => type === 'useConstruct');

/** One main test for each of the 31 cards. Fates are in fate.test.ts. */
const TESTS: Record<string, () => void> = {
  'adayu-the-chosen'() {
    const asked = play('adayu-the-chosen', { row: ['samael-the-fallen', 'muramasa', 'mephit'] });
    expect(options(asked)).toEqual(['mephit', 'muramasa', 'samael-the-fallen']); // No piles.
    expect(asked.pending!.optional).toBe(false);
    const after = choose(asked, 'samael-the-fallen');
    expect([honor(after), names(after, after.trophies)]).toEqual([8, ['samael-the-fallen']]);
    expect(names(asked, choose(asked, 'muramasa').discard)).toEqual(['muramasa']);
  },
  'arbiter-of-fate'() {
    const asked = play('arbiter-of-fate', { discard: ['apprentice'] });
    expect(options(asked)).toEqual(['apprentice', 'mystic']); // The card just drawn too.
    expect(names(asked, choose(asked, 'apprentice').box)).toContain('apprentice');
    expect(choose(asked, null).hand).toHaveLength(1);
  },
  'arha-sensei'() {
    const banish = play('arha-sensei', { hand: ['apprentice'] });
    expect([options(banish), banish.pending!.optional]).toEqual([['apprentice'], false]);
    const take = choose(banish, 'apprentice');
    expect(options(take)).toEqual(['heavy-infantry', 'mystic']);
    const after = choose(take, 'heavy-infantry');
    expect([names(after, after.hand), after.runes]).toEqual([['heavy-infantry'], 0]);
    expect(play('arha-sensei').pending).toBeNull(); // Nothing to banish, so nothing to acquire.
  },
  'askara-of-fate'() {
    const asked = play('askara-of-fate', { row: ['mephit'] });
    expect([asked.hand.length, options(asked), asked.pending!.optional]).toEqual([2, ['mephit'], true]);
  },
  'battery-monk'() {
    const state = play('battery-monk');
    expect([state.hand.length, state.constructDiscount]).toEqual([1, 1]);
  },
  'bazu-duke-of-scorn': () => honorOnly('bazu-duke-of-scorn', 6, 4),
  'black-hole'() {
    const start = play('black-hole', { hand: ['apprentice', 'militia'] });
    expect(start.power).toBe(0);
    const after = choose(act(start, 'useConstruct', 'black-hole'), 'apprentice');
    expect([after.power, names(after, after.hand)]).toEqual([1, ['militia']]);
    expect(() => act(after, 'useConstruct', 'black-hole')).toThrow(/already used/);
    expect(() => act(play('black-hole'), 'useConstruct', 'black-hole')).toThrow(/it would do nothing/);
  },
  'black-watch-elite'() {
    const asked = play('black-watch-elite', { hand: ['apprentice'], discard: ['militia'] });
    expect([asked.power, options(asked), asked.pending!.optional]).toEqual([3, ['apprentice', 'militia'], true]);
  },
  'combustion-idol'() {
    const constructs = ['watchmakers-altar'];
    const two = play('combustion-idol', { constructs, hand: ['socket-altar'] });
    expect(two.hand).toHaveLength(1);
    expect(act(two, 'playCard', 'socket-altar').hand).toHaveLength(1); // The third one: draws at once.
    // Dimension Diver makes the others count.
    const mixed = play('combustion-idol', { constructs: ['shadow-star', 'muramasa'], hand: ['dimension-diver'] });
    expect(mixed.hand).toHaveLength(1);
    expect(names(mixed, act(mixed, 'playCard', 'dimension-diver').hand)).toEqual(['mystic']);
  },
  'dandelion-witch'() {
    let state = play('dandelion-witch', { played: ['wolf-shaman'], hand: ['lunar-stag', 'militia', 'dandelion-witch'] });
    expect([honor(state), state.hand.length]).toEqual([2, 4]); // Wolf Shaman and itself.
    state = act(state, 'playCard', 'militia');
    expect(honor(state)).toBe(2);
    state = pick(act(state, 'playCard', 'lunar-stag'), 0);
    expect(honor(state)).toBe(3);
    // The second Witch: 1 more for the first, and 4 for itself.
    expect(honor(act(state, 'playCard', 'dandelion-witch'))).toBe(8);
  },
  deathseeker() {
    expect(play('deathseeker').power).toBe(2);
    for (const zone of ['hand', 'discard'] as const) {
      const asked = act(arrange({ hand: ['void-initiate', ...(zone === 'hand' ? ['deathseeker'] : [])], discard: zone === 'discard' ? ['deathseeker'] : [] }), 'playCard', 'void-initiate');
      expect(honor(choose(asked, 'deathseeker'))).toBe(3);
    }
    // From the center row it is not yours.
    expect(honor(choose(play('seer-of-the-forked-path', { row: ['deathseeker'] }), 'deathseeker'))).toBe(0);
  },
  'dharthas-retreat'() {
    const deck = Array<string>(12).fill('mystic');
    const layout = { constructs: ['dharthas-retreat'], deck, row: ['mephit', 'mephit', 'arha-initiate'], power: 9, runes: 9 };
    const asked = endTurn(arrange(layout));
    expect([asked.pending!.step.do, asked.hand.length, asked.turn]).toEqual(['chooseOne', 5, 1]);
    expect(asked.row).toEqual(arrange(layout).row); // Samael waits for the answer.
    const drawn = pick(asked, 0);
    expect([drawn.hand.length, drawn.turn, drawn.opponentCards.length > asked.opponentCards.length]).toEqual([7, 2, true]);
    expect(pick(asked, 1).hand).toHaveLength(5);
    for (const [type, id] of [['defeat', 'cultist'], ['defeat', 'mephit'], ['acquire', 'mystic']] as const) {
      let state = act(arrange(layout), type, id);
      if (state.pending) state = choose(state, null);
      expect(endTurn(state).pending).toBeNull();
    }
    expect(endTurn(drawn).pending).not.toBeNull(); // Every turn counts on its own.
  },
  'dimension-diver'() {
    const buying = { row: ['yggdrasil-staff', 'demon-slayer'], mechanaRunes: 2 };
    const state = play('dimension-diver', buying);
    expect([state.runes, state.mechanaRunes]).toEqual([2, 2]);
    expect(act(state, 'acquire', 'yggdrasil-staff').runes).toBe(0);
    expect(() => act(state, 'acquire', 'demon-slayer')).toThrow(/not enough Runes/); // Not a Construct.
    const next = endTurn(play('dimension-diver', { row: ['yggdrasil-staff'], centerDeck: ['mephit'], deck: Array(9).fill('mystic') }));
    expect(next.allMechana).toBe(false);
  },
  'doom-weeper'() {
    const state = act(arrange({ row: ['doom-weeper'], power: 4 }), 'defeat', 'doom-weeper');
    expect([honor(state), state.runes]).toEqual([2, 2]);
  },
  'eternal-askara'() {
    const asked = play('eternal-askara', { row: ['mephit', 'muramasa'], centerDeck: ['wolf-shaman'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['mephit', 'muramasa'], false]);
    expect([honor(choose(asked, 'mephit')), honor(choose(asked, 'muramasa'))]).toEqual([3, 0]);
    expect(choose(asked, 'mephit').pending).toBeNull(); // Banishing gives no reward.
  },
  'fire-tyrant': () => honorOnly('fire-tyrant', 6, 6),
  'great-omen-raven'() {
    const asked = play('great-omen-raven', { deck: ['militia', 'mystic', 'militia', 'apprentice'] });
    expect(options(asked)).toEqual(['apprentice', 'militia', 'mystic']); // Each once.
    const right = choose(asked, 'apprentice');
    expect([honor(right), names(right, right.hand)]).toEqual([3, ['apprentice']]);
    const wrong = choose(asked, 'militia');
    expect([honor(wrong), names(wrong, wrong.hand)]).toEqual([0, ['apprentice']]);
    // The order of the choices is the same however the deck is shuffled.
    const shuffled = play('great-omen-raven', { deck: ['apprentice', 'militia', 'militia', 'mystic'] });
    expect(names(shuffled, shuffled.pending!.options)).toEqual(names(asked, asked.pending!.options));
    // An empty deck is filled first.
    const refilled = play('great-omen-raven', { deck: [], discard: ['militia'] });
    expect([options(refilled), refilled.discard]).toEqual([['militia'], []]);
    expect(play('great-omen-raven', { deck: [] }).pending).toBeNull();
  },
  'guardian-of-sadranis'() {
    let state = play('guardian-of-sadranis', { hand: ['guardian-of-sadranis'], power: 9, row: ['tormented-soul', 'tormented-soul'] });
    expect(state.power).toBe(10);
    state = act(state, 'defeat', 'cultist');
    expect(honor(state)).toBe(1); // The Cultist does not use it up.
    const once = act(state, 'defeat', 'tormented-soul');
    expect(honor(once)).toBe(1 + 2 + 2);
    expect(honor(act(once, 'defeat', 'tormented-soul'))).toBe(5 + 2); // Only the next one.
    const both = act(state, 'playCard', 'guardian-of-sadranis');
    expect(honor(act(both, 'defeat', 'tormented-soul'))).toBe(1 + 2 + 4);
  },
  'hectic-scribe'() {
    const asked = play('hectic-scribe', { hand: ['militia'] });
    expect([asked.hand.length, asked.pending!.optional]).toEqual([3, false]);
    const after = choose(choose(asked, 'militia'), 'mystic');
    expect([names(after, after.hand), after.discard.length, after.pending]).toEqual([['mystic'], 2, null]);
  },
  'lunar-stag'() {
    const asked = play('lunar-stag');
    expect(legalActions(asked)).toEqual([{ type: 'pick', option: 0 }, { type: 'pick', option: 1 }]);
    expect([pick(asked, 0).runes, honor(pick(asked, 0))]).toEqual([2, 0]);
    expect([pick(asked, 1).runes, honor(pick(asked, 1))]).toEqual([0, 2]);
    expect(whyIllegal(asked, { type: 'pick', option: 2 })).toBe('there is no such choice');
    expect(whyIllegal(asked, { type: 'choose', card: null })).toBe('pick one of the choices');
  },
  'nairi-henge-queen'() {
    expect(honor(play('nairi-henge-queen'))).toBe(5);
  },
  'project-alpha'() {
    const row = ['arha-initiate', 'wolf-shaman', 'muramasa', 'mephit'];
    const one = play('project-alpha', { row });
    expect(options(act(one, 'useConstruct', 'project-alpha'))).toEqual(['arha-initiate']);
    const three = play('project-alpha', { row, constructs: ['watchmakers-altar', 'burrower-mark-ii', 'shadow-star'] });
    const asked = act(three, 'useConstruct', 'project-alpha');
    expect(options(asked)).toEqual(['arha-initiate', 'heavy-infantry', 'mystic', 'wolf-shaman']); // 3 Mechana.
    const after = choose(asked, 'wolf-shaman');
    expect([names(after, after.discard), after.runes, canUse(after)]).toEqual([['wolf-shaman'], 0, false]);
    expect(canUse(play('project-alpha', { row: ['muramasa'] }))).toBe(false);
  },
  'ravenous-gorph'() {
    const row = ['muramasa', 'mephit', 'ravenous-gorph', 'wolf-shaman', 'landtalker', 'demon-slayer'];
    const asked = act(arrange({ row, power: 3, centerDeck: ['shadow-star', 'arha-initiate'] }), 'defeat', 'ravenous-gorph');
    expect([honor(asked), options(asked), asked.pending!.optional]).toEqual([3, ['mephit', 'wolf-shaman'], true]);
    const after = choose(asked, 'wolf-shaman');
    expect(names(after, after.void)).toEqual(['ravenous-gorph', 'wolf-shaman']);
  },
  reclamax() {
    const banished = ['watchmakers-altar', 'shadow-star', 'wolf-shaman', 'socket-altar'];
    const start = arrange({ constructs: ['reclamax'], void: banished, runes: 3, mechanaRunes: 2 });
    const asked = act(start, 'useConstruct', 'reclamax');
    expect(options(asked)).toEqual(['watchmakers-altar']); // The other Mechana one costs 6.
    const after = choose(asked, 'watchmakers-altar');
    expect(names(after, after.discard)).toEqual(['reclamax', 'watchmakers-altar']);
    expect([after.constructs, after.runes + after.mechanaRunes]).toEqual([[], 5 - definition(after, after.discard[1]!).cost!['runes' as never]]);
    expect(canUse(arrange({ constructs: ['reclamax'], void: ['shadow-star'], runes: 9 }))).toBe(false);
  },
  'sadranis-dark-emissary'() {
    const layout = { void: ['mephit', 'earth-tyrant', 'wolf-shaman'], centerDeck: ['muramasa'], row: OTHERS };
    const asked = play('sadranis-dark-emissary', layout);
    expect([asked.power, options(asked), asked.pending!.optional]).toEqual([3, ['mephit'], true]); // 6 is too much.
    const after = choose(asked, 'mephit');
    expect([honor(after), after.power, names(after, after.centerDeck)[0]]).toEqual([2, 0, 'mephit']);
    expect(after.pending!.step.do).toBe('banish'); // Its reward.
    expect(choose(asked, null).power).toBe(3);
    // It counts as a center row Monster.
    const bonus = play('sadranis-dark-emissary', { void: ['tormented-soul'], constructs: ['voidthirster'], hand: ['guardian-of-sadranis'] });
    const waiting = act(choose(bonus, null), 'playCard', 'guardian-of-sadranis');
    expect(waiting.monsterBonus).toBe(2);
    expect(honor(choose(bonus, 'tormented-soul'))).toBe(2 + 1);
  },
  'samael-the-fallen'() {
    const row = ['mephit', 'samael-the-fallen', ...OTHERS.slice(2)];
    const start = arrange({ row, power: 14, centerDeck: ['muramasa', 'shadow-star', 'snapdragon'], deck: ['apprentice'] });
    const his = act(start, 'defeat', 'samael-the-fallen');
    expect([honor(his), names(his, his.trophies), his.void, his.pending]).toEqual([8, ['samael-the-fallen'], [], null]);
    expect(score(his, 'player')).toBe(8);
    const asked = act(his, 'defeat', 'mephit');
    expect(honor(asked)).toBe(10); // The reward still counts.
    const kept = choose(pick(asked, 0), null);
    expect([names(kept, kept.discard), kept.void]).toEqual([['mephit'], []]);
    const left = choose(pick(asked, 1), null);
    expect([left.discard, names(left, left.void)]).toEqual([[], ['mephit']]);
    // The Cultist cannot be kept.
    expect(act(his, 'defeat', 'cultist').pending).toBeNull();
    expect(options(play('seer-of-the-forked-path', { row }))).not.toContain('samael-the-fallen'); // Unbanishable.
  },
  serpentcall() {
    const state = play('serpentcall', { void: ['wolf-shaman', 'landtalker', 'muramasa', 'mephit'], runes: 1 });
    expect(state.runes).toBe(3); // Gains 2 by itself.
    const asked = act(state, 'useConstruct', 'serpentcall');
    expect(options(asked)).toEqual(['wolf-shaman']);
    const after = choose(asked, 'wolf-shaman');
    expect([names(after, after.discard), after.runes, canUse(after)]).toEqual([['wolf-shaman'], 0, false]);
    expect(canUse(play('serpentcall', { void: ['landtalker'] }))).toBe(false);
  },
  'socket-altar'() {
    const state = play('socket-altar', { hand: ['watchmakers-altar', 'socket-altar', 'shadow-star'] });
    expect(state.runes).toBe(2); // Counts itself.
    expect(act(state, 'playCard', 'watchmakers-altar').runes).toBe(2); // Once per turn.
    expect(act(state, 'playCard', 'socket-altar').runes).toBe(4); // The second one has its own.
    const next = arrange({ constructs: ['socket-altar'], hand: ['shadow-star', 'watchmakers-altar'] });
    expect(act(next, 'playCard', 'shadow-star').runes).toBe(0); // Not Mechana.
    expect(act(next, 'playCard', 'watchmakers-altar').runes).toBe(2);
  },
  'sordid-asp'() {
    const after = (player: number, opponent: number) =>
      act(arrange({ row: ['sordid-asp'], power: 3, honorTokens: { player, opponent } }), 'defeat', 'sordid-asp').honorTokens;
    expect(after(0, 10)).toEqual({ player: 3, opponent: 8 });
    expect(after(0, 2)).toEqual({ player: 3, opponent: 0 });
    expect(after(4, 5)).toEqual({ player: 5, opponent: 5 }); // Even, after the first Honor.
    expect(after(9, 5)).toEqual({ player: 10, opponent: 5 });
    expect(after(0, 0)).toEqual({ player: 1, opponent: 0 });
  },
  'stone-circle'() {
    const start = arrange({ constructs: ['stone-circle'], row: ['wolf-shaman', 'shadow-star', 'demon-slayer'], runes: 20 });
    const asked = act(start, 'acquire', 'wolf-shaman');
    const placed = choose(asked, 'wolf-shaman');
    expect([names(placed, placed.deck).at(-1), placed.discard]).toEqual(['wolf-shaman', []]);
    expect(act(placed, 'acquire', 'demon-slayer').pending).toBeNull(); // Once per turn.
    const declined = choose(asked, null);
    expect(names(declined, declined.discard)).toEqual(['wolf-shaman']);
    expect(act(declined, 'acquire', 'mystic').pending).not.toBeNull(); // Asks again for the next Hero.
    expect(act(start, 'acquire', 'shadow-star').pending).toBeNull(); // Not a Hero.
  },
  'vaultbreaker-wurm': () => honorOnly('vaultbreaker-wurm', 5, 4),
};

function honorOnly(id: string, power: number, reward: number): void {
  const state = act(arrange({ row: [id], power, constructs: ['voidthirster'] }), 'defeat', id);
  expect([honor(state), state.pending]).toEqual([reward + 1, null]); // It counts as a defeated Monster.
}

describe('Return of the Fallen cards', () => {
  it('has a test for all 31', () => {
    const all = CARDS.filter((card) => card.set === 'return-of-the-fallen').map((card) => card.id);
    expect(Object.keys(TESTS).sort()).toEqual(all.sort());
  });
  it.each(Object.entries(TESTS))('%s', (_id, test) => test());
});

describe('Samael the Fallen in front of you', () => {
  const trophies = ['samael-the-fallen'];

  it('lets a Monster be played as a Hero for its cost in Power, not its reward', () => {
    const state = play('earth-tyrant', { trophies });
    expect([state.power, honor(state), state.hand, names(state, state.played)]).toEqual([6, 0, [], ['earth-tyrant']]);
    const copied = choose(play('two-fold-askara', { trophies, played: ['mephit'] }), 'mephit');
    expect([copied.power, copied.pending]).toEqual([3, null]);
  });

  it('sends a played Monster to the discard pile, and a banished one to the Void', () => {
    const next = endTurn(play('mephit', { trophies, hand: [], deck: Array(9).fill('mystic') }));
    expect(names(next, next.discard)).toEqual(['mephit']);
    const banished = choose(play('void-initiate', { trophies, hand: ['mephit'], row: OTHERS }), 'mephit');
    expect(names(banished, banished.void)).toEqual(['mephit']);
  });

  it('asks each time where a Monster defeated with Sadranis goes', () => {
    const asked = choose(play('sadranis-dark-emissary', { trophies, void: ['tormented-soul'], row: OTHERS }), 'tormented-soul');
    const kept = pick(asked, 0);
    expect([names(kept, kept.discard), kept.centerDeck]).toEqual([['tormented-soul'], []]);
    const under = pick(asked, 1);
    expect([under.discard, names(under, under.centerDeck)]).toEqual([[], ['tormented-soul']]);
    expect(kept.hand).toHaveLength(1); // The reward draws either way.
  });

  it('keeps a Monster that a reshuffle already took out of the Void', () => {
    // The center deck is empty, so the Void becomes the new one and the Monster is back in the row.
    const asked = act(arrange({ trophies, row: ['wolf-shaman', 'tormented-soul'], power: 3 }), 'defeat', 'tormented-soul');
    expect(names(asked, asked.row)).toContain('tormented-soul');
    const kept = pick(asked, 0);
    expect(names(kept, kept.discard)).toEqual(['tormented-soul']);
    expect(names(kept, kept.row)).not.toContain('tormented-soul');
  });

  it('is offered for a Monster defeated for free', () => {
    const asked = choose(play('arha-templar', { trophies, row: ['tormented-soul'] }), 'tormented-soul');
    expect(asked.pending!.step.do).toBe('chooseOne');
  });
});

it('gives the opponent 8 Honor for Samael the Fallen, who goes to the Void', () => {
  const row = [...OTHERS.slice(1), 'samael-the-fallen'];
  const next = endTurn(arrange({ row, centerDeck: ['wolf-shaman', 'muramasa'], deck: Array(9).fill('mystic') }));
  expect([next.honorTokens.opponent, names(next, next.void), next.trophies]).toEqual([8, ['samael-the-fallen'], []]);
  // He can still be defeated there, and then stays with the player.
  const layout = { void: ['samael-the-fallen'], power: 5, row: OTHERS };
  const his = choose(play('sadranis-dark-emissary', layout), 'samael-the-fallen');
  expect([names(his, his.trophies), honor(his)]).toEqual([['samael-the-fallen'], 8]);
});

it('lets Reclamax be used again if it comes back the same turn', () => {
  let state = arrange({ constructs: ['reclamax'], void: ['watchmakers-altar', 'watchmakers-altar'], runes: 20, hand: ['arha-initiate', 'arha-initiate'], deck: [] });
  state = choose(act(state, 'useConstruct', 'reclamax'), 'watchmakers-altar');
  state = act(act(state, 'playCard', 'arha-initiate'), 'playCard', 'arha-initiate');
  state = act(state, 'playCard', 'reclamax');
  expect(canUse(state)).toBe(true);
});

it('leaves Rocket Courier and Stone Circle to their own kinds of card', () => {
  const start = arrange({ constructs: ['stone-circle', 'rocket-courier-x-99'], row: ['hedron-cannon', 'wolf-shaman'], runes: 20 });
  const construct = act(start, 'acquire', 'hedron-cannon');
  const taken = choose(construct, 'hedron-cannon');
  expect(names(taken, taken.hand)).toEqual(['hedron-cannon']);
  const hero = act(taken, 'acquire', 'wolf-shaman');
  const placed = choose(hero, 'wolf-shaman');
  expect(names(placed, placed.deck).at(-1)).toBe('wolf-shaman');
});
