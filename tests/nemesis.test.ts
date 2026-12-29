import { describe, expect, it } from 'vitest';
import { whyIllegal } from '../src/engine/game.ts';
import { score } from '../src/engine/score.ts';
import { describeLog } from '../src/engine/log.ts';
import type { GameState } from '../src/engine/state.ts';
import { describePrompt, opponentSummary } from '../src/ui/text.ts';
import { act, arrange, choose, endTurn, names, options } from './helpers.ts';

/** The first four stay in the row; the last two are what the Nemesis discards. */
const ROW = ['arha-initiate', 'wolf-shaman', 'shadow-star', 'mephit', 'earth-tyrant', 'landtalker'];
const FILLER = ['demon-slayer', 'demon-slayer', 'flytrap-witch', 'flytrap-witch'];
const HAND = Array<string>(5).fill('apprentice');

/** Ends a turn so that the given card is the trigger, with Spike Vixen beside it. */
function nemesisTurn(trigger: string, layout: Parameters<typeof arrange>[0] = {}): GameState {
  return endTurn(
    arrange({ mode: 'nemesis', row: ROW, centerDeck: [...FILLER, trigger, 'spike-vixen'], deck: HAND, ...layout }),
  );
}

describe('Nemesis turn', () => {
  it('discards the two rightmost cards to its own pile, where they score nothing', () => {
    const next = nemesisTurn('demon-slayer', { centerDeck: [...FILLER.slice(1), 'demon-slayer', 'spike-vixen'] });
    expect(names(next, next.opponentDiscard)).toEqual(['earth-tyrant', 'landtalker']);
    expect(next.void).toEqual([]);
    expect(names(next, next.row)).toEqual(['demon-slayer', 'spike-vixen', ...ROW.slice(0, 4)]);
    expect(next.turn).toBe(2);
  });

  it('Monster: defeats the highest-cost Monster, which can be the trigger, for Honor only', () => {
    const other = nemesisTurn('tormented-soul', { row: ['sea-tyrant', ...ROW.slice(1)] });
    expect(names(other, other.void)).toEqual(['sea-tyrant']);
    expect(other.honorTokens).toEqual({ player: 0, opponent: 5 });
    const itself = nemesisTurn('wind-tyrant');
    expect(names(itself, itself.void)).toEqual(['wind-tyrant']);
    expect(itself.honorTokens.opponent).toBe(3);
    expect(itself.runes).toBe(0);
    expect(itself.row).not.toContain(null);
  });

  it('Void: gains 5 from the pool and makes the player discard 2 cards from the new hand', () => {
    const next = nemesisTurn('emri-one-with-the-void');
    expect(next.honorTokens.opponent).toBe(5);
    expect(next.honorPool).toBe(45);
    expect(next.hand).toHaveLength(3);
    expect(names(next, next.discard)).toEqual(['apprentice', 'apprentice']);
    expect(next.opponentCards.filter((card) => next.cards[card] === 'emri-one-with-the-void')).toEqual([]);
  });

  it('Void: discards what there is with fewer than 2 cards', () => {
    expect(nemesisTurn('emri-one-with-the-void', { deck: ['militia'] }).hand).toEqual([]);
    expect(nemesisTurn('emri-one-with-the-void', { deck: [] }).honorTokens.opponent).toBe(5);
  });

  it('Void: picks the cards at random', () => {
    const deck = ['militia', 'mystic', 'apprentice', 'heavy-infantry', 'arha-initiate'];
    const kept = new Set<string>();
    for (let rng = 0; rng < 30; rng++) {
      const start = { ...arrange({ mode: 'nemesis', row: ROW.slice(1), centerDeck: [...FILLER, 'emri-one-with-the-void', 'spike-vixen', 'wolf-shaman'], deck }), rng };
      kept.add(names(start, endTurn(start).hand).sort().join());
    }
    expect(kept.size).toBeGreaterThan(5);
  });

  it('Enlightened: takes the two rightmost cards left after its discard', () => {
    const next = nemesisTurn('master-dhartha');
    expect(names(next, next.opponentCards)).toContain('shadow-star');
    expect(names(next, next.void)).toEqual(['mephit']);
    expect(next.honorTokens.opponent).toBe(2);
    expect(names(next, next.row).slice(2)).toEqual(['master-dhartha', 'spike-vixen', 'arha-initiate', 'wolf-shaman']);
  });

  it('Lifebound: takes the highest-cost Hero of any faction', () => {
    const next = nemesisTurn('lifebound-initiate', { row: ['demon-slayer', ...ROW.slice(1)], centerDeck: ['arha-initiate', 'lifebound-initiate', 'spike-vixen'] });
    expect(next.row.some((card) => card !== null && next.cards[card] === 'demon-slayer')).toBe(false);
    expect(names(next, next.row)).toContain('lifebound-initiate');
  });

  it('Mechana: takes the highest-cost Construct of any faction', () => {
    const row = ['shadow-star', 'muramasa', 'mephit', 'arha-initiate', 'earth-tyrant', 'landtalker'];
    const next = nemesisTurn('mechana-initiate', { row });
    expect(names(next, next.row)).not.toContain('muramasa');
    expect(names(next, next.row)).toContain('shadow-star');
    expect(names(next, next.opponentCards)).toContain('muramasa');
  });

  it('gains 5 Honor instead when there is no target', () => {
    const row = ['mephit', 'mephit', 'arha-initiate', 'arha-initiate', 'earth-tyrant', 'landtalker'];
    const mechana = nemesisTurn('mechana-initiate', { row });
    expect(mechana.honorTokens.opponent).toBe(5);
    expect(names(mechana, mechana.row)).toEqual(['mechana-initiate', 'spike-vixen', ...row.slice(0, 4)]);
    const noHeroes = ['mephit', 'mephit', 'muramasa', 'shadow-star', 'earth-tyrant', 'landtalker'];
    const lifebound = nemesisTurn('snapdragon', { row: noHeroes, centerDeck: ['snapdragon', 'shadow-star'] });
    expect(lifebound.honorTokens.opponent).toBe(5);
  });
});

describe('Construct triggers', () => {
  const constructs = ['muramasa', 'the-all-seeing-eye'];

  it('makes the player discard all Constructs, then does the faction action too', () => {
    const next = nemesisTurn('voidthirster', { constructs });
    expect(next.constructs).toEqual([]);
    expect(names(next, next.discard)).toEqual([...constructs, 'apprentice', 'apprentice']);
    expect(next.honorTokens.opponent).toBe(5);
    expect(next.hand).toHaveLength(3);
  });

  it('leaves Constructs alone for a Hero or Monster', () => {
    expect(nemesisTurn('mechana-initiate', { constructs }).constructs).toHaveLength(2);
    expect(nemesisTurn('wind-tyrant', { constructs }).constructs).toHaveLength(2);
  });

  it('uses the printed faction even with Hedron Link Device', () => {
    const next = nemesisTurn('voidthirster', { constructs: ['hedron-link-device'] });
    expect(next.honorTokens.opponent).toBe(5); // The Void action, not the Mechana one.
    expect(names(next, next.row)).toContain('voidthirster');
  });
});

describe('ties', () => {
  it('takes the card worth the most Honor', () => {
    // Both cost 5: Watchmaker's Altar is worth 5, Tablet of Time's Dawn 3.
    const row = ['tablet-of-times-dawn', 'watchmakers-altar', 'mephit', 'mephit', 'earth-tyrant', 'landtalker'];
    const next = nemesisTurn('mechana-initiate', { row });
    expect(next.pending).toBeNull();
    expect(names(next, next.row)).toContain('tablet-of-times-dawn');
    expect(names(next, next.row)).not.toContain('watchmakers-altar');
  });

  const tied = ['tablet-of-times-dawn', 'mephit', 'voidthirster', 'snapdragon', 'earth-tyrant', 'landtalker'];

  it('asks the player if still tied, and finishes the turn after the answer', () => {
    const asked = nemesisTurn('mechana-initiate', { row: tied });
    expect(options(asked)).toEqual(['snapdragon', 'tablet-of-times-dawn', 'voidthirster']);
    expect(asked.turn).toBe(1);
    expect(whyIllegal(asked, { type: 'choose', card: null })).toBe('you must choose a card');
    expect(whyIllegal(asked, { type: 'endTurn' })).toBe('a choice comes first');
    expect(describePrompt(asked, asked.pending!)).toEqual({
      text: 'These cards are tied. Choose which one the Nemesis takes.',
      skip: null,
    });
    const before = score(asked, 'opponent');
    const next = choose(asked, 'snapdragon');
    expect(next.turn).toBe(2);
    expect(next.pending).toBeNull();
    expect(score(next, 'opponent')).toBe(before + 3);
    expect(names(next, next.row)).not.toContain('snapdragon');
    expect(next.log.at(-1)!.type).toBe('turn');
  });

  it('can end the game after the answer', () => {
    // All three Monsters cost 3 and give 2 Honor.
    const row = ['mephit', 'tormented-soul', 'arha-initiate', 'arha-initiate', 'earth-tyrant', 'landtalker'];
    const asked = nemesisTurn('samaels-trickster', { row, honorPool: 1 });
    expect(options(asked)).toEqual(['mephit', 'samaels-trickster', 'tormented-soul']);
    expect(asked.result).toBeNull();
    const over = choose(asked, 'mephit');
    expect(over.honorTokens.opponent).toBe(2);
    expect(over.result).not.toBeNull();
    expect(over.pending).toBeNull();
    expect(over.steps).toEqual([]);
  });

  it('takes the rightmost copy of identical cards without asking', () => {
    const row = ['shadow-star', 'mephit', 'shadow-star', 'arha-initiate', 'earth-tyrant', 'landtalker'];
    const start = arrange({ mode: 'nemesis', row, centerDeck: [...FILLER, 'mechana-initiate', 'spike-vixen'], deck: HAND });
    const next = endTurn(start);
    expect(next.pending).toBeNull();
    expect(next.row).toContain(start.row[0]);
    expect(next.row).not.toContain(start.row[2]);
  });
});

describe('hard mode', () => {
  const steal = (player: number) =>
    nemesisTurn('emri-one-with-the-void', {
      mode: 'nemesis-hard',
      honorPool: 40 - player,
      honorTokens: { player, opponent: 10 },
    });

  it('steals 5 Honor tokens on a Void trigger, and still makes the player discard', () => {
    const next = steal(12);
    expect(next.honorTokens).toEqual({ player: 7, opponent: 15 });
    expect(next.honorPool).toBe(28);
    expect(next.hand).toHaveLength(3);
  });

  it('steals what there is, or uses the pool if the player has no tokens', () => {
    expect(steal(3).honorTokens).toEqual({ player: 0, opponent: 13 });
    expect(steal(3).honorPool).toBe(37);
    expect(steal(0).honorTokens).toEqual({ player: 0, opponent: 15 });
    expect(steal(0).honorPool).toBe(35);
  });

  it('is the same as normal mode for other triggers', () => {
    const layout = { honorTokens: { player: 9, opponent: 0 }, honorPool: 41 };
    const normal = nemesisTurn('wind-tyrant', layout);
    expect({ ...nemesisTurn('wind-tyrant', { ...layout, mode: 'nemesis-hard' }), mode: 'nemesis' }).toEqual(normal);
  });
});

describe('the rest of the game', () => {
  it('refills an empty center deck from the Nemesis discard pile first, then the Void', () => {
    const start = arrange({ mode: 'nemesis', row: ROW, runes: 1, centerDeck: [], opponentDiscard: ['muramasa'], void: ['demon-slayer'] });
    const first = act(start, 'acquire', 'arha-initiate');
    expect(names(first, first.row)[0]).toBe('muramasa');
    expect(names(first, first.void)).toEqual(['demon-slayer']);
    const second = act({ ...first, power: 3 }, 'defeat', 'mephit');
    expect(['demon-slayer', 'mephit']).toContain(names(second, second.row)[0]);
  });

  it('ends the game after its whole turn when it empties the pool', () => {
    const over = nemesisTurn('emri-one-with-the-void', { honorPool: 2 });
    expect(over.result?.winner).toBe('opponent');
    expect(over.hand).toHaveLength(3);
    expect(over.turn).toBe(1);
  });

  it('does not act if the player empties the pool, or before an extra turn', () => {
    const over = nemesisTurn('emri-one-with-the-void', { honorPool: 0 });
    expect(over.opponentDiscard).toEqual([]);
    expect(over.result).not.toBeNull();
    const start = arrange({ mode: 'nemesis', row: ROW, constructs: ['tablet-of-times-dawn'], deck: HAND });
    const extra = endTurn(act(start, 'useConstruct', 'tablet-of-times-dawn'));
    expect(extra.row).toEqual(start.row);
    expect(extra.turn).toBe(2);
  });

  it('sums up its turn', () => {
    const summary = (...turn: Parameters<typeof nemesisTurn>) => opponentSummary(nemesisTurn(...turn));
    const start = 'The Nemesis discarded Earth Tyrant and Landtalker. Trigger: ';
    expect(summary('wind-tyrant')).toBe(`${start}Wind Tyrant (Monster). It defeated Wind Tyrant, gaining 3 Honor.`);
    expect(summary('voidthirster', { constructs: ['muramasa'] })).toBe(
      `${start}Voidthirster (Void Construct). It gained 5 Honor. You lost Muramasa, Apprentice and Apprentice.`,
    );
    const hard = { mode: 'nemesis-hard', honorTokens: { player: 6, opponent: 0 } } as const;
    expect(summary('emri-one-with-the-void', hard)).toBe(
      `${start}Emri, One with the Void (Void Hero). It stole 5 Honor from you. You lost Apprentice and Apprentice.`,
    );
  });

  it('uses the right name in the log', () => {
    const next = nemesisTurn('wind-tyrant');
    const lines = next.log.map((entry) => describeLog(next, entry));
    expect(lines).toContain('The Nemesis defeated Wind Tyrant');
    expect(lines.join()).not.toMatch(/Samael (?!'s)/);
  });
});
