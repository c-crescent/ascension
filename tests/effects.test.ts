import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/cards/effects.ts';
import { CARDS as ALL_CARDS } from '../src/data/cards.generated.ts';
import { applyAction, legalActions, whyIllegal } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import { act, arrange, choose, endTurn, names, options } from './helpers.ts';

// The other sets have their own files.
const CARDS = ALL_CARDS.filter((card) => card.set === 'fourth-edition');

/** Their other reward text targets opponents, which does nothing in solo. */
const HONOR_ONLY_IN_SOLO = ['corrosive-widow', 'sea-tyrant', 'xeron-duke-of-lies'];
const WORDS: Record<string, number> = { a: 1, two: 2, three: 3 };

/** Reads a simple effect from the printed text, or null if any wording is left over. */
function effectFromText(text: string) {
  const effect = { runes: 0, power: 0, honor: 0, draw: 0 };
  const rest = text
    .replace(/(\d+) (Rune|Power|Honor)s?/g, (_match, amount: string, what: string) => {
      effect[({ Rune: 'runes', Power: 'power', Honor: 'honor' } as const)[what as 'Rune']] += Number(amount);
      return '';
    })
    .replace(/Draw (a|two|three) cards?/g, (_match, amount: string) => {
      effect.draw += WORDS[amount]!;
      return '';
    })
    .replace(/Once per turn, |Reward:|gain|and|[+.\s]/gi, '');
  return rest === '' ? effect : null;
}

const summary = (state: GameState) => ({
  runes: state.runes,
  power: state.power,
  honor: state.honorTokens.player,
  draw: state.hand.length,
});
const isSimple = (card: (typeof CARDS)[number]) =>
  HONOR_ONLY_IN_SOLO.includes(card.id) || effectFromText(card.text) !== null;
const SIMPLE = CARDS.filter(isSimple);

const FILLER = Array<string>(4).fill('mystic');
/** Plays a Hero or Construct from hand with nothing else going on. */
const play = (id: string, layout: Parameters<typeof arrange>[0] = {}) =>
  act(arrange({ row: [], deck: FILLER, ...layout, hand: [id, ...(layout.hand ?? [])] }), 'playCard', id);

describe('simple cards match their printed text', () => {
  it.each(SIMPLE.map((card) => [card.name, card] as const))('%s', (_name, card) => {
    const { id } = card;
    let after: GameState;
    if (card.type === 'monster') {
      const { power } = card.cost as { power: number };
      after = act(arrange({ row: id === 'cultist' ? [] : [id], power, deck: FILLER }), 'defeat', id);
    } else {
      after = play(id);
    }
    const expected = HONOR_ONLY_IN_SOLO.includes(id)
      ? { runes: 0, power: 0, honor: card.rewardHonor, draw: 0 }
      : effectFromText(card.text);
    expect(summary(after)).toEqual(expected);
    expect(after.pending).toBeNull();
  });
});

const ROW = ['mephit', 'arha-initiate', 'wolf-shaman', 'spike-vixen', 'earth-tyrant', 'landtalker'];

/** One main test for every card that is not simple. More cases follow below. */
const SPECIAL: Record<string, () => void> = {
  'arbiter-of-the-precipice'() {
    const asked = play('arbiter-of-the-precipice', { hand: ['apprentice'] });
    // It has been played, so it is not in hand and cannot be banished.
    expect(options(asked)).toEqual(['apprentice', 'mystic', 'mystic']);
    expect(whyIllegal(asked, { type: 'choose', card: null })).toBe('you must choose a card');
    const after = choose(asked, 'apprentice');
    expect(names(after, after.hand)).toEqual(['mystic', 'mystic']);
    expect(names(after, after.box)).toContain('apprentice');
  },
  'arha-templar'() {
    const row = ['mistake-of-creation', 'sea-tyrant', 'arha-initiate', 'arha-initiate', 'mephit', 'landtalker'];
    const asked = play('arha-templar', { row });
    expect(options(asked)).toEqual(['cultist', 'mephit', 'mistake-of-creation']);
    expect(asked.pending!.optional).toBe(false);
    const after = choose(asked, 'mistake-of-creation');
    expect(after.honorTokens.player).toBe(4);
    expect(after.pending).not.toBeNull(); // Its reward applies in full.
    expect(choose(asked, 'cultist').honorTokens.player).toBe(1);
  },
  'avatar-golem'() {
    const constructs = ['shadow-star', 'muramasa', 'snapdragon', 'hedron-cannon'];
    expect(summary(play('avatar-golem', { constructs }))).toMatchObject({ power: 2 + 1 + 3 + 1, honor: 3 });
    expect(summary(play('avatar-golem'))).toMatchObject({ power: 2, honor: 0 });
  },
  'avatar-of-the-fallen'() {
    const row = ['avatar-of-the-fallen', 'mephit', 'landtalker', 'muramasa', 'demon-slayer', 'demon-slayer'];
    const asked = act(arrange({ row, power: 7 }), 'defeat', 'avatar-of-the-fallen');
    expect(asked.honorTokens.player).toBe(4);
    expect(asked.pending!.options).toHaveLength(6); // The whole refilled row, but no piles.
    expect(names(asked, choose(asked, 'muramasa').discard)).toEqual(['muramasa']);
    expect(choose(asked, null).pending).toBeNull();
    // Defeating Mephit this way gives its reward, which asks another question.
    const chained = choose(asked, 'mephit');
    expect(chained.honorTokens.player).toBe(6);
    expect(chained.pending!.step.do).toBe('banish');
  },
  'burrower-mark-ii'() {
    let state = play('burrower-mark-ii', { hand: ['hedron-cannon', 'shadow-star'] });
    expect(state.hand).toHaveLength(3); // Counts itself: 2 left and 1 drawn.
    state = act(state, 'playCard', 'hedron-cannon');
    expect(state.hand).toHaveLength(2); // Only once per turn.

    const other = arrange({ constructs: ['burrower-mark-ii'], hand: ['shadow-star'], deck: FILLER, row: [] });
    expect(act(other, 'playCard', 'shadow-star').hand).toHaveLength(0); // Not Mechana.
  },
  'cetra-weaver-of-stars'() {
    const asked = play('cetra-weaver-of-stars', { row: ROW });
    expect(options(asked)).toEqual(
      ['arha-initiate', 'heavy-infantry', 'landtalker', 'mystic', 'spike-vixen', 'wolf-shaman'],
    );
    const after = choose(asked, 'landtalker');
    expect(names(after, after.deck).at(-1)).toBe('landtalker');
    expect(after.discard).toEqual([]);
    expect(after.row).not.toContain(null);
  },
  'druids-of-the-stone-circle'() {
    const asked = play('druids-of-the-stone-circle', { row: ROW });
    expect(options(asked)).toEqual(['arha-initiate', 'heavy-infantry', 'mystic', 'spike-vixen', 'wolf-shaman']);
    const after = choose(asked, 'mystic');
    expect(after.deck).toHaveLength(FILLER.length + 1);
    expect(after.piles.mystic).toHaveLength(asked.piles.mystic!.length - 1);
  },
  'hedron-cannon'() {
    const start = { constructs: ['watchmakers-altar'], hand: ['rocket-courier-x-99', 'muramasa'] };
    let state = play('hedron-cannon', start);
    expect(state.power).toBe(2);
    state = act(state, 'playCard', 'rocket-courier-x-99');
    expect(state.power).toBe(3); // Adds only the new one.
    expect(act(state, 'playCard', 'muramasa').power).toBe(6); // Not Mechana: only its own 3.
  },
  'hedron-link-device'() {
    // Counts: Cannon sees all three.
    const linkedCannon = play('hedron-cannon', { constructs: ['hedron-link-device', 'shadow-star'] });
    expect(linkedCannon.power).toBe(3 + 1);
    // Triggers: Burrower draws for a Void Construct.
    const burrower = { constructs: ['hedron-link-device', 'burrower-mark-ii'], hand: ['shadow-star'] };
    expect(act(arrange({ ...burrower, deck: FILLER }), 'playCard', 'shadow-star').hand).toHaveLength(1);
    // Costs: limited Runes buy a Lifebound Construct, but still not a Hero.
    const buying = { row: ['yggdrasil-staff', 'demon-slayer'], mechanaRunes: 4 };
    expect(() => act(arrange(buying), 'acquire', 'yggdrasil-staff')).toThrow(/not enough Runes/);
    const linked = arrange({ ...buying, constructs: ['hedron-link-device'] });
    expect(act(linked, 'acquire', 'yggdrasil-staff').mechanaRunes).toBe(0);
    expect(() => act(linked, 'acquire', 'demon-slayer')).toThrow(/not enough Runes/);
  },
  'kor-the-ferromancer'() {
    expect(summary(play('kor-the-ferromancer', { constructs: ['burrower-mark-ii'] }))).toMatchObject({ power: 2, draw: 0 });
    const two = ['burrower-mark-ii', 'rocket-courier-x-99'];
    expect(summary(play('kor-the-ferromancer', { constructs: two }))).toMatchObject({ power: 2, draw: 1 });
  },
  mephit() {
    const asked = act(arrange({ row: ROW, power: 3 }), 'defeat', 'mephit');
    expect(asked.honorTokens.player).toBe(2);
    const after = choose(asked, 'earth-tyrant');
    expect(names(after, after.void)).toEqual(['mephit', 'earth-tyrant']);
    expect(after.honorTokens.player).toBe(2); // Banishing is not defeating.
    expect(after.hand).toEqual([]);
    expect(after.row).not.toContain(null);
  },
  'mistake-of-creation'() {
    const row = ['mistake-of-creation', ...ROW.slice(1)];
    const start = arrange({ row, power: 4, discard: ['militia'] });
    const first = act(start, 'defeat', 'mistake-of-creation');
    const second = choose(first, 'landtalker');
    expect(options(second)).toEqual(['militia']);
    expect(choose(second, 'militia').discard).toEqual([]);
    // Each half can be skipped on its own.
    expect(options(choose(first, null))).toEqual(['militia']);
    expect(choose(second, null).discard).toHaveLength(1);
  },
  'oziah-the-peerless'() {
    const row = ['earth-tyrant', 'avatar-of-the-fallen', 'arha-initiate', 'mephit'];
    const asked = play('oziah-the-peerless', { row });
    expect(options(asked)).toEqual(['cultist', 'earth-tyrant', 'mephit']);
    expect(summary(choose(asked, 'earth-tyrant'))).toMatchObject({ power: 0, honor: 5, draw: 2 });
  },
  'reactor-monk'() {
    let state = play('reactor-monk', { row: ['shadow-star', 'shadow-star', 'arha-initiate'], runes: 2 });
    expect(state.runes).toBe(4);
    state = act(state, 'acquire', 'arha-initiate'); // Heroes keep their price and the discount.
    expect(state.runes).toBe(3);
    state = act(state, 'acquire', 'shadow-star');
    expect(state.runes).toBe(1); // 3 - 1
    expect(state.constructDiscount).toBe(0);
  },
  'rocket-courier-x-99'() {
    const start = arrange({
      constructs: ['rocket-courier-x-99'],
      row: ['hedron-cannon', 'watchmakers-altar', 'shadow-star'],
      runes: 16,
    });
    const asked = act(start, 'acquire', 'hedron-cannon');
    const taken = choose(asked, 'hedron-cannon');
    expect(names(taken, taken.hand)).toEqual(['hedron-cannon']);
    expect(act(taken, 'acquire', 'watchmakers-altar').pending).toBeNull(); // Once per turn.
    const declined = choose(asked, null);
    expect(names(declined, declined.discard)).toEqual(['hedron-cannon']);
    expect(act(declined, 'acquire', 'watchmakers-altar').pending).not.toBeNull(); // Not used yet.
    expect(act(start, 'acquire', 'shadow-star').pending).toBeNull(); // Not Mechana.
  },
  'runic-lycanthrope'() {
    const alone = play('runic-lycanthrope', { hand: ['wolf-shaman', 'lifebound-initiate'] });
    expect(summary(alone)).toMatchObject({ runes: 2, power: 0 }); // Does not count itself.
    const later = act(alone, 'playCard', 'wolf-shaman');
    expect(later.power).toBe(2);
    expect(act(later, 'playCard', 'lifebound-initiate').power).toBe(2); // Only once.
    expect(play('runic-lycanthrope', { played: ['wolf-shaman'] }).power).toBe(2);
  },
  'seer-of-the-forked-path'() {
    const asked = play('seer-of-the-forked-path', { row: ROW });
    expect(asked.hand).toHaveLength(1);
    expect(options(asked)).toEqual([...ROW].sort());
    expect(names(asked, choose(asked, 'landtalker').void)).toEqual(['landtalker']);
    expect(choose(asked, null).row).toEqual(asked.row);
  },
  'shade-of-the-black-watch'() {
    const asked = play('shade-of-the-black-watch', { hand: ['militia'], discard: ['heavy-infantry'] });
    expect(asked.power).toBe(2);
    expect(options(asked)).toEqual(['heavy-infantry', 'militia']);
    const after = choose(asked, 'heavy-infantry');
    expect(after.piles['heavy-infantry']).toHaveLength(20); // Back to its pile, not the Void.
    expect(after.void).toEqual([]);
    expect(choose(asked, null).discard).toHaveLength(1);
  },
  snapdragon() {
    const state = play('snapdragon', { hand: ['wolf-shaman', 'landtalker'] });
    expect([state.runes, state.honorTokens.player]).toEqual([1, 0]);
    const united = act(state, 'playCard', 'wolf-shaman');
    expect([united.runes, united.honorTokens.player]).toEqual([2, 1]);
    expect(act(united, 'playCard', 'landtalker').honorTokens.player).toBe(1); // Once per turn.
    // A Lifebound Hero played earlier counts too.
    expect(play('snapdragon', { played: ['wolf-shaman'] }).honorTokens.player).toBe(1);
  },
  'tablet-of-times-dawn'() {
    const start = arrange({ constructs: ['tablet-of-times-dawn'], row: ROW, deck: Array(10).fill('mystic') });
    const used = act(start, 'useConstruct', 'tablet-of-times-dawn');
    expect(used.constructs).toEqual([]);
    expect(names(used, used.void)).toEqual(['tablet-of-times-dawn']);
    const extra = endTurn(used);
    expect(extra.row).toEqual(start.row); // Samael did not act.
    expect(extra.hand).toHaveLength(5);
    expect(extra.turn).toBe(start.turn + 1);
    expect(endTurn(extra).row).not.toEqual(start.row); // Now he does.
  },
  'temple-librarian'() {
    const asked = play('temple-librarian', { hand: ['militia'] });
    expect(asked.pending!.optional).toBe(false);
    const after = choose(asked, 'militia');
    expect(names(after, after.discard)).toEqual(['militia']);
    expect(after.hand).toHaveLength(2);
    expect(play('temple-librarian').hand).toEqual([]); // Nothing to discard, so no cards.
  },
  'the-all-seeing-eye'() {
    const state = play('the-all-seeing-eye');
    expect(summary(state)).toEqual({ runes: 0, power: 0, honor: 0, draw: 1 });
  },
  'the-grand-design'() {
    const state = play('the-grand-design');
    expect([state.runes, state.mechanaRunes]).toEqual([0, 2]);
    expect(endTurn(state).mechanaRunes).toBe(2); // Lost, then gained again: they do not add up.
  },
  'two-fold-askara'() {
    const asked = play('two-fold-askara', { played: ['demon-slayer', 'master-dhartha'] });
    expect(options(asked)).toEqual(['demon-slayer', 'master-dhartha']);
    expect(choose(asked, 'demon-slayer').power).toBe(3);
    expect(choose(asked, 'master-dhartha').hand).toHaveLength(3);
    const alone = play('two-fold-askara');
    expect(alone.pending).toBeNull();
    expect(summary(alone)).toEqual({ runes: 0, power: 0, honor: 0, draw: 0 });
  },
  'void-initiate'() {
    const asked = play('void-initiate', { hand: ['apprentice'], discard: ['demon-slayer'] });
    expect(asked.runes).toBe(1);
    expect(options(asked)).toEqual(['apprentice', 'demon-slayer']); // Not itself.
    expect(names(asked, choose(asked, 'demon-slayer').void)).toEqual(['demon-slayer']);
    expect(names(asked, choose(asked, 'apprentice').box)).toContain('apprentice');
  },
  voidthirster() {
    let state = arrange({ constructs: ['voidthirster'], row: ['tormented-soul', 'tormented-soul'], power: 8 });
    state = act(state, 'defeat', 'cultist');
    expect(state.power).toBe(8 - 2 + 1);
    expect(state.honorTokens.player).toBe(1); // The Cultist is not in the center row.
    state = act(state, 'defeat', 'tormented-soul');
    expect(state.honorTokens.player).toBe(1 + 2 + 1);
    state = act(state, 'defeat', 'tormented-soul');
    expect(state.honorTokens.player).toBe(4 + 2); // First one only.
  },
  'watchmakers-altar'() {
    let state = play('watchmakers-altar', { row: ['burrower-mark-ii'], runes: 3 });
    state = act(state, 'acquire', 'burrower-mark-ii');
    expect([state.runes, state.mechanaRunes]).toEqual([1, 0]); // Limited Rune spent first.
  },
  'yggdrasil-staff'() {
    const state = play('yggdrasil-staff', { runes: 5 });
    expect(state.power).toBe(1);
    const spent = act(state, 'useConstruct', 'yggdrasil-staff');
    expect([spent.runes, spent.honorTokens.player, spent.power]).toEqual([1, 3, 1]);
    expect(() => act({ ...spent, runes: 4 }, 'useConstruct', 'yggdrasil-staff')).toThrow(/already used/);
    const limited = arrange({ constructs: ['yggdrasil-staff'], runes: 3, mechanaRunes: 5 });
    expect(() => act(limited, 'useConstruct', 'yggdrasil-staff')).toThrow(/not enough Runes/);
  },
};

describe('special cards', () => {
  it('has a test for all 53 cards, and an effect for every card in the game', () => {
    const all = CARDS.map((card) => card.id).sort();
    expect(Object.keys(EFFECTS).sort()).toEqual([...new Set(ALL_CARDS.map((card) => card.id))].sort());
    expect([...SIMPLE.map((card) => card.id), ...Object.keys(SPECIAL)].sort()).toEqual(all);
  });
  it.each(Object.entries(SPECIAL))('%s', (_id, test) => test());
});

describe('free Construct effects', () => {
  const deck = Array<string>(12).fill('mystic');

  it('happen at the start of every turn', () => {
    let state = arrange({ constructs: ['muramasa', 'the-all-seeing-eye'], row: ROW, deck });
    for (let turn = 0; turn < 2; turn++) {
      state = endTurn(state);
      expect([state.power, state.hand.length]).toEqual([3, 6]);
    }
  });

  it('happen on an extra turn', () => {
    const start = arrange({ constructs: ['muramasa', 'tablet-of-times-dawn'], row: ROW, deck });
    expect(endTurn(act(start, 'useConstruct', 'tablet-of-times-dawn')).power).toBe(3);
  });

  it('wait until the card being played is finished', () => {
    const asked = play('void-initiate', { constructs: ['muramasa'], hand: ['militia'] });
    expect([asked.pending !== null, asked.power]).toEqual([true, 0]);
    expect(choose(asked, null).power).toBe(3);
  });

  it('are lost if the Nemesis takes the Constructs first', () => {
    // The two rightmost go, the row refills, and the newest card is a Construct.
    const start = arrange({
      mode: 'nemesis', constructs: ['shadow-star'], row: ROW, deck, centerDeck: ['the-all-seeing-eye', 'muramasa'],
    });
    const after = endTurn(start);
    expect([after.constructs, after.power]).toEqual([[], 0]);
  });

  it('stop when the game is over', () => {
    const over = endTurn(arrange({ constructs: ['muramasa'], honorPool: 0, row: ROW, deck }));
    expect([over.result !== null, over.power]).toEqual([true, 0]);
  });

  it('leave only effects with a cost for the player to use', () => {
    const manual = Object.entries(EFFECTS).filter(([, effect]) => effect.abilities);
    expect(manual.map(([id]) => id).sort()).toEqual([
      'autobuilder-5-0', 'beast-staff', 'black-hole', 'cog-maw', 'dream-machine', 'dreamers-glass', 'plasma-cannon', 'project-alpha', 'reclamax',
      'serpentcall', 'spark-sprayer', 'tablet-of-times-dawn', 'the-world-tree', 'treasures-of-the-study', 'yggdrasil-staff',
    ]);
  });
});

describe('rulings and combinations', () => {
  it('allows only the choice while one is open', () => {
    const asked = play('void-initiate', { hand: ['apprentice'] });
    expect(new Set(legalActions(asked).map((action) => action.type))).toEqual(new Set(['choose']));
    expect(whyIllegal(asked, { type: 'endTurn' })).toBe('a choice comes first');
    expect(whyIllegal(asked, { type: 'choose', card: asked.deck[0]! })).toBe('not one of the options');
    expect(whyIllegal(arrange({}), { type: 'choose', card: null })).toBe('there is nothing to choose');
  });

  it('never offers Avatar of the Fallen for banishing', () => {
    const row = ['avatar-of-the-fallen', 'landtalker'];
    expect(options(play('seer-of-the-forked-path', { row }))).toEqual(['landtalker']);
  });

  it('gives a copied Lycanthrope its bonus, because the original was played', () => {
    const asked = play('two-fold-askara', { played: ['runic-lycanthrope'] });
    expect(summary(choose(asked, 'runic-lycanthrope'))).toMatchObject({ runes: 2, power: 2 });
  });

  it('gives both Lycanthropes their bonus', () => {
    const state = play('runic-lycanthrope', { hand: ['runic-lycanthrope'] });
    expect(act(state, 'playCard', 'runic-lycanthrope').power).toBe(4);
  });

  it('forgets a waiting Lycanthrope bonus at end of turn', () => {
    const waiting = play('runic-lycanthrope', { row: ROW, deck: Array(5).fill('lifebound-initiate').slice(0, 3) });
    expect(act(endTurn(waiting), 'playCard', 'lifebound-initiate').power).toBe(0);
  });

  it('lets a copied free defeat ask its own question', () => {
    const asked = play('two-fold-askara', { played: ['arha-templar'], row: ROW });
    expect(options(choose(asked, 'arha-templar'))).toEqual(['cultist', 'mephit']);
  });

  it('counts printed factions for Avatar Golem with Hedron Link Device', () => {
    const constructs = ['hedron-link-device', 'shadow-star', 'snapdragon', 'the-all-seeing-eye'];
    expect(play('avatar-golem', { constructs }).honorTokens.player).toBe(4);
  });

  it('stacks Reactor Monk discounts on one Construct and uses them up on a free one', () => {
    let state = play('reactor-monk', { played: ['reactor-monk'], row: ['shadow-star', 'muramasa', 'avatar-of-the-fallen'], power: 7 });
    state = { ...state, constructDiscount: 2 };
    expect(act(state, 'acquire', 'shadow-star').runes).toBe(1); // 2 - (3 - 2)
    const free = choose(act(state, 'defeat', 'avatar-of-the-fallen'), 'muramasa');
    expect(free.constructDiscount).toBe(0);
  });

  it('adds up discounts from a copied Reactor Monk', () => {
    const state = choose(play('two-fold-askara', { hand: [], played: ['reactor-monk'] }), 'reactor-monk');
    expect([state.runes, state.constructDiscount]).toEqual([2, 1]);
    const both = act(arrange({ hand: ['reactor-monk', 'reactor-monk'], row: [] }), 'playCard', 'reactor-monk');
    expect(act(both, 'playCard', 'reactor-monk').constructDiscount).toBe(2);
  });

  it('offers Rocket Courier for a Construct taken with Avatar of the Fallen', () => {
    const start = arrange({
      constructs: ['rocket-courier-x-99'],
      row: ['avatar-of-the-fallen', 'hedron-cannon'],
      power: 7,
    });
    const taken = choose(act(start, 'defeat', 'avatar-of-the-fallen'), 'hedron-cannon');
    expect(names(taken, choose(taken, 'hedron-cannon').hand)).toEqual(['hedron-cannon']);
  });

  it('gives no Voidthirster Honor if a center row Monster fell before it was played', () => {
    let state = arrange({ hand: ['voidthirster'], row: ['tormented-soul', 'tormented-soul'], power: 6 });
    state = act(act(state, 'defeat', 'tormented-soul'), 'playCard', 'voidthirster');
    expect(act(state, 'defeat', 'tormented-soul').honorTokens.player).toBe(4);
  });

  it('gives Voidthirster Honor again next turn, and for free defeats', () => {
    let state = arrange({ constructs: ['voidthirster'], row: ROW, deck: ['arha-templar'], discard: FILLER });
    state = endTurn(state);
    state = choose(act(state, 'playCard', 'arha-templar'), 'mephit');
    expect(state.honorTokens.player).toBe(2 + 1);
  });

  it('ends the game before an extra turn if the pool is empty', () => {
    const start = arrange({ constructs: ['tablet-of-times-dawn'], honorPool: 0, row: ROW });
    const over = endTurn(act(start, 'useConstruct', 'tablet-of-times-dawn'));
    expect(over.result).not.toBeNull();
    expect(over.row).toEqual(start.row);
  });

  it('fills empty row slots when a banished card gives the Void something', () => {
    const start = arrange({ row: ['landtalker'], centerDeck: [], hand: ['void-initiate'], discard: ['demon-slayer'] });
    const after = choose(act(start, 'playCard', 'void-initiate'), 'demon-slayer');
    expect(names(after, after.row)).toEqual([null, null, null, null, 'demon-slayer', 'landtalker']);
  });

  it('can be saved and loaded while a choice is open', () => {
    const asked = play('void-initiate', { hand: ['apprentice'] });
    const loaded = JSON.parse(JSON.stringify(asked)) as GameState;
    const action = { type: 'choose', card: asked.pending!.options[0]! } as const;
    expect(applyAction(loaded, action)).toEqual(applyAction(asked, action));
  });
});
