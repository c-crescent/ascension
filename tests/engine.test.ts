import { describe, expect, it } from 'vitest';
import { applyAction, legalActions, newGame, whyIllegal } from '../src/engine/game.ts';
import { score } from '../src/engine/score.ts';
import { act, allCards, arrange, endTurn, names } from './helpers.ts';

const ROW = ['mephit', 'arha-initiate', 'wolf-shaman', 'spike-vixen', 'earth-tyrant', 'landtalker'];

describe('setup', () => {
  it('deals the rulebook starting position', () => {
    const state = newGame(7);
    expect(state.cards).toHaveLength(151);
    expect(new Set(allCards(state)).size).toBe(151);
    expect(state.hand).toHaveLength(5);
    expect(state.deck).toHaveLength(5);
    expect(state.row.filter((card) => card !== null)).toHaveLength(6);
    expect(state.centerDeck).toHaveLength(94);
    expect(state.honorPool).toBe(50);
    expect(names(state, [...state.hand, ...state.deck]).sort()).toEqual([
      ...Array(8).fill('apprentice'),
      ...Array(2).fill('militia'),
    ]);
  });

  it('shuffles differently for different seeds', () => {
    expect(newGame(1).centerDeck).not.toEqual(newGame(2).centerDeck);
  });
});

describe('center row', () => {
  it.each([0, 2, 5])('slides right and refills on the left after removing slot %i', (index) => {
    const start = arrange({ row: ROW, runes: 9, power: 9 });
    const top = start.centerDeck.at(-1)!;
    const card = start.row[index]!;
    const type = ROW[index] === 'mephit' ? 'defeat' : 'acquire';
    const next = applyAction(start, { type, card });
    expect(next.row).toEqual([top, ...start.row.filter((other) => other !== card)]);
  });

  it('puts acquired cards in the discard pile and charges Runes', () => {
    const next = act(arrange({ row: ROW, runes: 7 }), 'acquire', 'landtalker');
    expect(names(next, next.discard)).toEqual(['landtalker']);
    expect(next.runes).toBe(1);
  });

  it('banishes a defeated Monster, then refills, then gives the reward', () => {
    // The Void refill can only find the Monster if it was banished first.
    const start = arrange({ row: ROW, centerDeck: [], power: 6, deck: ['mystic', 'militia'] });
    const next = act(start, 'defeat', 'earth-tyrant');
    expect(names(next, next.row)[0]).toBe('earth-tyrant');
    expect(next.void).toEqual([]);
    expect(next.log.map((entry) => entry.type)).toEqual(['defeat', 'reshuffle', 'honor', 'draw']);
    expect(next.honorTokens.player).toBe(5);
    expect(next.hand).toHaveLength(2);
  });

  it('leaves slots empty on the left when nothing can fill them, and fills them later', () => {
    let state = arrange({ row: ROW, centerDeck: [], runes: 7, power: 3 });
    state = act(state, 'acquire', 'landtalker');
    state = act(state, 'acquire', 'arha-initiate');
    expect(names(state, state.row)).toEqual([null, null, 'mephit', 'wolf-shaman', 'spike-vixen', 'earth-tyrant']);
    state = act(state, 'defeat', 'mephit');
    expect(names(state, state.row)).toEqual([null, null, 'mephit', 'wolf-shaman', 'spike-vixen', 'earth-tyrant']);
  });
});

describe('always-available cards', () => {
  it('lets 8 Power defeat the Cultist 4 times', () => {
    let state = arrange({ power: 8 });
    for (let i = 0; i < 4; i++) state = act(state, 'defeat', 'cultist');
    expect(state.honorTokens.player).toBe(4);
    expect(state.power).toBe(0);
    expect(state.piles.cultist).toHaveLength(1);
    expect(() => act(state, 'defeat', 'cultist')).toThrow(/not enough Power/);
  });

  it('runs out of Mystics', () => {
    let state = arrange({ runes: 63 });
    for (let i = 0; i < 20; i++) state = act(state, 'acquire', 'mystic');
    expect(state.discard).toHaveLength(20);
    expect(state.runes).toBe(3);
    const mystics = legalActions(state).filter(
      (action) => action.type === 'acquire' && state.cards[action.card] === 'mystic',
    );
    expect(mystics).toEqual([]);
  });
});

describe('resources', () => {
  it('lets two Mystics pay for a 3-cost and then a 1-cost Hero', () => {
    let state = arrange({ hand: ['mystic', 'mystic'], row: ROW });
    state = act(act(state, 'playCard', 'mystic'), 'playCard', 'mystic');
    state = act(state, 'acquire', 'wolf-shaman');
    state = act(state, 'acquire', 'arha-initiate');
    expect(state.runes).toBe(0);
    expect(state.discard).toHaveLength(2);
  });

  it('loses unspent Runes and Power at end of turn', () => {
    const state = endTurn(arrange({ runes: 4, power: 3 }));
    expect([state.runes, state.power]).toEqual([0, 0]);
  });
});

describe('decks and turns', () => {
  it('keeps Heroes played this turn out of a mid-turn reshuffle', () => {
    const start = arrange({ hand: ['ascetic-of-the-lidless-eye'], discard: ['militia', 'mystic', 'mystic'] });
    const next = act(start, 'playCard', 'ascetic-of-the-lidless-eye');
    expect(next.hand).toHaveLength(2);
    expect(names(next, next.played)).toEqual(['ascetic-of-the-lidless-eye']);
    expect([...next.deck, ...next.discard]).toHaveLength(1);
  });

  it('draws what it can when deck and discard run out', () => {
    const next = act(arrange({ hand: ['master-dhartha'], deck: ['militia'] }), 'playCard', 'master-dhartha');
    expect(names(next, next.hand)).toEqual(['militia']);
  });

  it('discards hand and played Heroes, keeps Constructs, and draws 5', () => {
    const start = arrange({
      row: ROW,
      hand: ['demon-slayer', 'militia'],
      constructs: ['shadow-star'],
      deck: Array(5).fill('apprentice'),
    });
    const next = endTurn(act(start, 'playCard', 'demon-slayer'));
    expect(names(next, next.discard)).toEqual(['demon-slayer', 'militia']);
    expect(names(next, next.constructs)).toEqual(['shadow-star']);
    expect(names(next, next.hand)).toEqual(Array(5).fill('apprentice'));
    expect(next.turn).toBe(start.turn + 1);
  });

  it('uses a Construct once per turn, including the turn it is played', () => {
    let state = act(arrange({ hand: ['muramasa'], row: ROW }), 'playCard', 'muramasa');
    expect(state.power).toBe(0);
    state = act(state, 'useConstruct', 'muramasa');
    expect(state.power).toBe(3);
    expect(() => act(state, 'useConstruct', 'muramasa')).toThrow(/already used/);
    state = act(endTurn(state), 'useConstruct', 'muramasa');
    expect(state.power).toBe(3);
  });
});

describe('Samael', () => {
  it('takes the two rightmost cards, keeps Heroes, and gets only Honor from Monsters', () => {
    const start = arrange({ row: ROW, deck: Array(9).fill('mystic') });
    const newest = start.centerDeck.slice(-2).reverse();
    const next = endTurn(start);
    expect(names(next, next.opponentCards)).toEqual(['landtalker']);
    expect(names(next, next.void)).toEqual(['earth-tyrant']);
    expect(next.honorTokens).toEqual({ player: 0, opponent: 5 });
    expect(next.honorPool).toBe(45);
    expect(next.hand).toHaveLength(5); // Earth Tyrant's two cards are ignored.
    expect(next.row).toEqual([newest[1], newest[0], ...start.row.slice(0, 4)]);
    expect(score(next, 'opponent')).toBe(9);
  });

  it('copes with an empty row', () => {
    const next = endTurn(arrange({ row: [], centerDeck: [] }));
    expect(next.row).toEqual(Array(6).fill(null));
    expect(next.turn).toBe(2);
  });
});

describe('game end', () => {
  it('ends before Samael acts when the player empties the pool, after a full turn', () => {
    let state = arrange({ row: ROW, power: 6, honorPool: 1 });
    state = act(state, 'defeat', 'cultist');
    expect(state.honorPool).toBe(0);
    expect(state.result).toBeNull();
    state = act(state, 'defeat', 'cultist'); // Honor beyond the pool still counts.
    expect(state.honorTokens.player).toBe(2);
    expect(state.honorPool).toBe(0);
    const over = endTurn(state);
    expect(over.row).toEqual(state.row);
    expect(over.result).toEqual({ player: 2, opponent: 0, winner: 'player' });
    expect(legalActions(over)).toEqual([]);
    expect(whyIllegal(over, { type: 'endTurn' })).toBe('the game is over');
  });

  it("ends after Samael's whole turn when he empties the pool", () => {
    const row = ['mephit', 'arha-initiate', 'wolf-shaman', 'spike-vixen', 'landtalker', 'earth-tyrant'];
    const over = endTurn(arrange({ row, honorPool: 3 }));
    expect(over.result).toEqual({ player: 0, opponent: 9, winner: 'opponent' });
    expect(over.turn).toBe(1);
  });

  it('counts cards in every zone the player owns', () => {
    const state = arrange({
      deck: ['mystic'], // 1
      hand: ['landtalker'], // 4
      played: ['demon-slayer'], // 2
      constructs: ['muramasa'], // 4
      discard: ['arha-initiate', 'apprentice'], // 1 + 0
      row: [],
      honorTokens: { player: 10, opponent: 0 },
    });
    expect(score(state, 'player')).toBe(22);
  });

  it('treats a tie as a loss', () => {
    const over = endTurn(arrange({ honorPool: 0, honorTokens: { player: 20, opponent: 20 } }));
    expect(over.result).toEqual({ player: 20, opponent: 20, winner: 'opponent' });
  });
});

describe('illegal moves', () => {
  it('rejects them with a reason', () => {
    const state = arrange({ hand: ['militia'], row: ROW, runes: 1, constructs: ['tablet-of-times-dawn'] });
    const inRow = (id: string) => state.row.find((card) => state.cards[card!] === id)!;
    const deckCard = state.centerDeck[0]!;
    expect(whyIllegal(state, { type: 'acquire', card: inRow('landtalker') })).toBe('not enough Runes');
    expect(whyIllegal(state, { type: 'acquire', card: inRow('mephit') })).toBe('cannot be acquired');
    expect(whyIllegal(state, { type: 'defeat', card: inRow('landtalker') })).toBe('cannot be defeated');
    expect(whyIllegal(state, { type: 'acquire', card: deckCard })).toBe('not available');
    expect(whyIllegal(state, { type: 'playCard', card: inRow('landtalker') })).toBe('not in your hand');
    expect(whyIllegal(state, { type: 'useConstruct', card: state.hand[0]!, ability: 0 })).toMatch(/not a Construct/);
    expect(() => applyAction(state, { type: 'playCard', card: deckCard })).toThrow(/Illegal action/);
  });
});
