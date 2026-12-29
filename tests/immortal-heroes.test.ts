import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/cards.generated.ts';
import type { SetId } from '../src/data/types.ts';
import { applyAction, legalActions, newGame } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import { act, allCards, arrange as arrangeBase, choose, endTurn, names, options, pick, WITH_IMMORTAL } from './helpers.ts';

type Layout = Parameters<typeof arrangeBase>[0];
const SETS: readonly SetId[] = ['fourth-edition', 'storm-of-souls', 'immortal-heroes'];
/** A full center row, so nothing refills it. None of them has a Fate. */
const OTHERS = ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'temple-librarian'];
const FILLER = Array<string>(4).fill('mystic');
/** On top of the pile, so that the next Soul Gem is known. */
const GEM = 'gem-landtalker';
const arrange = (layout: Layout) => arrangeBase({ sets: SETS, row: [], centerDeck: [], deck: FILLER, gemPile: [GEM], ...layout });
const play = (id: string, layout: Layout = {}) => act(arrange({ ...layout, hand: [id, ...(layout.hand ?? [])] }), 'playCard', id);
const defeat = (id: string, layout: Layout = {}) => act(arrange({ power: 9, ...layout, row: [id, ...(layout.row ?? [])] }), 'defeat', id);
const useGem = (id: string, layout: Layout = {}) => act(arrange({ gemPile: [], ...layout, gems: [`gem-${id}`] }), 'useCard', `gem-${id}`);
const honor = (state: GameState) => state.honorTokens.player;
const gems = (state: GameState) => names(state, state.gems);
const canUse = (state: GameState, type: 'useConstruct' | 'useCard' = 'useConstruct') => legalActions(state).some((action) => action.type === type);
const fanatic = (event: string, layout: Layout = {}) => act(arrange({ event, trophies: ['fanatic'], ...layout }), 'useCard', 'fanatic');
const effects = (state: GameState) => state.log.filter(({ type }) => type === 'eventEffect').length;

/** One main test for each card, except the Soul Gems. */
const TESTS: Record<string, () => void> = {
  'aaron-the-godslayer'() {
    const asked = play('aaron-the-godslayer', { row: ['kythis-rebel-godling', 'wolf-shaman'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['cultist', 'fanatic', 'kythis-rebel-godling'], false]);
    expect(honor(choose(asked, 'kythis-rebel-godling'))).toBe(8);
  },
  'acidic-crawler'() {
    const state = defeat('acidic-crawler', { constructs: ['shadow-star'] });
    expect([honor(state), state.power, state.constructs.length]).toEqual([5, 9 - 6 + 1, 1]); // Shadow Star gives 1 Power each turn.
  },
  'akam-the-genie'() {
    let state = defeat('akam-the-genie');
    expect([honor(state), names(state, state.trophies)]).toEqual([3, ['akam-the-genie']]);
    state = pick(act(state, 'useCard', 'akam-the-genie'), 0);
    expect([state.runes, state.power, canUse(state, 'useCard')]).toEqual([2, 2, false]); // Once per turn.
    state = arrange({ trophies: ['akam-the-genie'], row: OTHERS, centerDeck: ['mephit', 'mephit', 'tormented-soul', 'tormented-soul'] });
    const card = state.trophies[0]!;
    for (const left of [2, 1]) {
      state = pick(act(state, 'useCard', 'akam-the-genie'), 1);
      expect([state.power, state.wishes[card]]).toEqual([2, left]);
      state = endTurn(state);
      while (state.pending) state = applyAction(state, legalActions(state).at(-1)!);
    }
    state = pick(act(state, 'useCard', 'akam-the-genie'), 0);
    expect([state.runes, state.trophies, state.wishes, state.void.includes(card)]).toEqual([2, [], {}, true]);
  },
  annihilation() {
    const event = 'annihilation';
    const asked = act(arrange({ event, row: ['shade-of-the-black-watch'], runes: 9, hand: ['militia'] }), 'acquire', 'shade-of-the-black-watch');
    expect([options(asked), asked.pending!.optional]).toEqual([['militia', 'shade-of-the-black-watch'], true]);
    expect([choose(asked, 'militia').hand, effects(choose(asked, 'militia')), effects(choose(asked, null))]).toEqual([[], 1, 0]);
    expect(act(arrange({ event, row: ['wolf-shaman'], runes: 9 }), 'acquire', 'wolf-shaman').pending).toBeNull();
    // Every time, not once per turn.
    const twice = act(choose(asked, null), 'acquire', 'heavy-infantry');
    expect(twice.pending).toBeNull(); // No faction.
    expect(fanatic(event).power).toBe(1);
  },
  'arha-medium'() {
    const state = play('arha-medium');
    expect(state.pending).not.toBeNull();
  },
  'askara-of-souls'() {
    const state = play('askara-of-souls');
    expect([gems(state), canUse(state, 'useCard')]).toEqual([[GEM], true]);
  },
  'astrolabe-trx'() {
    const state = play('astrolabe-trx', { hand: ['watchmakers-altar'] });
    expect([honor(state), honor(act(state, 'playCard', 'watchmakers-altar'))]).toEqual([1, 1]);
    expect(honor(play('shadow-star', { constructs: ['astrolabe-trx'] }))).toBe(0);
  },
  'beast-staff'() {
    const state = play('beast-staff', { runes: 1, deck: ['mystic', 'avatar-golem'] });
    expect(state.power).toBe(1);
    const after = act(state, 'useConstruct', 'beast-staff');
    const golem = CARDS.find(({ id }) => id === 'avatar-golem')!;
    expect([after.runes, honor(after), names(after, after.deck), canUse(after)]).toEqual([0, golem.honor, ['mystic', 'avatar-golem'], false]);
    expect([canUse(play('beast-staff')), canUse(play('beast-staff', { runes: 1, deck: [] }))]).toEqual([false, false]);
  },
  'belthar-soul-collector'() {
    const state = act(play('belthar-soul-collector', { row: ['tormented-soul', 'tormented-soul'], power: 9 }), 'defeat', 'cultist');
    expect([state.power, state.runes]).toEqual([10, 0]);
    const first = act(state, 'defeat', 'tormented-soul');
    expect([first.runes, act(first, 'defeat', 'tormented-soul').runes]).toEqual([3, 3]);
  },
  'cackling-jackal'() {
    const state = defeat('cackling-jackal');
    expect(honor(state)).toBe(2);
    const after = act(state, 'useCard', 'cackling-jackal');
    expect([after.runes, after.trophies]).toEqual([1, []]);
  },
  'cosmic-protocol'() {
    const event = 'cosmic-protocol';
    const asked = act(arrange({ event, row: ['hedron-cannon'], constructs: ['workshop-gargoyle', 'astrolabe-trx'].slice(1), runes: 9 }), 'acquire', 'hedron-cannon');
    expect([asked.pending!.step.do, asked.pending!.optional]).toEqual(['moveAcquired', true]);
    const after = choose(asked, 'hedron-cannon');
    expect([names(after, after.constructs), after.discard, honor(after), effects(after)]).toEqual([['astrolabe-trx', 'hedron-cannon'], [], 0, 1]); // Not played.
    expect(names(asked, choose(asked, null).discard)).toEqual(['hedron-cannon']);
    expect(act(arrange({ event, row: ['shadow-star'], runes: 9 }), 'acquire', 'shadow-star').pending).toBeNull();
    // With another card that moves it, the player picks one.
    const both = act(arrange({ event, row: ['hedron-cannon'], constructs: ['rocket-courier-x-99'], runes: 9 }), 'acquire', 'hedron-cannon');
    expect(both.pending!.step).toMatchObject({ do: 'chooseOne', about: 'move' });
    expect(names(both, pick(both, 1).constructs)).toEqual(['rocket-courier-x-99', 'hedron-cannon']);
    const cheap = fanatic(event, { runes: 6, row: ['hedron-cannon'] });
    expect(act(cheap, 'acquire', 'hedron-cannon').runes).toBe(0);
  },
  'deathsworn-warrior'() {
    const asked = play('deathsworn-warrior', { hand: ['militia', 'apprentice'] });
    expect([asked.power, options(asked), asked.pending!.optional]).toEqual([1, ['apprentice', 'militia'], true]);
    const more = choose(asked, 'militia');
    const second = pick(more, 0);
    expect([options(second), second.played]).toEqual([['apprentice'], []]);
    expect(choose(second, 'apprentice').hand).toEqual([]);
    expect([pick(more, 1).pending, choose(asked, null).pending]).toEqual([null, null]);
    const fate = act(arrange({ power: 3, row: ['tormented-soul', ...OTHERS.slice(1)], centerDeck: ['deathsworn-warrior'], hand: ['militia'] }), 'defeat', 'tormented-soul');
    expect([options(fate), fate.pending!.optional]).toEqual([['militia', 'mystic'], true]); // The Soul's reward is a card.
  },
  'driller-mark-iv'() {
    const state = play('driller-mark-iv', { hand: ['watchmakers-altar'] });
    expect([gems(state), gems(act(state, 'playCard', 'watchmakers-altar'))]).toEqual([[GEM], [GEM]]);
  },
  'elan-soul-marshal'() {
    const state = play('elan-soul-marshal');
    expect([gems(state), state.hand.length]).toEqual([[GEM], 1]);
  },
  'energy-monk'() {
    const asked = play('energy-monk', { constructs: ['shadow-star'] });
    expect([asked.power, options(asked), asked.pending!.optional]).toEqual([2, ['shadow-star'], true]); // Shadow Star's own Power waits.
    const after = choose(asked, 'shadow-star');
    expect([names(after, after.hand), after.constructs]).toEqual([['shadow-star'], []]);
  },
  growmites() {
    const state = defeat('growmites', { row: ['growmites', 'growmites', 'mephit'] });
    expect([honor(state), canUse(state, 'useCard')]).toEqual([2, false]);
    const second = act(state, 'defeat', 'growmites');
    expect(honor(second)).toBe(2 + 4);
    expect(honor(act(second, 'defeat', 'growmites'))).toBe(2 + 4 + 6); // Both in front of the player help.
  },
  'hedron-pyromaniac'() {
    const asked = play('hedron-pyromaniac', { constructs: ['shadow-star'] });
    expect([asked.runes, options(asked), asked.pending!.optional]).toEqual([2, ['shadow-star'], true]);
    const after = choose(asked, 'shadow-star');
    expect([gems(after), names(after, after.discard)]).toEqual([[GEM], ['shadow-star']]);
    expect(gems(choose(asked, null))).toEqual([]);
  },
  'kythis-rebel-godling'() {
    const state = defeat('kythis-rebel-godling', { row: OTHERS.slice(1), centerDeck: Array(3).fill('mephit') });
    expect([honor(state), gems(state), canUse(state, 'useCard')]).toEqual([8, [GEM], true]);
    const next = endTurn(state);
    expect([next.gems.length, names(next, next.spentGems)]).toEqual([1, [GEM]]);
    expect(legalActions(next).filter(({ type }) => type === 'useCard')).toHaveLength(1); // Only the Soul Gem.
  },
  'moment-of-clarity'() {
    const event = 'moment-of-clarity';
    const asked = act(arrange({ event, row: ['arha-initiate'], runes: 9 }), 'acquire', 'arha-initiate');
    expect(asked.pending!.step.do).toBe('chooseOne');
    expect([pick(asked, 0).hand.length, effects(pick(asked, 0)), pick(asked, 1).hand.length, effects(pick(asked, 1))]).toEqual([1, 1, 0, 0]);
    expect(act(arrange({ event, row: ['wolf-shaman'], runes: 9 }), 'acquire', 'wolf-shaman').pending).toBeNull();
    const trophy = fanatic(event, { hand: ['militia'], deck: [] });
    const mystic = choose(choose(trophy, 'militia'), 'mystic');
    expect(names(mystic, mystic.hand)).toEqual(['mystic']);
    expect(canUse(arrange({ event, trophies: ['fanatic'] }), 'useCard')).toBe(false);
  },
  'nothing-man'() {
    const state = defeat('nothing-man');
    expect([honor(state), gems(act(state, 'useCard', 'nothing-man'))]).toEqual([3, [GEM]]);
  },
  'orb-of-nyx'() {
    const state = play('orb-of-nyx', { row: ['tormented-soul', 'tormented-soul'], power: 6 });
    expect(state.power).toBe(9);
    const one = act(act(state, 'defeat', 'cultist'), 'defeat', 'tormented-soul');
    expect([one.gems.length, act(one, 'defeat', 'tormented-soul').gems.length]).toEqual([1, 2]);
  },
  recyclicrab() {
    const asked = play('watchmakers-altar', { discard: ['recyclicrab', 'recyclicrab'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['recyclicrab'], true]);
    expect(choose(choose(asked, 'recyclicrab'), 'recyclicrab').hand).toHaveLength(2);
  },
  repurposer() {
    const asked = play('repurposer', { discard: ['shadow-star', 'militia'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['shadow-star'], true]);
    expect(choose(asked, 'shadow-star').hand).toHaveLength(1);
    // With nothing to return yet, it waits for a later Construct.
    const waits = play('repurposer', { hand: ['watchmakers-altar'] });
    expect([waits.pending, waits.used]).toEqual([null, []]);
  },
  'sabre-the-moonlit'() {
    const state = play('sabre-the-moonlit', { hand: ['wolf-acolyte'] });
    const all = (now: GameState) => [now.runes, honor(now), now.power, 4 - now.deck.length];
    expect(all(state)).toEqual([1, 1, 1, 1]);
    expect(all(act(state, 'playCard', 'wolf-acolyte'))).toEqual([3, 2, 2, 3]); // The Wolf gives a Rune and a card.
  },
  'soulshaper'() {
    const asked = play('soulshaper', { hand: ['militia'], discard: ['apprentice'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['militia', 'soulshaper'], true]);
    for (const id of ['militia', 'soulshaper']) expect(gems(choose(asked, id))).toEqual([GEM]);
    expect(choose(asked, 'soulshaper').played).toEqual([]);
    expect(options(play('soulshaper', { discard: ['apprentice'], event: 'annihilation' }))).toEqual(['apprentice', 'soulshaper']);
  },
  'souls-unbound'() {
    const event = 'souls-unbound';
    expect(options(play('seer-of-the-forked-path', { event, row: ['mephit', 'landtalker'] }))).toEqual(['landtalker']);
    expect(gems(choose(fanatic(event, { hand: ['militia'] }), 'militia'))).toEqual([GEM]);
    expect(canUse(arrange({ event, trophies: ['fanatic'] }), 'useCard')).toBe(false);
  },
  'spark-sprayer'() {
    const asked = act(play('spark-sprayer', { constructs: ['watchmakers-altar'] }), 'useConstruct', 'spark-sprayer');
    expect(options(asked)).toEqual(['spark-sprayer', 'watchmakers-altar']);
    expect(choose(asked, 'watchmakers-altar').power).toBe(1);
    const event = act(play('spark-sprayer', { event: 'cosmic-protocol' }), 'useConstruct', 'spark-sprayer');
    expect(choose(event, 'spark-sprayer').power).toBe(2);
  },
  'spider-witch'() {
    const state = play('spider-witch', { hand: ['wolf-shaman'] });
    expect([honor(state), gems(state), gems(act(state, 'playCard', 'wolf-shaman'))]).toEqual([2, [], [GEM]]);
    expect(gems(play('spider-witch', { played: ['wolf-shaman'] }))).toEqual([GEM]);
  },
  'stone-circle-elder'() {
    const asked = play('stone-circle-elder', { row: ['wolf-shaman', 'sabre-the-moonlit'] });
    expect(options(asked)).toEqual(['heavy-infantry', 'mystic', 'wolf-shaman']);
    const after = choose(asked, 'wolf-shaman');
    expect([names(after, after.deck).at(-1), after.hand]).toEqual(['wolf-shaman', []]);
    // It draws the Hero it just took, unless the player puts it elsewhere.
    const drawn = choose(play('stone-circle-elder', { row: ['wolf-shaman'], event: 'the-great-eclipse' }), 'wolf-shaman');
    expect(names(drawn, drawn.hand)).toEqual(['wolf-shaman']);
  },
  'temple-guardian'() {
    const asked = play('temple-guardian', { row: ['nothing-man', 'acidic-crawler'] });
    expect(options(asked)).toEqual(['cultist', 'fanatic', 'nothing-man']);
    expect(choose(asked, 'nothing-man').hand).toEqual([]);
    expect(choose(play('temple-guardian', { row: ['nothing-man'], event: 'moment-of-clarity' }), 'nothing-man').hand).toHaveLength(1);
  },
  'the-great-eclipse'() {
    const event = 'the-great-eclipse';
    const asked = act(arrange({ event, row: ['wolf-shaman'], runes: 9 }), 'acquire', 'wolf-shaman');
    const after = choose(asked, 'wolf-shaman');
    expect([names(after, after.deck).at(-1), effects(after)]).toEqual(['wolf-shaman', 1]);
    expect(act(arrange({ event, row: ['arha-initiate'], runes: 9 }), 'acquire', 'arha-initiate').pending).toBeNull();
    expect(act(arrange({ event, row: ['the-world-tree'], runes: 9 }), 'acquire', 'the-world-tree').pending).toBeNull(); // Only Heroes.
    // A Hero played before and one still to come both count.
    const named = fanatic(event, { played: ['wolf-acolyte'], hand: ['demon-slayer', 'demon-slayer', 'spider-witch'] });
    expect(options(named)).toEqual(['demon-slayer', 'mystic']);
    const slayer = choose(named, 'demon-slayer');
    expect(gems(act(slayer, 'playCard', 'spider-witch'))).toEqual([GEM]);
    const waiting = act(play('spider-witch', { event, trophies: ['fanatic'], hand: ['demon-slayer'] }), 'playCard', 'demon-slayer');
    expect(waiting.gems).toEqual([]);
    expect(gems(choose(act(waiting, 'useCard', 'fanatic'), 'demon-slayer'))).toEqual([GEM]);
    expect(endTurn(arrangeBase({ sets: SETS })).lifeboundNames).toEqual([]);
  },
  'the-world-tree'() {
    const state = play('the-world-tree', { runes: 7, hand: ['wolf-acolyte', 'militia'] });
    const asked = act(state, 'useConstruct', 'the-world-tree');
    expect(legalActions(asked)).toHaveLength(5);
    const after = pick(asked, 4);
    expect([after.runes, honor(after), canUse(after)]).toEqual([2, 5, false]);
    expect(act(after, 'playCard', 'wolf-acolyte').runes).toBe(2 + 1 + 1);
    expect(act(after, 'playCard', 'militia').runes).toBe(2);
  },
  'trophy-hunter'() {
    const state = play('trophy-hunter', { row: ['nothing-man', 'nothing-man', 'mephit'], power: 9 });
    expect(state.power).toBe(11);
    const other = act(state, 'defeat', 'cultist');
    expect(other.power).toBe(9); // Not a Trophy Monster.
    const first = act(other, 'defeat', 'nothing-man');
    expect([first.power, act(first, 'defeat', 'nothing-man').power]).toEqual([6, 2]);
    expect(act(state, 'defeat', 'fanatic').power).toBe(11 - 3 + 1);
  },
  'void-avenger'() {
    const state = act(play('void-avenger', { row: ['tormented-soul', 'tormented-soul'], power: 9 }), 'defeat', 'tormented-soul');
    expect([gems(state), act(state, 'defeat', 'tormented-soul').gems.length]).toEqual([[GEM], 1]);
  },
  'wandering-askara'() {
    const asked = play('wandering-askara', { row: ['landtalker'], hand: ['wandering-askara'] });
    expect([asked.hand.length, options(asked), asked.pending!.optional]).toEqual([2, ['landtalker'], true]);
    const both = choose(act(choose(asked, null), 'playCard', 'wandering-askara'), null);
    const after = pick(both, 0);
    expect([after.played, after.extraTurns]).toEqual([[], 1]);
    expect([pick(both, 1).played.length, pick(both, 1).extraTurns]).toEqual([2, 0]);
  },
  'wolf-acolyte'() {
    const state = play('wolf-acolyte', { hand: ['wolf-acolyte'] });
    expect([state.runes, state.hand.length]).toEqual([1, 1]);
    expect(act(state, 'playCard', 'wolf-acolyte').hand).toHaveLength(2); // Each of the two draws a card.
  },
  'new-event'() {
    const enter = (state: GameState) => act(state, 'acquire', 'wolf-shaman');
    const layout: Layout = { row: OTHERS, runes: 9, centerDeck: ['mephit', 'new-event'], event: 'annihilation', eventPile: ['souls-unbound'] };
    const state = enter(arrange(layout));
    expect([names(state, [state.event]), names(state, state.spentEvents), names(state, state.void)]).toEqual([['souls-unbound'], ['annihilation'], ['new-event']]);
    expect(names(state, state.row)[0]).toBe('mephit');
    // An empty pile is made again from the Events that were replaced.
    const all = CARDS.filter(({ type, pile, set }) => type === 'event' && pile === 'center' && SETS.includes(set)).map(({ id }) => id);
    const spent = all.filter((id) => id !== 'annihilation');
    const again = enter(arrange({ ...layout, eventPile: [], spentEvents: spent }));
    expect([again.eventPile!.length, again.spentEvents]).toEqual([all.length - 1, []]);
  },
};

const GEM_TESTS: Record<string, () => void> = {
  'arbiter-of-fate'() {
    const asked = useGem('arbiter-of-fate', { hand: ['militia'], discard: ['apprentice'] });
    expect([options(asked), asked.pending!.optional]).toEqual([['apprentice', 'militia', 'mystic'], true]);
  },
  'arha-initiate': () => expect(useGem('arha-initiate').hand).toHaveLength(1),
  'arha-templar'() {
    const asked = useGem('arha-templar', { row: ['mephit', 'acidic-crawler', 'nothing-man'] });
    expect(options(asked)).toEqual(['cultist', 'fanatic', 'mephit', 'nothing-man']);
  },
  'ascetic-of-the-lidless-eye': () => expect(useGem('ascetic-of-the-lidless-eye').hand).toHaveLength(2),
  'askara-of-fate'() {
    const asked = useGem('askara-of-fate', { row: ['landtalker'] });
    expect([asked.hand.length, options(asked), asked.pending!.optional]).toEqual([2, ['landtalker'], true]);
  },
  'avatar-golem'() {
    const state = useGem('avatar-golem', { constructs: ['watchmakers-altar', 'synchronizer', 'shadow-star'] });
    expect(honor(state)).toBe(2);
  },
  'demon-slayer': () => expect(useGem('demon-slayer').power).toBe(3),
  'dimension-diver'() {
    const state = useGem('dimension-diver');
    expect([state.runes, state.allMechana]).toEqual([2, true]);
  },
  'druids-of-the-stone-circle'() {
    const asked = useGem('druids-of-the-stone-circle', { row: ['landtalker', 'wolf-shaman'] });
    expect(options(asked)).toEqual(['heavy-infantry', 'mystic', 'wolf-shaman']);
    expect(names(asked, choose(asked, 'wolf-shaman').deck).at(-1)).toBe('wolf-shaman');
  },
  'great-omen-raven'() {
    const state = choose(useGem('great-omen-raven'), 'mystic');
    expect([honor(state), state.hand.length]).toEqual([3, 1]);
  },
  landtalker: () => expect(useGem('landtalker').runes).toBe(3),
  'lifebound-initiate'() {
    const state = useGem('lifebound-initiate');
    expect([state.runes, honor(state)]).toEqual([1, 1]);
  },
  'master-dhartha': () => expect(useGem('master-dhartha').hand).toHaveLength(3),
  'mechana-initiate'() {
    const asked = useGem('mechana-initiate');
    expect([pick(asked, 0).runes, pick(asked, 1).power]).toEqual([1, 1]);
  },
  'reactor-monk'() {
    const state = useGem('reactor-monk');
    expect([state.runes, state.constructDiscount]).toEqual([2, 1]);
  },
  'runic-lycanthrope'() {
    const state = useGem('runic-lycanthrope', { hand: ['wolf-shaman'] });
    expect([state.runes, state.power, act(state, 'playCard', 'wolf-shaman').power]).toEqual([2, 0, 0]); // It only looks back.
    expect(useGem('runic-lycanthrope', { played: ['wolf-shaman'] }).power).toBe(2);
  },
  'seer-of-the-forked-path'() {
    const asked = useGem('seer-of-the-forked-path', { row: ['landtalker'] });
    expect([asked.hand.length, options(asked)]).toEqual([1, ['landtalker']]);
  },
  'shade-of-the-black-watch'() {
    const asked = useGem('shade-of-the-black-watch', { hand: ['militia'] });
    expect([asked.power, options(asked), asked.pending!.optional]).toEqual([2, ['militia'], true]);
  },
  'spike-vixen'() {
    const state = useGem('spike-vixen');
    expect([state.power, state.hand.length]).toEqual([1, 1]);
  },
  'void-initiate'() {
    const asked = useGem('void-initiate', { hand: ['militia'] });
    expect([asked.runes, options(asked)]).toEqual([1, ['militia']]);
  },
  'wolf-shaman'() {
    const state = useGem('wolf-shaman');
    expect([state.runes, state.hand.length]).toEqual([1, 1]);
  },
};

describe('Immortal Heroes cards', () => {
  it('have a test each', () => {
    const all = CARDS.filter((card) => card.set === 'immortal-heroes').map((card) => card.id);
    expect([...Object.keys(TESTS), ...Object.keys(GEM_TESTS).map((id) => `gem-${id}`)].sort()).toEqual(all.sort());
  });
  it.each(Object.entries(TESTS))('%s', (_id, test) => test());
  it.each(Object.entries(GEM_TESTS))('the Soul Gem %s', (_id, test) => test());
});

describe('Soul Gems', () => {
  it('are not Heroes the player played, and are set aside when used or left over', () => {
    const state = useGem('wolf-shaman', { hand: ['wolf-acolyte'] });
    expect([state.played, state.gems, names(state, state.spentGems)]).toEqual([[], [], ['gem-wolf-shaman']]);
    expect(act(state, 'playCard', 'wolf-acolyte').hand).toHaveLength(1); // No Unite: only the Shaman's card is there.
    const left = endTurn(arrange({ gems: ['gem-wolf-shaman'], row: OTHERS, centerDeck: ['mephit', 'mephit'] }));
    expect([left.gems, names(left, left.spentGems)]).toEqual([[], ['gem-wolf-shaman']]);
  });

  it('are shuffled into a new pile when the pile runs out', () => {
    const state = arrange({ hand: ['askara-of-souls'] });
    const empty = { ...state, gemPile: [], spentGems: state.gemPile };
    const after = act(empty, 'playCard', 'askara-of-souls');
    expect([after.gems.length, after.gemPile.length, after.spentGems]).toEqual([1, 39, []]);
    expect(new Set(allCards(after)).size).toBe(after.cards.length);
    const none = act({ ...empty, spentGems: [], gems: state.gemPile }, 'playCard', 'askara-of-souls');
    expect(none.gems).toHaveLength(40);
  });
});

it('starts with no Event when the Events have their own pile', () => {
  // Unless a New Event card is in the first row, or comes up while it is filled.
  for (let seed = 0; seed < 40; seed++) {
    const state = newGame(seed, 'samael', 50, WITH_IMMORTAL, true);
    expect(state.event === null).toBe(!names(state, state.void).includes('new-event'));
    expect(state.row).not.toContain(null);
  }
});
