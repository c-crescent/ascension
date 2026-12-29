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

/**
 * The next card of the center deck, which is refilled when it runs out. Events alone are not enough
 * to refill it: they would take turns being the current one forever.
 */
export function drawFromCenter(state: GameState): CardId | undefined {
  if (state.centerDeck.length === 0 && state.opponentDiscard.length > 0) {
    state.centerDeck = state.opponentDiscard;
    state.opponentDiscard = [];
  } else if (state.centerDeck.length === 0 && state.void.some((card) => definition(state, card).type !== 'event')) {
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
 * An Event never stays in the row. It replaces the current one, and another card is drawn.
 */
export function refillRow(state: GameState): void {
  const row: (CardId | null)[] = state.row.filter((card) => card !== null);
  while (row.length < ROW_SIZE) {
    const card = drawFromCenter(state);
    if (card === undefined) break;
    const { id, type } = definition(state, card);
    if (type === 'event') {
      if (state.eventPile === null) {
        leaveEvent(state);
        state.event = card;
      } else {
        state.void.push(card); // A New Event card, which only turns over the next one.
        leaveEvent(state);
        state.event = drawFrom(state, state.eventPile, state.spentEvents, 'Events')!;
      }
      addLog(state, { type: 'event', card: state.event });
      continue;
    }
    row.unshift(card);
    if (EFFECTS[id]?.fate) state.fates.unshift(card);
    if (state.defeatNext) {
      state.defeatNext = false;
      if (type === 'monster') state.steps.unshift({ do: 'defeatNow', card });
    }
  }
  while (row.length < ROW_SIZE) row.unshift(null);
  state.row = row;
}

/** Takes the current Event away: to the Void, or to the Events that will be shuffled into a new pile. */
export function leaveEvent(state: GameState): void {
  if (state.event === null) return;
  (state.eventPile === null ? state.void : state.spentEvents).push(state.event);
  state.event = null;
}

/** The top card of a pile. An empty pile is first refilled with its used cards. */
function drawFrom(state: GameState, pile: CardId[], spent: CardId[], what: 'Soul Gems' | 'Events'): CardId | undefined {
  if (pile.length === 0 && spent.length > 0) {
    pile.push(...spent.splice(0));
    shuffle(state, pile);
    addLog(state, { type: 'reshuffle', what });
  }
  return pile.pop();
}

/** Takes Soul Gems from the pile. The player can use them until the end of the turn. */
export function gainGems(state: GameState, count: number): void {
  for (let left = count; left > 0; left--) {
    const gem = drawFrom(state, state.gemPile, state.spentGems, 'Soul Gems');
    if (gem === undefined) return;
    state.gems.push(gem);
    addLog(state, { type: 'gainGem', card: gem });
  }
}

/** The definition ID of the current Event, or null. */
export const currentEvent = (state: GameState): string | null =>
  state.event === null ? null : definition(state, state.event).id;

/** Puts the cards under a Construct into the discard pile, because it leaves play. */
export function dropUnder(state: GameState, construct: CardId): void {
  state.discard.push(...(state.under[construct] ?? []));
  delete state.under[construct];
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
