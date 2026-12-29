import { expect, it } from 'vitest';
import type { Style } from '../scripts/random-player.ts';
import { playRandomGame } from '../scripts/random-player.ts';
import { CARDS } from '../src/data/cards.generated.ts';
import { applyAction, newGame } from '../src/engine/game.ts';
import type { GameState, OpponentMode } from '../src/engine/state.ts';
import { definition } from '../src/engine/state.ts';
import { allCards } from './helpers.ts';

const STYLES: readonly Style[] = ['anything', 'busy', 'saver'];

/** Returns what is wrong with a state, or null. Plain checks: expect() is slow per move. */
function problem(state: GameState, honorPool = 50): string | null {
  const seen = new Uint8Array(state.cards.length);
  const cards = allCards(state);
  for (const card of cards) seen[card]!++;
  if (cards.length !== 151 || seen.some((count) => count !== 1)) return 'a card was lost or duplicated';
  if (state.runes < 0 || state.mechanaRunes < 0 || state.power < 0 || state.honorPool < 0) return 'a resource is negative';
  const tokens = state.honorTokens.player + state.honorTokens.opponent;
  if (state.honorPool !== Math.max(0, honorPool - tokens)) return 'the Honor Pool does not add up';
  if (state.pending === null && state.steps.length > 0) return 'an effect was left unfinished';
  if (state.pending?.options.length === 0) return 'a choice has no options';
  if (state.row.length !== 6) return 'the row does not have 6 slots';
  if (state.row.includes(null) && state.centerDeck.length + state.void.length + state.opponentDiscard.length > 0) return 'the row was not refilled';
  const center = [...state.centerDeck, ...state.void, ...state.opponentDiscard, ...state.row.filter((card) => card !== null)];
  if (center.some((card) => definition(state, card).pile !== 'center')) return 'a wrong card is in the center';
  return null;
}

it.each<OpponentMode>(['samael', 'nemesis', 'nemesis-hard'])('plays 1,000 random games against %s without breaking a rule', (mode) => {
  const seen = new Set<string>();
  for (let seed = 0; seed < 1000; seed++) {
    let move = 0;
    const { state } = playRandomGame(seed, STYLES[seed % 3]!, (current, action) => {
      move++;
      const found = problem(current);
      if (found) throw new Error(`Seed ${seed}, move ${move} (${JSON.stringify(action)}): ${found}`);
    }, mode);
    expect(state.result).not.toBeNull();
    for (const entry of state.log) {
      if ('card' in entry && 'side' in entry && entry.side === 'player' && entry.type !== 'acquire') {
        seen.add(definition(state, entry.card).id);
      }
    }
  }
  // The games really exercise the cards: each was played or defeated at least once.
  expect(CARDS.filter((card) => !seen.has(card.id)).map((card) => card.id)).toEqual([]);
}, 60_000);

it.each([100, 150, 200])('plays 90 random games with an Honor Pool of %i', (honorPool) => {
  for (let seed = 0; seed < 90; seed++) {
    const mode = (['samael', 'nemesis', 'nemesis-hard'] as const)[Math.floor(seed / 3) % 3]!;
    const { state } = playRandomGame(seed, STYLES[seed % 3]!, (current) => {
      const found = problem(current, honorPool);
      if (found) throw new Error(`Seed ${seed}: ${found}`);
    }, mode, honorPool);
    expect(state.honorPool).toBe(0);
  }
}, 60_000);

it('gives the same game for the same seed and moves, even through JSON', () => {
  for (let seed = 0; seed < 20; seed++) {
    const mode = (['samael', 'nemesis', 'nemesis-hard'] as const)[seed % 4 % 3]!;
    const { state, actions } = playRandomGame(seed, STYLES[seed % 3]!, undefined, mode);
    let replay = newGame(seed, mode);
    for (const action of actions) replay = applyAction(JSON.parse(JSON.stringify(replay)), action);
    expect(replay).toEqual(state);
  }
});

it('never changes the state it is given', () => {
  let before = newGame(3);
  let copy = JSON.stringify(before);
  playRandomGame(3, 'saver', (after) => {
    expect(JSON.stringify(before)).toBe(copy);
    before = after;
    copy = JSON.stringify(after);
  });
});
