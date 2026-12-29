import { CARDS } from '../data/cards.generated.ts';
import type { CardDef, SetId } from '../data/types.ts';
import type { LogEntry } from './log.ts';
import type { PendingChoice, Step } from './steps.ts';

/** One physical card. An index into GameState.cards. */
export type CardId = number;
export type Side = 'player' | 'opponent';
export type OpponentMode = 'samael' | 'nemesis' | 'nemesis-hard';

export const ROW_SIZE = 6;
export const HAND_SIZE = 5;
/** Sizes to choose from. The first is the one in the solo rules. */
export const HONOR_POOLS: readonly number[] = [50, 100, 150, 200];
export const HONOR_POOL = 50;

export interface GameState {
  mode: OpponentMode;
  sets: readonly SetId[];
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
  /** Monsters kept face up in front of the player for good: Samael the Fallen. */
  trophies: CardId[];
  runes: number;
  /** Runes that can only be spent to acquire Mechana Constructs. */
  mechanaRunes: number;
  power: number;

  /** Once-per-turn effects used this turn: "card:ability index" or "card:trigger". */
  used: string[];
  /** Runes off the next Construct acquired this turn. */
  constructDiscount: number;
  /** Power owed when the next Lifebound Hero is played this turn. */
  lifeboundBonus: number;
  /** Honor for every Lifebound Hero played from now on this turn. */
  lifeboundHonor: number;
  /** Honor owed when the next Monster in the center row or the Void is defeated this turn. */
  monsterBonus: number;
  /** All Constructs count as Mechana Constructs this turn. */
  allMechana: boolean;
  /** Whether the player has acquired or defeated a card this turn. */
  tookCard: boolean;
  rowMonstersDefeated: number;
  extraTurns: number;

  /** Effect steps still to do, next one first. */
  steps: Step[];
  /** Cards that entered the center row and whose Fate has not happened yet, first one first. */
  fates: CardId[];
  /** While this is set, the only legal action is to choose. */
  pending: PendingChoice | null;

  /** Heroes and Constructs the opponent took. */
  opponentCards: CardId[];
  /** Center row cards the Nemesis discarded. Always empty against Samael. */
  opponentDiscard: CardId[];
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

/** Copies everything a move can change. Log entries, steps and pending choices are never edited. */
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
    trophies: [...state.trophies],
    used: [...state.used],
    steps: [...state.steps],
    fates: [...state.fates],
    opponentCards: [...state.opponentCards],
    opponentDiscard: [...state.opponentDiscard],
    honorTokens: { ...state.honorTokens },
    log: [...state.log],
  };
}
