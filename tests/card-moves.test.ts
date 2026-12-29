import { describe, expect, it } from 'vitest';
import { playRandomGame } from '../scripts/random-player.ts';
import { ALL_SETS, BASE_SETS } from '../src/data/sets.ts';
import type { Action } from '../src/engine/game.ts';
import { newGame } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import type { CardMove } from '../src/ui/cardMoves.ts';
import { cardMoves, placesOf, STAGES } from '../src/ui/cardMoves.ts';
import { act, arrange, choose, endTurn, WITH_FALLEN, WITH_STORM } from './helpers.ts';

const ROW = ['mephit', 'arha-initiate', 'wolf-shaman', 'spike-vixen', 'earth-tyrant', 'landtalker'];
const PLAY: Action = { type: 'playCard', card: 0 };
const END: Action = { type: 'endTurn' };
const read = (state: GameState, moves: CardMove[]) =>
  moves.map(({ card, stage, from, to }) => `${stage}: ${state.cards[card]} ${from} > ${to}`);

/** Follows every move from the first position. Returns what is wrong, or null. */
function problem(before: GameState, after: GameState, moves: CardMove[]): string | null {
  const places = placesOf(before);
  let stage = 0;
  for (const move of moves) {
    if (places[move.card] !== move.from) return `card ${move.card} is not in ${move.from}`;
    places[move.card] = move.to;
    if (STAGES.indexOf(move.stage) < stage) return 'stages are out of order';
    stage = STAGES.indexOf(move.stage);
    if (move.from === 'row' && before.row[move.fromSlot!] !== move.card) return 'wrong first slot';
    if (move.to === 'row' && after.row[move.toSlot!] !== move.card) return 'wrong last slot';
  }
  const end = placesOf(after);
  return places.some((place, card) => place !== end[card]) ? 'a card ends in the wrong place' : null;
}

it.each(['samael', 'nemesis', 'nemesis-hard'] as const)('explains every card in 150 random games against %s', (mode) => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 150; seed++) {
    const honorPool = seed % 2 ? 50 : 200; // Long games empty the center deck.
    const sets = [WITH_FALLEN, ALL_SETS, BASE_SETS][seed % 3]!;
    const eventPile = sets === ALL_SETS && seed % 2 === 1;
    let before = newGame(seed, mode, honorPool, sets, eventPile);
    playRandomGame(seed, (['anything', 'busy', 'saver'] as const)[Math.floor(seed / 3) % 3]!, (after, action) => {
      const moves = cardMoves(before, after, action);
      const found = problem(before, after, moves);
      if (found) throw new Error(`Seed ${seed}, ${JSON.stringify(action)}: ${found}`);
      for (const { stage } of moves) seen.add(stage);
      before = after;
    }, mode, honorPool, sets, eventPile);
  }
  expect(STAGES.filter((stage) => !seen.has(stage))).toEqual(mode === 'samael' ? ['lose'] : []);
}, 60_000);

describe('single moves', () => {
  it('draws from the deck, reshuffling first if it is empty', () => {
    const start = arrange({ row: ROW, hand: ['arha-initiate'], discard: ['militia'] });
    expect(read(start, cardMoves(start, act(start, 'playCard', 'arha-initiate'), PLAY))).toEqual([
      'play: arha-initiate hand > played',
      'reshuffle: militia discard > deck',
      'draw: militia deck > hand',
    ]);
  });

  it('brings Soul Gems from their pile, and takes them away when used or left over', () => {
    const sets = ['fourth-edition', 'storm-of-souls', 'immortal-heroes'] as const;
    const start = arrange({ sets, row: ROW, hand: ['askara-of-souls'], gems: ['gem-wolf-shaman'], gemPile: ['gem-landtalker'], deck: ['mystic'] });
    const gained = act(start, 'playCard', 'askara-of-souls');
    expect(read(start, cardMoves(start, gained, PLAY))).toEqual(['play: askara-of-souls hand > played', 'gemArrive: gem-landtalker gemPile > gems']);
    const used = act(gained, 'useCard', 'gem-landtalker');
    expect(read(gained, cardMoves(gained, used, { type: 'useCard', card: gained.gems[1]! }))).toEqual(['gemLeave: gem-landtalker gems > spentGems']);
    const ended = read(used, cardMoves(used, endTurn(used), { type: 'endTurn' }));
    expect(ended).toContain('gemLeave: gem-wolf-shaman gems > spentGems');
  });

  it('banishes from the row, slides the rest and refills it', () => {
    const start = arrange({ row: ROW, hand: ['seer-of-the-forked-path'], centerDeck: ['muramasa'] });
    const asked = act(start, 'playCard', 'seer-of-the-forked-path');
    const moves = cardMoves(asked, choose(asked, 'wolf-shaman'), PLAY);
    expect(read(start, moves)).toEqual([
      'banish: wolf-shaman row > void',
      'slide: arha-initiate row > row',
      'slide: mephit row > row',
      'refill: muramasa centerDeck > row',
    ]);
    expect(moves.map(({ fromSlot, toSlot }) => [fromSlot, toSlot])).toEqual([[2, undefined], [1, 2], [0, 1], [undefined, 0]]);
  });

  it('shows a new Event last, when it pushes the old one into the Void', () => {
    const start = arrange({ sets: WITH_STORM, row: ROW, power: 3, event: 'arha-rising', centerDeck: ['muramasa', 'ogo-rising'] });
    const moves = cardMoves(start, act(start, 'defeat', 'mephit'), { type: 'defeat', card: 0 });
    expect(read(start, moves).slice(-3).sort()).toEqual([
      'event: arha-rising event > void',
      'event: ogo-rising centerDeck > event',
      'refill: muramasa centerDeck > row',
    ]);
  });

  it('banishes an Event that nothing replaces', () => {
    const start = arrange({ sets: WITH_STORM, row: ROW, power: 3, event: 'arha-rising', centerDeck: ['nemesis'] });
    const after = choose(act(start, 'defeat', 'mephit'), null);
    expect(after.event).toBeNull();
    expect(read(start, cardMoves(start, after, PLAY))).toContain('banish: arha-rising event > void');
  });

  it('sends a banished Mystic back to its pile', () => {
    const start = arrange({ row: ROW, hand: ['void-initiate', 'mystic'] });
    const asked = act(start, 'playCard', 'void-initiate');
    expect(read(start, cardMoves(asked, choose(asked, 'mystic'), PLAY))).toEqual(['banish: mystic hand > always']);
  });
});

it("shows a whole turn's end in order, with Samael taking the right card first", () => {
  const start = arrange({ row: ROW, hand: ['militia'], deck: ['apprentice'], centerDeck: ['muramasa', 'shadow-star'] });
  expect(read(start, cardMoves(start, endTurn(start), END))).toEqual([
    'discard: militia hand > discard',
    'reshuffle: militia discard > deck',
    'draw: apprentice deck > hand',
    'draw: militia deck > hand',
    'consume: landtalker row > opponentCards',
    'consume: earth-tyrant row > void',
    'slide: spike-vixen row > row',
    'slide: wolf-shaman row > row',
    'slide: arha-initiate row > row',
    'slide: mephit row > row',
    'refill: shadow-star centerDeck > row',
    'refill: muramasa centerDeck > row',
  ]);
});
