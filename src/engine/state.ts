import { CARDS } from '../data/cards.generated.ts';
import { SETS } from '../data/sets.ts';
import type { CardDef, SetId } from '../data/types.ts';
import type { LogEntry } from './log.ts';
import type { Gain, PendingChoice, Step } from './steps.ts';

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
  /** The current Event. It stays until another one turns up. */
  event: CardId | null;
  /** Always-available piles, keyed by definition ID. */
  piles: Record<string, CardId[]>;
  /** Banished starter cards. */
  box: CardId[];

  deck: CardId[];
  hand: CardId[];
  /** Heroes played this turn. */
  played: CardId[];
  constructs: CardId[];
  /** Cards kept under a Construct, Dreamer's Glass, keyed by the Construct. */
  under: Record<CardId, CardId[]>;
  discard: CardId[];
  /** Monsters kept face up in front of the player: Trophies, and Samael the Fallen for good. */
  trophies: CardId[];
  runes: number;
  /** Runes that can only be spent to acquire Mechana Constructs. */
  mechanaRunes: number;
  power: number;

  /** Once-per-turn effects used this turn: "card:ability index", "card:trigger" or "event:id". */
  used: string[];
  /** Runes off the next Construct acquired this turn. */
  constructDiscount: number;
  /** The same for the next Mechana Construct, and the next Hero. */
  mechanaDiscount: number;
  heroDiscount: number;
  /** Power off the next Monster defeated in the center row this turn. */
  powerDiscount: number;
  /** Heroes in the center row may be paid for with their Honor in Runes this turn. */
  heroesForHonor: boolean;
  /** Power owed when the next Lifebound Hero is played this turn. */
  lifeboundBonus: number;
  /** Anything else owed when the next Lifebound Hero is played this turn. */
  uniteGains: Gain[];
  /** Heroes that count as Lifebound this turn, on top of their own faction. */
  alsoLifebound: CardId[];
  /** Honor owed when a Mystic or Heavy Infantry is played this turn. */
  helperHonor: number;
  /** Honor for every Lifebound Hero played from now on this turn. */
  lifeboundHonor: number;
  /** Honor owed when the next Monster in the center row or the Void is defeated this turn. */
  monsterBonus: number;
  /** The same, in Runes. */
  monsterRunes: number;
  /** Cards that may put an acquired Hero on top of the deck this turn, once each. */
  heroMovers: CardId[];
  /** Cards that may still turn up to 4 Runes into Honor this turn. */
  traders: CardId[];
  /** If the next card to enter the center row is a Monster, it is defeated. */
  defeatNext: boolean;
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

/** Everything that lasts only until the end of the turn, as it starts. */
export const freshTurn = () => ({
  runes: 0,
  mechanaRunes: 0,
  power: 0,
  used: [],
  constructDiscount: 0,
  mechanaDiscount: 0,
  heroDiscount: 0,
  powerDiscount: 0,
  heroesForHonor: false,
  lifeboundBonus: 0,
  uniteGains: [],
  alsoLifebound: [],
  helperHonor: 0,
  lifeboundHonor: 0,
  monsterBonus: 0,
  monsterRunes: 0,
  heroMovers: [],
  traders: [],
  defeatNext: false,
  allMechana: false,
  rowMonstersDefeated: 0,
});

const REPRINT_SETS = SETS.filter(({ reprints }) => reprints).map(({ id }) => id);
const byId = (cards: readonly CardDef[]): ReadonlyMap<string, CardDef> => new Map(cards.map((card) => [card.id, card]));
const ORIGINALS = byId(CARDS.filter(({ set }) => !REPRINT_SETS.includes(set)));
const REPRINTS = byId(CARDS.filter(({ set }) => REPRINT_SETS.includes(set)));

/** The printing of a card to use with these sets: the reprint, if its set is in play. */
export function printing(id: string, sets: readonly SetId[]): CardDef | undefined {
  const reprint = REPRINTS.get(id);
  return reprint && sets.includes(reprint.set) ? reprint : ORIGINALS.get(id);
}

export function definition(state: GameState, card: CardId): CardDef {
  const found = printing(state.cards[card] ?? '', state.sets);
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
    under: Object.fromEntries(Object.entries(state.under).map(([id, cards]) => [id, [...cards]])),
    discard: [...state.discard],
    trophies: [...state.trophies],
    used: [...state.used],
    uniteGains: [...state.uniteGains],
    alsoLifebound: [...state.alsoLifebound],
    heroMovers: [...state.heroMovers],
    traders: [...state.traders],
    steps: [...state.steps],
    fates: [...state.fates],
    opponentCards: [...state.opponentCards],
    opponentDiscard: [...state.opponentDiscard],
    honorTokens: { ...state.honorTokens },
    log: [...state.log],
  };
}
