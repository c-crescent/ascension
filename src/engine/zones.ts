import { EFFECTS } from '../cards/effects.ts';
import { addLog } from './log.ts';
import { shuffle } from './rng.ts';
import type { CardId, GameState, Side } from './state.ts';
import { definition, ROW_SIZE } from './state.ts';

// These helpers change the state they are given. Only call them on a copy.

export function removeFrom(zone: CardId[], card: CardId): void {
  const index = zone.indexOf(card);
  if (index === -1) throw new Error(`Card ${card} is not in that zone`);
  zone.splice(index, 1);
}

/** Draws up to `count` cards, reshuffling the discard pile when the deck runs out. */
export function drawCards(state: GameState, count: number): void {
  let drawn = 0;
  while (drawn < count) {
    fillDeck(state);
    const card = state.deck.pop();
    if (card === undefined) break;
    state.hand.push(card);
    drawn++;
  }
  if (drawn > 0) addLog(state, { type: 'draw', amount: drawn });
}

function drawFromCenter(state: GameState): CardId | undefined {
  if (state.centerDeck.length === 0 && state.opponentDiscard.length > 0) {
    state.centerDeck = state.opponentDiscard;
    state.opponentDiscard = [];
  } else if (state.centerDeck.length === 0 && state.void.length > 0) {
    state.centerDeck = state.void;
    state.void = [];
  } else {
    return state.centerDeck.pop();
  }
  shuffle(state, state.centerDeck);
  addLog(state, { type: 'reshuffle', what: 'center deck' });
  return state.centerDeck.pop();
}

/**
 * Slides the row right and fills it from the left. New cards enter further left each time, so
 * putting the newest Fate first keeps them in order: from the center deck outward.
 */
export function refillRow(state: GameState): void {
  const row: (CardId | null)[] = state.row.filter((card) => card !== null);
  while (row.length < ROW_SIZE) {
    const card = drawFromCenter(state);
    if (card === undefined) break;
    row.unshift(card);
    if (EFFECTS[definition(state, card).id]?.fate) state.fates.unshift(card);
  }
  while (row.length < ROW_SIZE) row.unshift(null);
  state.row = row;
}

/** Honor beyond what is left in the pool still counts. */
export function gainHonor(state: GameState, side: Side, amount: number): void {
  if (amount === 0) return;
  state.honorTokens[side] += amount;
  state.honorPool = Math.max(0, state.honorPool - amount);
  addLog(state, { type: 'honor', side, amount });
}

/**
 * Takes a card out of the center row, puts it where it belongs, then refills the row.
 * Monsters go to the Void before the refill, as the rulebook FAQ says.
 */
export function takeFromRow(
  state: GameState,
  card: CardId,
  to: 'void' | 'discard' | 'opponentCards' | 'trophies',
): void {
  const index = state.row.indexOf(card);
  if (index === -1) throw new Error(`Card ${card} is not in the center row`);
  state.row[index] = null;
  state[to].push(card);
  refillRow(state);
}

/** Shuffles the discard pile into an empty deck. */
export function fillDeck(state: GameState): void {
  if (state.deck.length > 0 || state.discard.length === 0) return;
  state.deck = state.discard;
  state.discard = [];
  shuffle(state, state.deck);
  addLog(state, { type: 'reshuffle', what: 'deck' });
}
