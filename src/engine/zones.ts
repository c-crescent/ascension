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
    if (state.deck.length === 0) {
      if (state.discard.length === 0) break;
      state.deck = state.discard;
      state.discard = [];
      shuffle(state, state.deck);
      addLog(state, { type: 'reshuffle', what: 'deck' });
    }
    state.hand.push(state.deck.pop()!);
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

/** Slides the row right and fills it from the left. */
export function refillRow(state: GameState): void {
  const row: (CardId | null)[] = state.row.filter((card) => card !== null);
  while (row.length < ROW_SIZE) {
    const card = drawFromCenter(state);
    if (card === undefined) break;
    row.unshift(card);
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
export function takeFromRow(state: GameState, card: CardId, side: Side): void {
  const index = state.row.indexOf(card);
  if (index === -1) throw new Error(`Card ${card} is not in the center row`);
  state.row[index] = null;
  if (definition(state, card).type === 'monster') state.void.push(card);
  else if (side === 'player') state.discard.push(card);
  else state.opponentCards.push(card);
  refillRow(state);
}
