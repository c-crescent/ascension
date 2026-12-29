import { CARDS } from '../data/cards.generated.ts';
import type { CardDef } from '../data/types.ts';
import type { LogEntry } from './log.ts';

/** One physical card. An index into GameState.cards. */
export type CardId = number;
export type Side = 'player' | 'opponent';
export type OpponentMode = 'samael';

export const ROW_SIZE = 6;
export const HAND_SIZE = 5;
export const HONOR_POOL = 50;

export interface GameState {
  mode: OpponentMode;
  rng: number;
  turn: number;
  /** Definition ID of every physical card. Never changes during a game. */
  cards: readonly string[];

  /** In every deck and pile, the last item is the top card. */
  centerDeck: CardId[];
  /** Index 0 is the leftmost slot. Slots are null only when nothing is left to fill them. */
  row: (CardId | null)[];
  void: CardId[];
  /** Always-available piles, keyed by definition ID. */
  piles: Record<string, CardId[]>;
  /** Banished starter cards. */
  box: CardId[];

  deck: CardId[];
  hand: CardId[];
  /** Heroes played this turn. */
  played: CardId[];
  constructs: CardId[];
  discard: CardId[];
  /** Constructs whose once-per-turn effect was used this turn. */
  usedConstructs: CardId[];
  runes: number;
  power: number;

  /** Heroes and Constructs the opponent took. */
  opponentCards: CardId[];
  honorPool: number;
  honorTokens: Record<Side, number>;

  result: GameResult | null;
  log: LogEntry[];
}

export interface GameResult {
  player: number;
  opponent: number;
  winner: Side;
}

const DEFINITIONS: ReadonlyMap<string, CardDef> = new Map(CARDS.map((card) => [card.id, card]));

export function definition(state: GameState, card: CardId): CardDef {
  const found = DEFINITIONS.get(state.cards[card] ?? '');
  if (found === undefined) throw new Error(`No such card: ${card}`);
  return found;
}

/** Copies everything a move can change. Log entries and card definitions are never edited. */
export function cloneState(state: GameState): GameState {
  return {
    ...state,
    centerDeck: [...state.centerDeck],
    row: [...state.row],
    void: [...state.void],
    piles: Object.fromEntries(Object.entries(state.piles).map(([id, pile]) => [id, [...pile]])),
    box: [...state.box],
    deck: [...state.deck],
    hand: [...state.hand],
    played: [...state.played],
    constructs: [...state.constructs],
    discard: [...state.discard],
    usedConstructs: [...state.usedConstructs],
    opponentCards: [...state.opponentCards],
    honorTokens: { ...state.honorTokens },
    log: [...state.log],
  };
}
