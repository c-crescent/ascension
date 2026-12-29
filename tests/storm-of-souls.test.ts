import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/cards.generated.ts';
import { ALL_SETS } from '../src/data/sets.ts';
import { legalActions, newGame } from '../src/engine/game.ts';
import { score } from '../src/engine/score.ts';
import type { GameState } from '../src/engine/state.ts';
import { definition } from '../src/engine/state.ts';
import { act, allCards, arrange as arrangeBase, choose, endTurn, names, options, pick, WITH_STORM } from './helpers.ts';

type Layout = Parameters<typeof arrangeBase>[0];
/** A full center row, so nothing refills it. None of them has a Fate. */
const OTHERS = ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'temple-librarian'];
const FILLER = Array<string>(4).fill('mystic');
const arrange = (layout: Layout) => arrangeBase({ sets: WITH_STORM, row: [], centerDeck: [], deck: FILLER, ...layout });
const play = (id: string, layout: Layout = {}) => act(arrange({ ...layout, hand: [id, ...(layout.hand ?? [])] }), 'playCard', id);
const defeat = (id: string, layout: Layout = {}) => act(arrange({ power: 9, ...layout, row: [id, ...(layout.row ?? [])] }), 'defeat', id);
const honor = (state: GameState) => state.honorTokens.player;
const canUse = (state: GameState, type: 'useConstruct' | 'useCard' = 'useConstruct') => legalActions(state).some((action) => action.type === type);
/** A position in which the card has just entered the center row on the player's turn. */
const enter = (id: string, layout: Layout = {}) =>
  act(arrange({ power: 3, ...layout, row: ['tormented-soul', ...OTHERS.slice(1)], centerDeck: [...(layout.centerDeck ?? []), id] }), 'defeat', 'tormented-soul');
/** The same at the end of the player's turn, from the opponent taking two cards. */
const enterOnTheirTurn = (id: string, layout: Layout = {}) =>
  endTurn(arrange({ deck: Array(12).fill('mystic'), row: OTHERS, ...layout, centerDeck: ['mephit', id] }));

function trophy(id: string, power: number, reward: number, check: (after: GameState, before: GameState) => void) {
  const state = defeat(id, { power, deck: ['apprentice', 'apprentice'] });
  expect([honor(state), state.power, names(state, state.trophies), state.void]).toEqual([reward, 0, [id], []]);
  expect(score(state, 'player')).toBe(reward);
  const after = act(state, 'useCard', id);
  expect(after.trophies).toEqual([]);
  // With an otherwise empty center it comes straight back from the Void.
  expect(names(after, [...after.void, ...after.row])).toContain(id);
  check(after, state);
}

function honorOnly(id: string, power: number, reward: number): void {
  const state = defeat(id, { power, constructs: ['voidthirster'] });
  expect([honor(state), state.pending]).toEqual([reward + 1, null]); // It counts as a defeated Monster.
}

/** One main test for each of the 53 cards. */
const TESTS: Record<string, () => void> = {
  abolisher() {
    const asked = play('abolisher', { hand: ['militia'], discard: ['apprentice'] });
    expect([asked.runes, options(asked), asked.pending!.optional]).toEqual([1, ['militia'], true]);
    expect([choose(asked, 'militia').runes, choose(asked, null).runes]).toEqual([2, 1]);
  },
  'aiyanas-messenger'() {
    const state = play('aiyanas-messenger', { row: ['wolf-shaman', 'shadow-star', 'spike-vixen'], runes: 9 });
    expect(state.runes).toBe(10);
    const construct = act(state, 'acquire', 'shadow-star');
    expect(construct.runes).toBe(7);
    const hero = act(construct, 'acquire', 'wolf-shaman');
    expect(hero.runes).toBe(5); // 3, for 1 less.
    expect(act(hero, 'acquire', 'spike-vixen').runes).toBe(3); // Only the next one.
  },
  'arha-rising'() {
    const event = 'arha-rising';
    const asked = choose(play('temple-librarian', { event, hand: ['militia', 'apprentice'] }), 'militia');
    expect([options(asked), asked.pending!.optional, asked.hand.length]).toEqual([['militia'], true, 1]); // Before the draw.
    const back = choose(asked, 'militia');
    expect([names(back, back.hand).sort(), back.discard]).toEqual([['apprentice', 'militia', 'mystic', 'mystic'], []]);
    // Once per turn, but saying no keeps it for later.
    const again = act(arrange({ event, hand: ['temple-librarian', 'temple-librarian', 'militia'] }), 'playCard', 'temple-librarian');
    const used = choose(choose(again, 'militia'), 'militia');
    expect(choose(act(used, 'playCard', 'temple-librarian'), 'militia').pending).toBeNull();
    const saved = choose(choose(again, 'militia'), null);
    expect(choose(act(saved, 'playCard', 'temple-librarian'), 'mystic').pending!.step.do).toBe('returnDiscarded');
    // Two cards discarded by one effect are offered together.
    const two = act(arrange({ event, constructs: ['treasures-of-the-study'], hand: ['militia', 'apprentice'] }), 'useConstruct', 'treasures-of-the-study');
    const offered = choose(choose(two, 'militia'), 'apprentice');
    expect(options(offered)).toEqual(['apprentice', 'militia']);
    expect(honor(choose(offered, 'militia'))).toBe(3);
    // The new hand at the end of the turn is not discarding by an effect.
    expect(endTurn(arrange({ event, hand: ['militia'], row: OTHERS, deck: Array(9).fill('mystic'), centerDeck: ['mephit', 'mephit'] })).pending).toBeNull();
    fanatic(event, (after) => expect(after.hand).toHaveLength(1));
  },
  'autobuilder-5-0'() {
    const state = play('autobuilder-5-0', { row: ['shadow-star', 'hedron-cannon'], runes: 9 });
    const ready = act(state, 'useConstruct', 'autobuilder-5-0');
    expect([ready.constructs, names(ready, ready.discard)]).toEqual([[], ['autobuilder-5-0']]);
    const other = act(ready, 'acquire', 'shadow-star');
    expect(other.runes).toBe(6); // Not Mechana.
    expect(act(other, 'acquire', 'hedron-cannon').runes).toBe(0); // 8, for 2 less.
  },
  'avatar-of-aiyana'() {
    const state = play('avatar-of-aiyana', { row: ['landtalker', 'wolf-shaman', 'shadow-star', 'emri-one-with-the-void'], runes: 7 });
    expect(state.runes).toBe(9);
    expect(act(state, 'acquire', 'landtalker').runes).toBe(9 - 4);
    expect(act(act(state, 'acquire', 'landtalker'), 'acquire', 'wolf-shaman').runes).toBe(4); // All turn.
    expect(act(state, 'acquire', 'shadow-star').runes).toBe(6); // Not a Hero.
    expect(act(state, 'acquire', 'mystic').runes).toBe(6); // Not in the center row.
    // Later discounts come off as well.
    const both = act(play('avatar-of-aiyana', { hand: ['aiyanas-messenger'], row: ['landtalker'] }), 'playCard', 'aiyanas-messenger');
    expect(act(both, 'acquire', 'landtalker').runes).toBe(0);
  },
  'brazer-drone'() {
    const asked = play('brazer-drone', { discard: ['muramasa', 'militia'] });
    expect([asked.runes, options(asked), asked.pending!.optional]).toEqual([1, ['muramasa'], true]);
    const after = choose(asked, 'muramasa');
    expect(names(after, after.hand)).toEqual(['muramasa']);
  },
  'canopic-jar'() {
    let state = arrange({ constructs: ['canopic-jar'], row: ['tormented-soul', 'tormented-soul'], power: 9, hand: ['militia'] });
    state = act(state, 'defeat', 'cultist');
    expect([state.power, state.runes]).toEqual([9 - 2 + 1, 0]); // The Cultist is not in the center row.
    state = act(state, 'defeat', 'tormented-soul');
    expect(state.runes).toBe(1);
    expect(act(state, 'defeat', 'tormented-soul').runes).toBe(1); // Once per turn.
  },
  'cog-maw'() {
    const asked = act(play('cog-maw', { constructs: ['watchmakers-altar', 'shadow-star'] }), 'useConstruct', 'cog-maw');
    expect([options(asked), asked.pending!.optional]).toEqual([['cog-maw', 'watchmakers-altar'], false]);
    const after = choose(asked, 'watchmakers-altar');
    expect([names(after, after.discard), after.runes, canUse(after)]).toEqual([['watchmakers-altar'], 1, false]);
    const event = act(play('cog-maw', { event: 'hedron-rising', constructs: ['shadow-star'] }), 'useConstruct', 'cog-maw');
    expect(choose(event, 'shadow-star').runes).toBe(2); // The Event is Mechana, and makes everything Mechana.
  },
  'dream-machine'() {
    const fate = enter('dream-machine', { constructs: ['shadow-star'] });
    expect([fate.pending!.step, options(fate), fate.pending!.optional]).toMatchObject([{ do: 'pickUp', fateOf: fate.row[0] }, ['shadow-star'], true]);
    expect(names(fate, choose(fate, 'shadow-star').hand)).toContain('shadow-star');
    const state = play('dream-machine', { constructs: ['shadow-star', 'synchronizer'] });
    const asked = act(state, 'useConstruct', 'dream-machine');
    expect(options(asked)).toEqual(['synchronizer']); // Another one, and Mechana.
    const back = choose(asked, 'synchronizer');
    expect(act(back, 'playCard', 'synchronizer').runes).toBe(state.runes + 1); // It works again.
    expect(canUse(play('dream-machine', { constructs: ['shadow-star'] }))).toBe(false);
  },
  'dreamers-glass'() {
    const asked = act(play('dreamers-glass', { hand: ['demon-slayer'] }), 'useConstruct', 'dreamers-glass');
    expect(options(asked)).toEqual(['demon-slayer']);
    const under = choose(asked, 'demon-slayer');
    const glass = under.constructs[0]!;
    expect([names(under, under.under[glass]!), names(under, under.hand)]).toEqual([['demon-slayer'], ['mystic']]);
    // Cards under it still count at the end: 3 for the Glass, 2 for Demon Slayer, 1 for each Mystic.
    expect(score(under, 'player')).toBe(definition(under, glass).honor + definition(under, asked.hand[0]!).honor + 4);
    // They leave with it, however it goes.
    const destroyed = choose(act(arrange({ constructs: ['dreamers-glass'], under: { 'dreamers-glass': ['demon-slayer'] }, hand: ['scrap-flinger'] }), 'playCard', 'scrap-flinger'), 'dreamers-glass');
    expect([names(destroyed, destroyed.discard).sort(), destroyed.under]).toEqual([['demon-slayer', 'dreamers-glass'], {}]);
    const returned = choose(enter('dream-machine', { constructs: ['dreamers-glass'], under: { 'dreamers-glass': ['demon-slayer'] } }), 'dreamers-glass');
    expect(names(returned, returned.discard)).toEqual(['demon-slayer']);
    expect(names(returned, returned.hand)).toContain('dreamers-glass');
  },
  'elder-skeptic'() {
    const asked = play('elder-skeptic', { hand: ['militia'] });
    expect([asked.hand.length, asked.pending!.optional]).toEqual([3, false]);
    expect(names(asked, choose(asked, 'militia').discard)).toEqual(['militia']);
  },
  'elemental-adept'() {
    const asked = play('elemental-adept', { row: ['mephit'] });
    expect([asked.hand.length, options(asked), asked.pending!.optional]).toEqual([1, ['mephit'], true]);
    expect(play('elemental-adept', { event: 'arha-rising' }).hand).toHaveLength(2);
    expect(play('elemental-adept', { event: 'void-rising' }).hand).toHaveLength(1);
  },
  'emri-soulslayer'() {
    let state = play('emri-soulslayer', { hand: ['militia'], discard: ['apprentice', 'apprentice'] });
    expect([state.power, options(state)]).toEqual([4, ['apprentice', 'apprentice', 'militia']]);
    expect(choose(state, null).pending).toBeNull();
    state = choose(state, 'militia');
    expect(state.power).toBe(5);
    state = choose(state, 'apprentice');
    expect([state.power, state.pending]).toEqual([5, null]); // Not from the hand, and two at most.
    const fate = choose(enter('emri-soulslayer', { hand: ['militia'], discard: ['apprentice'], power: 3 }), 'militia');
    expect([fate.power, options(fate), fate.pending!.step.fateOf]).toEqual([0, ['apprentice', 'mystic'], fate.row[0]]);
  },
  everbloom() {
    expect(honor(play('everbloom'))).toBe(1);
  },
  'eye-of-destiny'() {
    const start = arrange({ constructs: ['eye-of-destiny'], row: ['wolf-shaman', 'shadow-star', 'demon-slayer'], runes: 20 });
    const asked = act(start, 'acquire', 'wolf-shaman');
    const taken = choose(asked, 'wolf-shaman');
    expect(names(taken, taken.hand)).toEqual(['wolf-shaman']);
    expect(act(taken, 'acquire', 'demon-slayer').pending).toBeNull(); // Once per turn.
    expect(act(choose(asked, null), 'acquire', 'demon-slayer').pending).not.toBeNull();
    expect(act(start, 'acquire', 'shadow-star').pending).toBeNull();
  },
  fanatic() {
    const start = arrange({ power: 9, event: 'ogo-rising' });
    const state = act(start, 'defeat', 'fanatic');
    expect([honor(state), state.power, names(state, state.trophies), state.piles.fanatic!.length]).toEqual([1, 6, ['fanatic'], 5]);
    const second = act(state, 'defeat', 'fanatic');
    expect([honor(second), second.trophies.length, second.piles.fanatic!.length]).toEqual([2, 1, 5]); // Never two.
    const used = act(second, 'useCard', 'fanatic');
    expect([used.runes, used.trophies, used.piles.fanatic!.length]).toEqual([1, [], 6]);
    expect(act(used, 'defeat', 'fanatic').trophies).toHaveLength(1);
    // Without an Event it would do nothing, so it stays.
    expect(canUse(act(arrange({ power: 3 }), 'defeat', 'fanatic'), 'useCard')).toBe(false);
  },
  'fettered-soul'() {
    const asked = defeat('fettered-soul', { row: OTHERS.slice(1), centerDeck: ['mephit'] });
    expect([honor(asked), options(asked), asked.pending!.optional]).toEqual([2, ['mephit', ...OTHERS.slice(1)].sort(), true]);
  },
  granger() {
    const alone = play('granger', { hand: ['militia', 'starchild', 'wolf-shaman'] });
    expect([alone.runes, honor(alone)]).toEqual([1, 1]);
    const none = act(alone, 'playCard', 'militia');
    const united = act(none, 'playCard', 'starchild');
    expect([united.runes, honor(united)]).toEqual([1 + 1 + 1, 1 + 1 + 1]);
    expect(act(united, 'playCard', 'wolf-shaman').runes).toBe(4); // Once.
    expect(play('granger', { played: ['wolf-shaman'] }).runes).toBe(2);
  },
  'grease-monk'() {
    const state = play('grease-monk', { row: ['shadow-star'], runes: 5 });
    expect(act(state, 'acquire', 'shadow-star').runes).toBe(6 - 2);
  },
  'hedron-rising'() {
    const event = 'hedron-rising';
    const later = act(arrange({ event, constructs: ['synchronizer'], hand: ['shadow-star'] }), 'playCard', 'shadow-star');
    expect(later.runes).toBe(1);
    // Runes for Mechana Constructs pay for it too.
    expect(act(arrange({ event, row: ['shadow-star'], mechanaRunes: 3 }), 'acquire', 'shadow-star').mechanaRunes).toBe(0);
    // The Fanatic waits for the Nemesis.
    expect(canUse(arrange({ event, trophies: ['fanatic'], constructs: ['shadow-star'] }), 'useCard')).toBe(false);
  },
  'hoarding-tyrant': () => trophy('hoarding-tyrant', 6, 4, (after) => expect(after.runes).toBe(2)),
  'hoarding-whelp': () => trophy('hoarding-whelp', 3, 2, (after) => expect(after.power).toBe(1)),
  'honey-siren'() {
    const fate = enter('honey-siren', { discard: ['militia', 'muramasa'] });
    expect([options(fate), fate.pending!.optional]).toEqual([['militia'], true]);
    const placed = choose(fate, 'militia');
    expect(names(placed, placed.deck).at(-1)).toBe('militia');
    const asked = act(play('honey-siren', { row: ['wolf-shaman', 'demon-slayer'], runes: 9 }), 'acquire', 'wolf-shaman');
    const top = choose(asked, 'wolf-shaman');
    expect(names(top, top.deck).at(-1)).toBe('wolf-shaman');
    expect(act(top, 'acquire', 'demon-slayer').pending).toBeNull();
    expect(act(choose(asked, null), 'acquire', 'demon-slayer').pending).not.toBeNull(); // Not used up.
  },
  lionheart() {
    const state = play('lionheart', { hand: ['wolf-shaman'] });
    expect([honor(state), state.hand.length]).toEqual([3, 1]);
    expect(act(state, 'playCard', 'wolf-shaman').hand).toHaveLength(2);
  },
  minotaur: () => trophy('minotaur', 4, 3, (after) => expect(after.hand).toHaveLength(1)),
  nemesis() {
    const fate = enter('nemesis', { event: 'void-rising', centerDeck: ['mephit', 'mephit'] });
    expect([fate.event, names(fate, fate.void).includes('void-rising')]).toEqual([null, true]);
    let state = defeat('nemesis', { row: OTHERS.slice(1), centerDeck: ['mephit'], void: ['minotaur', 'hoarding-whelp', 'unchained-fates', 'hoarding-tyrant', 'mephit'] });
    expect([honor(state), options(state), state.pending!.optional]).toEqual([6, ['hoarding-tyrant', 'hoarding-whelp', 'minotaur', 'unchained-fates'], true]);
    for (const id of ['minotaur', 'hoarding-tyrant', 'hoarding-whelp']) state = choose(state, id);
    expect([names(state, state.trophies), state.pending]).toEqual([['minotaur', 'hoarding-tyrant', 'hoarding-whelp'], null]);
    expect(honor(state)).toBe(6); // They were not defeated.
  },
  nihilmancer() {
    const asked = play('nihilmancer', { hand: ['militia'] });
    expect([asked.power, choose(asked, 'militia').power, choose(asked, null).power]).toEqual([2, 3, 2]);
  },
  'nook-hound'() {
    const asked = play('nook-hound', { deck: ['mystic', 'militia'] });
    expect([asked.pending!.step, asked.hand]).toMatchObject([{ do: 'chooseOne', card: asked.deck.at(-1) }, []]);
    const gone = pick(asked, 0);
    expect([names(gone, gone.discard), names(gone, gone.hand)]).toEqual([['militia'], ['mystic']]);
    const left = pick(asked, 1);
    expect([left.discard, names(left, left.hand)]).toEqual([[], ['militia']]);
    const fate = enter('nook-hound', { deck: ['mystic', 'militia', 'apprentice'] });
    expect(fate.pending!.step.fateOf).toBe(fate.row[0]);
    expect(names(fate, pick(fate, 0).discard)).toEqual(['militia']); // Tormented Soul drew the Apprentice.
    // Not discarding by the player's own choice of cards, so Arha Rising does not give it back.
    expect(pick(play('nook-hound', { event: 'arha-rising' }), 0).pending).toBeNull();
  },
  'noxious-soul': () => honorOnly('noxious-soul', 5, 4),
  'ogo-rising'() {
    const event = 'ogo-rising';
    const first = play('militia', { event, played: [], hand: ['granger', 'mystic', 'dandelion-witch'], sets: ALL_SETS });
    expect(act(first, 'playCard', 'granger').runes).toBe(2); // United with the Militia.
    expect(honor(act(first, 'playCard', 'dandelion-witch'))).toBe(2);
    const second = act(play('granger', { event, hand: ['mystic'] }), 'playCard', 'mystic');
    expect(second.runes).toBe(3); // Only the first Hero counts.
    fanatic(event, (after) => expect(after.runes).toBe(1));
  },
  'p-r-i-m-e'() {
    const asked = play('p-r-i-m-e', { row: ['muramasa', 'mephit'] });
    expect(pick(asked, 1).runes).toBe(3);
    const free = choose(pick(asked, 0), 'muramasa');
    expect([names(free, free.discard), free.runes]).toEqual([['muramasa'], 0]);
    expect([play('p-r-i-m-e').runes, play('p-r-i-m-e').pending]).toEqual([3, null]); // No Construct to take.
    const back = play('watchmakers-altar', { discard: ['p-r-i-m-e'] });
    expect([options(back), back.pending!.optional]).toEqual([['p-r-i-m-e'], true]);
    expect(names(back, choose(back, 'p-r-i-m-e').hand)).toEqual(['p-r-i-m-e']);
    expect(play('shadow-star', { discard: ['p-r-i-m-e'] }).pending).toBeNull();
  },
  'penumbral-edge': () => edges('penumbral-edge', 'umbral-edge'),
  'personal-wormhole'() {
    const asked = play('personal-wormhole', { hand: ['watchmakers-altar'], discard: ['militia'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['militia', 'watchmakers-altar'], true]);
    expect(act(choose(asked, null), 'playCard', 'watchmakers-altar').pending).toBeNull(); // Once per turn.
  },
  'polaris-demon': () => honorOnly('polaris-demon', 5, 5),
  prodigal() {
    expect(options(play('prodigal', { row: ['mephit', 'minotaur', 'hoarding-whelp'] }))).toEqual(['cultist', 'fanatic', 'hoarding-whelp', 'mephit']);
  },
  'raj-psionic-master'() {
    const row = ['wolf-shaman', 'landtalker', 'demon-slayer', 'muramasa'];
    const asked = play('raj-psionic-master', { hand: ['militia', 'shadow-star'], row });
    expect(options(asked)).toEqual(['militia']); // Only Heroes.
    const take = choose(asked, 'militia');
    const worth = (id: string) => CARDS.find((card) => card.id === id)!.honor;
    expect(options(take)).toEqual([...row.filter((id) => id !== 'muramasa' && worth(id) <= 2), 'mystic', 'heavy-infantry'].sort());
    const after = choose(take, 'wolf-shaman');
    expect(names(after, after.hand).sort()).toEqual(['shadow-star', 'wolf-shaman']);
    expect(play('raj-psionic-master', { hand: ['shadow-star'], row }).pending).toBeNull();
  },
  'rise-of-the-cult'() {
    const event = 'rise-of-the-cult';
    const state = arrange({ event, power: 7 });
    const cultist = act(state, 'defeat', 'cultist');
    expect([cultist.power, honor(cultist)]).toEqual([4, 2]);
    const both = act(cultist, 'defeat', 'fanatic');
    expect([both.power, honor(both)]).toEqual([0, 4]);
    expect(() => act(arrange({ event, power: 2 }), 'defeat', 'cultist')).toThrow(/not enough Power/);
    expect(options(play('prodigal', { event }))).toEqual(['cultist']); // The Fanatic costs 4 now.
    fanatic(event, (after) => expect(honor(after)).toBe(1));
  },
  'scrap-flinger'() {
    const asked = play('scrap-flinger', { constructs: ['shadow-star'] });
    expect([asked.power, options(asked), asked.pending!.optional]).toEqual([2, ['shadow-star'], true]);
    const after = choose(asked, 'shadow-star');
    expect([after.power, names(after, after.discard), after.constructs]).toEqual([4, ['shadow-star'], []]);
  },
  shadowcaster() {
    const asked = play('shadowcaster', { hand: ['militia'], discard: ['apprentice'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['militia', 'mystic'], true]);
    const after = choose(asked, 'militia');
    expect([after.hand.length, after.pending]).toEqual([2, null]);
    const event = choose(play('shadowcaster', { event: 'void-rising', hand: ['militia'], discard: ['apprentice'] }), null);
    expect([options(event), event.pending!.optional]).toEqual([['apprentice'], true]);
  },
  'snake-shaman'() {
    expect(play('snake-shaman', { event: 'ogo-rising' }).runes).toBe(2);
    const state = play('snake-shaman', { runes: 5 });
    const asked = act(state, 'useCard', 'snake-shaman'); // Any time this turn.
    expect(legalActions(asked)).toHaveLength(4);
    const after = pick(asked, 2);
    expect([after.runes, honor(after), canUse(after, 'useCard')]).toEqual([3, 3, false]);
    expect(legalActions(act(play('snake-shaman', { runes: 1 }), 'useCard', 'snake-shaman'))).toHaveLength(2);
    const next = endTurn(play('snake-shaman', { row: OTHERS, centerDeck: ['mephit', 'mephit'], deck: Array(9).fill('mystic') }));
    expect(next.traders).toEqual([]);
  },
  'soul-assassin'() {
    const state = play('soul-assassin', { row: ['tormented-soul', 'tormented-soul'], power: 6 });
    expect(state.power).toBe(8);
    expect(act(state, 'defeat', 'cultist').runes).toBe(0);
    const paid = act(state, 'defeat', 'tormented-soul');
    expect([paid.runes, act(paid, 'defeat', 'tormented-soul').runes]).toEqual([2, 2]);
  },
  starchild() {
    const state = play('starchild');
    expect([state.runes, honor(state), state.hand.length]).toEqual([1, 1, 1]);
  },
  synchronizer() {
    const state = play('synchronizer', { hand: ['watchmakers-altar'] });
    expect([state.runes, act(state, 'playCard', 'watchmakers-altar').runes]).toEqual([1, 1]); // Once per turn.
  },
  'syril-runic-alpha'() {
    const state = play('syril-runic-alpha', { hand: ['wolf-shaman'] });
    expect([state.runes, state.power, act(state, 'playCard', 'wolf-shaman').power]).toEqual([3, 0, 3]);
  },
  'tarik-the-trickster'() {
    const asked = defeat('tarik-the-trickster', { row: ['landtalker', 'muramasa'] });
    expect([honor(asked), options(asked), asked.pending!.optional]).toEqual([5, ['landtalker'], true]);
    const after = choose(asked, 'landtalker');
    expect([after.runes, names(after, after.row).includes('landtalker')]).toEqual([3, true]);
    // A copied trade can still be used later.
    const trade = choose(defeat('tarik-the-trickster', { row: ['snake-shaman'] }), 'snake-shaman');
    expect(honor(pick(act(trade, 'useCard', 'tarik-the-trickster'), 0))).toBe(6);
  },
  'tower-askara'() {
    const asked = play('tower-askara', { hand: ['arha-initiate', 'militia'] });
    expect([asked.hand.length, asked.pending!.optional]).toEqual([5, false]);
    expect(choose(asked, 'arha-initiate').pending).toBeNull(); // One Enlightened card is enough.
    const two = choose(asked, 'militia');
    expect(choose(two, 'mystic').pending).toBeNull();
    expect(choose(two, 'mystic').discard).toHaveLength(2);
  },
  'treasures-of-the-study'() {
    const state = play('treasures-of-the-study', { hand: ['militia', 'apprentice'] });
    const after = choose(choose(act(state, 'useConstruct', 'treasures-of-the-study'), 'militia'), 'apprentice');
    expect([honor(after), after.discard.length, after.hand]).toEqual([3, 2, []]);
    expect(canUse(play('treasures-of-the-study', { hand: ['militia'] }))).toBe(false);
  },
  'umbral-edge': () => edges('umbral-edge', 'penumbral-edge'),
  'unchained-fates': () => trophy('unchained-fates', 7, 5, (after) => expect(after.hand).toHaveLength(2)),
  'vandal-soul': () => honorOnly('vandal-soul', 4, 3),
  'void-militia'() {
    const state = play('void-militia', { row: ['tormented-soul', 'tormented-soul'], power: 6 });
    expect(act(state, 'defeat', 'cultist').power).toBe(5); // Full price: not in the center row.
    const cheap = act(state, 'defeat', 'tormented-soul');
    const { cost } = definition(state, state.row.at(-1)!);
    const price = (cost as { power: number }).power;
    expect(cheap.power).toBe(7 - price + 1);
    expect(act(cheap, 'defeat', 'tormented-soul').power).toBe(cheap.power - price);
  },
  'void-rising'() {
    const event = 'void-rising';
    const state = arrange({ event, row: ['tormented-soul', 'tormented-soul'], power: 9 });
    expect(honor(act(state, 'defeat', 'cultist'))).toBe(1);
    const reward = definition(state, state.row.at(-1)!).rewardHonor!;
    const once = act(state, 'defeat', 'tormented-soul');
    expect([honor(once), honor(act(once, 'defeat', 'tormented-soul'))]).toEqual([reward + 1, 2 * reward + 1]);
    fanatic(event, (after) => expect([options(after), after.pending!.optional]).toEqual([['militia'], false]), { discard: ['militia'] });
    expect(canUse(arrange({ event, trophies: ['fanatic'] }), 'useCard')).toBe(false);
  },
  'weapon-303v'() {
    const state = play('weapon-303v', { hand: ['watchmakers-altar'] });
    expect([state.power, act(state, 'playCard', 'watchmakers-altar').power]).toEqual([3, 3]);
  },
};

function edges(id: string, other: string): void {
  const alone = play(id, { hand: [other] });
  expect(alone.power).toBe(2);
  expect(act(alone, 'playCard', other).power).toBe(8); // Each now gives 4, also the one that was here first.
}

function fanatic(event: string, check: (after: GameState) => void, layout: Layout = {}): void {
  check(act(arrange({ event, trophies: ['fanatic'], ...layout }), 'useCard', 'fanatic'));
}

describe('Storm of Souls cards', () => {
  it('has a test for all 53', () => {
    const all = CARDS.filter((card) => card.set === 'storm-of-souls').map((card) => card.id);
    expect(Object.keys(TESTS).sort()).toEqual(all.sort());
  });
  it.each(Object.entries(TESTS))('%s', (_id, test) => test());
});

const EVENTS = CARDS.filter(({ type, set }) => type === 'event' && set === 'storm-of-souls').map(({ id }) => id);

describe.each(EVENTS)('the Event %s', (id) => {
  it('takes over when it is revealed at the start, on your turn and on the opponent\'s turn', () => {
    const seed = Array.from({ length: 500 }, (_, index) => index).find((index) => {
      const { event, cards } = newGame(index, 'samael', 50, WITH_STORM);
      return event !== null && cards[event] === id;
    });
    const start = newGame(seed!, 'samael', 50, WITH_STORM);
    expect(start.row).not.toContain(null);

    const other = EVENTS.find((event) => event !== id)!;
    for (const state of [
      enter(id, { event: other, centerDeck: ['mephit'] }),
      enterOnTheirTurn(id, { event: other }),
      enterOnTheirTurn(id, { event: other, mode: 'nemesis' }),
      enterOnTheirTurn(id, { event: other, mode: 'nemesis-hard' }),
    ]) {
      expect(names(state, [state.event])).toEqual([id]);
      expect(names(state, state.row)).not.toContain(id);
      expect(names(state, [...state.void, ...state.centerDeck])).toContain(other);
    }
  });
});

describe('Events', () => {
  it('leave gaps in the row when nothing but Events is left', () => {
    const state = act(arrange({ row: ['wolf-shaman'], runes: 3, void: ['void-rising'], centerDeck: ['ogo-rising'], event: 'arha-rising' }), 'acquire', 'wolf-shaman');
    expect([names(state, [state.event]), state.row.filter(Boolean)]).toEqual([['ogo-rising'], []]);
  });

  it('count from the one in force when the Monster is defeated', () => {
    const layout = { row: ['mephit', ...OTHERS.slice(1)], power: 9 };
    const leaves = act(arrange({ ...layout, event: 'void-rising', centerDeck: ['muramasa', 'ogo-rising'] }), 'defeat', 'mephit');
    const arrives = act(arrange({ ...layout, event: 'ogo-rising', centerDeck: ['muramasa', 'void-rising'] }), 'defeat', 'mephit');
    expect([honor(leaves), honor(arrives)]).toEqual([3, 2]);
  });

  it('do nothing for the opponent', () => {
    const next = endTurn(arrange({ event: 'void-rising', row: [...OTHERS.slice(1), 'mephit'], deck: Array(12).fill('mystic'), centerDeck: ['mephit', 'mephit'] }));
    expect(next.honorTokens).toEqual({ player: 0, opponent: 2 });
  });
});

describe('what an Event does is in the log, so it can be shown', () => {
  /** The Event and the card it helped, for each time one did something. */
  const effects = (state: GameState) =>
    state.log.flatMap((entry) => (entry.type === 'eventEffect' ? [names(state, entry.to === undefined ? [entry.card] : [entry.card, entry.to])] : []));

  it('names the card it helped', () => {
    expect(effects(play('mystic', { event: 'ogo-rising' }))).toEqual([['ogo-rising', 'mystic']]);
    expect(effects(play('shadow-star', { event: 'hedron-rising' }))).toEqual([['hedron-rising', 'shadow-star']]);
    const discarded = choose(play('temple-librarian', { event: 'arha-rising', hand: ['militia'] }), 'militia');
    expect(effects(discarded)).toEqual([]);
    expect(effects(choose(discarded, 'militia'))).toEqual([['arha-rising', 'militia']]);
  });

  it('notes Honor from an Event, even one that is replaced at that moment', () => {
    expect(effects(defeat('mephit', { event: 'void-rising', centerDeck: ['muramasa', 'ogo-rising'] }))).toEqual([['void-rising']]);
    expect(effects(act(arrange({ power: 9, event: 'rise-of-the-cult' }), 'defeat', 'cultist'))).toEqual([['rise-of-the-cult']]);
  });

  it('says nothing when the Event changed nothing', () => {
    expect(effects(play('wolf-shaman', { event: 'ogo-rising' }))).toEqual([]);
    expect(effects(play('hedron-cannon', { event: 'hedron-rising' }))).toEqual([]);
    expect(effects(defeat('mephit', { event: 'ogo-rising' }))).toEqual([]);
  });
});

describe('Trophies', () => {
  it('are worth their Honor to the opponent, who does not keep them', () => {
    const next = endTurn(arrange({ row: [...OTHERS.slice(1), 'minotaur'], deck: Array(12).fill('mystic'), centerDeck: ['mephit', 'mephit'] }));
    expect([next.honorTokens.opponent, names(next, next.void), next.trophies]).toEqual([3, ['minotaur'], []]);
  });

  it('stay from turn to turn', () => {
    const next = endTurn(arrange({ trophies: ['minotaur'], row: OTHERS, deck: Array(12).fill('mystic'), centerDeck: ['mephit', 'mephit'] }));
    expect(act(next, 'useCard', 'minotaur').hand).toHaveLength(6);
  });

  it('can go to the discard pile instead with Samael the Fallen', () => {
    const start = arrange({ sets: ALL_SETS, trophies: ['samael-the-fallen'], row: ['minotaur', ...OTHERS.slice(1)], centerDeck: ['mephit'], power: 4 });
    const asked = act(start, 'defeat', 'minotaur');
    expect(asked.pending!.step).toMatchObject({ choices: [{ label: 'Your Discard Pile' }, { label: 'In front of you' }] });
    const discarded = pick(asked, 0);
    expect([names(discarded, discarded.discard), names(discarded, discarded.trophies)]).toEqual([['minotaur'], ['samael-the-fallen']]);
    const kept = pick(asked, 1);
    expect([kept.discard, names(kept, kept.trophies)]).toEqual([[], ['samael-the-fallen', 'minotaur']]);
    expect(legalActions(start).some(({ type }) => type === 'useCard')).toBe(false); // Samael himself is no Trophy.
  });

  it('defeated in the Void with Sadranis can stay with you or go under the center deck', () => {
    const asked = choose(play('sadranis-dark-emissary', { sets: ALL_SETS, void: ['minotaur'], row: OTHERS, power: 1 }), 'minotaur');
    const kept = pick(asked, 1);
    expect(names(kept, kept.trophies)).toEqual(['minotaur']);
    const under = pick(asked, 0);
    expect([under.trophies, names(under, under.centerDeck)]).toEqual([[], ['minotaur']]);
  });
});

describe('a Fanatic during Hedron Rising', () => {
  const start = (layout: Layout = {}) =>
    arrange({
      event: 'hedron-rising', mode: 'nemesis', trophies: ['fanatic'], constructs: ['muramasa', 'shadow-star'],
      deck: Array(12).fill('mystic'), row: OTHERS, centerDeck: ['mephit', 'mephit', 'watchmakers-altar', 'tormented-soul'], ...layout,
    });

  it('can save one Construct from the Nemesis', () => {
    // The last card drawn, on the left, is the trigger.
    const asked = endTurn(start());
    expect([asked.pending!.step.do, options(asked), asked.pending!.optional]).toEqual(['saveConstruct', ['muramasa', 'shadow-star'], true]);
    const saved = choose(asked, 'shadow-star');
    expect([names(saved, saved.constructs), saved.trophies, names(saved, saved.discard)]).toEqual([['shadow-star'], [], ['muramasa']]);
    expect(saved.turn).toBe(2);
    const lost = choose(asked, null);
    expect([lost.constructs, names(lost, lost.trophies)]).toEqual([[], ['fanatic']]);
  });

  it('is not asked without one, or during another Event', () => {
    for (const layout of [{ trophies: [] }, { event: 'ogo-rising' }]) {
      expect(endTurn(start(layout)).constructs).toEqual([]);
    }
  });
});

describe('several cards that could move an acquired Hero', () => {
  const start = () =>
    act(arrange({ sets: ALL_SETS, constructs: ['eye-of-destiny', 'stone-circle'], hand: ['honey-siren'], row: ['wolf-shaman', 'demon-slayer', ...OTHERS.slice(2)], centerDeck: ['mephit', 'mephit'], runes: 20 }), 'playCard', 'honey-siren');

  it('are listed, and the ones not picked are offered again', () => {
    const asked = act(start(), 'acquire', 'wolf-shaman');
    const labels = (state: GameState) => (state.pending!.step.do === 'chooseOne' ? state.pending!.step.choices.map(({ label }) => label) : []);
    expect(labels(asked)).toEqual([
      'Eye of Destiny: into your Hand', 'Stone Circle: on top of your Deck', 'Honey Siren: on top of your Deck', 'Leave it in the Discard Pile',
    ]);
    const eye = pick(asked, 0);
    expect(names(eye, eye.hand)).toEqual(['wolf-shaman']);
    expect(labels(act(eye, 'acquire', 'demon-slayer'))).toHaveLength(3);
    expect(labels(act(pick(asked, 3), 'acquire', 'demon-slayer'))).toHaveLength(4);
    const siren = pick(asked, 2);
    expect(names(siren, siren.deck).at(-1)).toBe('wolf-shaman');
    expect(allCards(siren)).toHaveLength(siren.cards.length);
  });
});
