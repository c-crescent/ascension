import type { CardType } from '../data/types.ts';
import { addLog } from './log.ts';
import { randomInt } from './rng.ts';
import type { CardId, GameState, OpponentMode } from './state.ts';
import { definition } from './state.ts';
import { currentEvent, dropUnder, gainHonor, refillRow, removeFrom, takeFromRow } from './zones.ts';

// Everything here changes the state it is given.

export interface Opponent {
  /** May add a step to state.steps if the player has to decide something. */
  takeTurn(state: GameState): void;
}

const cardsInRow = (state: GameState): CardId[] => state.row.filter((card) => card !== null);

/** Acquires or defeats a center row card. Only a Monster's Honor counts, not its other rewards. */
export function opponentTakes(state: GameState, card: CardId): void {
  const { type, rewardHonor } = definition(state, card);
  addLog(state, { type: type === 'monster' ? 'defeat' : 'acquire', side: 'opponent', card });
  takeFromRow(state, card, type === 'monster' ? 'void' : 'opponentCards');
  gainHonor(state, 'opponent', rewardHonor ?? 0);
}

/** The row slides after each card, so this takes the two that started rightmost. */
function takeTwoRightmost(state: GameState): void {
  for (let count = 0; count < 2; count++) {
    const card = cardsInRow(state).at(-1);
    if (card !== undefined) opponentTakes(state, card);
  }
}

/** The Nemesis gains this on a Void trigger, or when its action has no target. */
const NEMESIS_HONOR = 5;

/** Takes the card of this type with the highest cost, then the most Honor. */
function nemesisTakesBest(state: GameState, type: CardType): void {
  const value = (card: CardId): [cost: number, honor: number] => {
    const { cost, honor, rewardHonor } = definition(state, card);
    const amount = cost === null ? 0 : 'runes' in cost ? cost.runes : cost.power;
    return [amount, rewardHonor ?? honor];
  };
  const keepHighest = (cards: CardId[], index: 0 | 1) => {
    const highest = Math.max(...cards.map((card) => value(card)[index]));
    return cards.filter((card) => value(card)[index] === highest);
  };
  const candidates = cardsInRow(state).filter((card) => definition(state, card).type === type);
  const best = keepHighest(keepHighest(candidates, 0), 1);

  const rightmost = best.at(-1);
  if (rightmost === undefined) {
    gainHonor(state, 'opponent', NEMESIS_HONOR);
  } else if (best.every((card) => state.cards[card] === state.cards[rightmost])) {
    opponentTakes(state, rightmost);
  } else {
    state.steps.unshift({ do: 'breakTie', cards: best });
  }
}

function playerLoses(state: GameState, zone: CardId[], card: CardId): void {
  removeFrom(zone, card);
  if (zone === state.constructs) dropUnder(state, card);
  state.discard.push(card);
  addLog(state, { type: 'lose', card });
}

function nemesisVoid(state: GameState, hard: boolean): void {
  const stolen = hard ? Math.min(NEMESIS_HONOR, state.honorTokens.player) : 0;
  if (stolen > 0) {
    state.honorTokens.player -= stolen;
    state.honorTokens.opponent += stolen;
    addLog(state, { type: 'steal', side: 'opponent', amount: stolen });
  } else {
    gainHonor(state, 'opponent', NEMESIS_HONOR);
  }
  for (let count = 0; count < 2 && state.hand.length > 0; count++) {
    playerLoses(state, state.hand, state.hand[randomInt(state, state.hand.length)]!);
  }
}

/** The first half of the Nemesis's turn. Returns the trigger card, if there is one. */
export function nemesisReveal(state: GameState): CardId | undefined {
  for (const card of cardsInRow(state).slice(-2)) {
    state.row[state.row.indexOf(card)] = null;
    state.opponentDiscard.push(card);
    addLog(state, { type: 'nemesisDiscard', card });
  }
  refillRow(state);

  const trigger = cardsInRow(state)[0];
  if (trigger !== undefined) addLog(state, { type: 'trigger', card: trigger });
  return trigger;
}

/** MO's Realms Solo Variant, by mo7189. */
function nemesisTurn(state: GameState, hard: boolean): void {
  const trigger = nemesisReveal(state);
  if (trigger === undefined) {
    gainHonor(state, 'opponent', NEMESIS_HONOR);
    return;
  }
  const act = { do: 'nemesisActs', trigger, hard } as const;
  if (definition(state, trigger).type === 'construct' && state.constructs.length > 0 && savior(state) !== undefined) {
    state.steps.unshift({ do: 'saveConstruct' }, act);
  } else {
    nemesisActs(state, act);
  }
}

/** The Fanatic that can save a Construct from being destroyed now, if there is one. */
export const savior = (state: GameState): CardId | undefined =>
  currentEvent(state) === 'hedron-rising'
    ? state.trophies.find((card) => definition(state, card).id === 'fanatic')
    : undefined;

/** The second half of the Nemesis's turn. keep: a Construct the player saved. */
export function nemesisActs(state: GameState, { trigger, hard, keep }: { trigger: CardId; hard: boolean; keep?: CardId }): void {
  const { type, faction } = definition(state, trigger);
  if (type === 'construct') {
    for (const card of state.constructs.filter((other) => other !== keep)) playerLoses(state, state.constructs, card);
  }
  switch (faction) {
    case null:
      nemesisTakesBest(state, 'monster');
      break;
    case 'void':
      nemesisVoid(state, hard);
      break;
    case 'enlightened':
      takeTwoRightmost(state);
      break;
    case 'lifebound':
      nemesisTakesBest(state, 'hero');
      break;
    case 'mechana':
      nemesisTakesBest(state, 'construct');
      break;
  }
}

export const OPPONENTS: Readonly<Record<OpponentMode, Opponent>> = {
  samael: { takeTurn: takeTwoRightmost },
  nemesis: { takeTurn: (state) => nemesisTurn(state, false) },
  'nemesis-hard': { takeTurn: (state) => nemesisTurn(state, true) },
};
