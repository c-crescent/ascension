import type { Action } from '../engine/game.ts';
import type { CardId, GameState } from '../engine/state.ts';

/** Where a card can be. "always" is a pile beside the center row; "box" is out of the game. */
export type Place =
  | 'deck' | 'hand' | 'played' | 'constructs' | 'discard' | 'trophies'
  | 'centerDeck' | 'row' | 'void' | 'always' | 'box'
  | 'opponentCards' | 'opponentDiscard'
  /** Soul Gems the player can use, their pile, and the ones used up. The last two of the Events' own pile. */
  | 'gems' | 'gemPile' | 'spentGems' | 'eventPile' | 'spentEvents'
  /** The current Event, and cards under Dreamer's Glass. */
  | 'event' | 'under';

/** What happens to a card, in the order it should be shown. */
export const STAGES = [
  'play', // hand to the table
  'gemLeave', // a Soul Gem is used, or was not used in time
  'acquire', // to the discard pile, deck or hand
  'defeat', // to the Void
  'banish', // to the Void, or back to its pile or the box
  'discard', // to the discard pile
  'reshuffle', // discard pile to deck
  'draw', // deck to hand
  'gemArrive', // a Soul Gem from its pile
  'lose', // the Nemesis makes the player discard
  'consume', // the opponent takes or throws away a center row card
  'slide', // along the center row
  'recycle', // Void or opponent's discards back to the center deck
  'refill', // center deck to the row
  'event', // a new Event is shown to everyone, and pushes the old one into the Void
] as const;
export type Stage = (typeof STAGES)[number];

export interface CardMove {
  card: CardId;
  stage: Stage;
  from: Place;
  to: Place;
  /** Center row slots, for moves that start or end there. */
  fromSlot?: number;
  toSlot?: number;
}

const ZONES = [
  'deck', 'hand', 'played', 'constructs', 'discard', 'trophies', 'centerDeck', 'void', 'box', 'opponentCards', 'opponentDiscard',
  'gems', 'gemPile', 'spentGems', 'spentEvents',
] as const;

/** The place of every card. */
export function placesOf(state: GameState): Place[] {
  const places: Place[] = [];
  for (const zone of ZONES) for (const card of state[zone]) places[card] = zone;
  for (const pile of Object.values(state.piles)) for (const card of pile) places[card] = 'always';
  for (const card of state.row) if (card !== null) places[card] = 'row';
  for (const card of Object.values(state.under).flat()) places[card] = 'under';
  for (const card of state.eventPile ?? []) places[card] = 'eventPile';
  if (state.event !== null) places[state.event] = 'event';
  return places;
}

/**
 * Works out how cards got from one position to a later one, for animation. The engine knows
 * nothing about this. Each card's moves join up: one starts where the last one ended. A card that
 * only passed through a place, such as a center card taken the moment it appeared, goes direct.
 */
export function cardMoves(before: GameState, after: GameState, action: Action): CardMove[] {
  const [start, end] = [placesOf(before), placesOf(after)];
  const log = after.log.slice(before.log.length);
  const logged = (card: CardId, type: string, side?: string) =>
    log.some((entry) => entry.type === type && 'card' in entry && entry.card === card && (!side || ('side' in entry && entry.side === side)));

  const moves: CardMove[] = [];
  end.forEach((to, card) => {
    let from = start[card]!;
    const add = (stage: Stage, next: Place) => {
      const move: CardMove = { card, stage, from, to: next };
      if (from === 'row') move.fromSlot = before.row.indexOf(card);
      if (next === 'row') move.toSlot = after.row.indexOf(card);
      moves.push(move);
      from = next;
    };

    /** Not the player's yet, so it is acquired and not drawn or discarded. */
    const isFromSupply = () => ['row', 'always', 'void', 'centerDeck'].includes(from);

    // Ending a turn discards everything first, even cards that are drawn again at once.
    if (action.type === 'endTurn' && (from === 'hand' || from === 'played')) add('discard', 'discard');
    if (action.type === 'endTurn' && from === 'gems') add('gemLeave', 'spentGems');
    if (from === to) {
      if (to === 'row' && before.row.indexOf(card) !== after.row.indexOf(card)) add('slide', 'row');
      return;
    }

    switch (to) {
      case 'played':
      case 'constructs':
      case 'under':
        return add('play', to); // Straight from the deck if Play all drew it on the way.
      case 'hand':
        if (logged(card, 'toHand') || isFromSupply()) return add('acquire', 'hand');
        if (from === 'discard') add('reshuffle', 'deck');
        if (from === 'constructs') return add('acquire', 'hand');
        return add('draw', 'hand');
      case 'deck':
        return add(isFromSupply() || logged(card, 'toDeck') ? 'acquire' : 'reshuffle', 'deck');
      case 'trophies':
        return add('acquire', 'trophies');
      case 'discard':
        if (isFromSupply()) return add('acquire', 'discard');
        return add(logged(card, 'lose') ? 'lose' : 'discard', 'discard');
      case 'row':
      case 'event':
        if (!['centerDeck', 'eventPile', 'spentEvents'].includes(from)) add('recycle', 'centerDeck');
        return add(to === 'row' ? 'refill' : 'event', to);
      case 'centerDeck':
        if (from === 'row' && logged(card, 'nemesisDiscard')) add('consume', 'opponentDiscard');
        else if (from === 'row' && logged(card, 'defeat', 'opponent')) add('consume', 'void');
        else if (from === 'row') add(logged(card, 'defeat') ? 'defeat' : 'banish', 'void');
        else if (from === 'event') add('banish', 'void');
        else if (from !== 'void' && from !== 'opponentDiscard') add('banish', 'void');
        return add('recycle', 'centerDeck');
      case 'opponentCards':
      case 'opponentDiscard':
        return add('consume', to);
      case 'void':
        if (from === 'event' && after.event !== null) return add('event', 'void');
        if (logged(card, 'defeat', 'opponent')) return add('consume', 'void');
        return add(logged(card, 'defeat') ? 'defeat' : 'banish', 'void');
      case 'gems':
        if (from === 'spentGems') add('reshuffle', 'gemPile');
        return add('gemArrive', 'gems');
      case 'gemPile':
        if (from === 'gems') add('gemLeave', 'spentGems');
        return add('reshuffle', 'gemPile');
      case 'eventPile':
      case 'spentEvents':
        return add(from !== 'event' ? 'reshuffle' : after.event === null ? 'banish' : 'event', to);
      case 'spentGems':
        return add('gemLeave', to);
      case 'always':
      case 'box':
        return add('banish', to);
    }
  });
  const order = (move: CardMove) => STAGES.indexOf(move.stage);
  // Within a stage: row slots from the right, as they empty; otherwise the order on screen.
  const slot = (move: CardMove) => -(move.fromSlot ?? move.toSlot ?? 0);
  const spot = ({ card, to }: CardMove) => (to === 'hand' || to === 'played' ? after[to].indexOf(card) : 0);
  return moves.sort((a, b) => order(a) - order(b) || slot(a) - slot(b) || spot(a) - spot(b));
}
