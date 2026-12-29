import { EFFECTS } from '../cards/effects.ts';
import { CARDS } from '../data/cards.generated.ts';
import { addLog } from './log.ts';
import { OPPONENTS } from './opponents.ts';
import { shuffle } from './rng.ts';
import type { CardId, GameResult, GameState, OpponentMode, Side } from './state.ts';
import { cloneState, definition, HAND_SIZE, HONOR_POOL } from './state.ts';
import { drawCards, gainHonor, refillRow, removeFrom, takeFromRow } from './zones.ts';

export type Action =
  | { type: 'playCard' | 'useConstruct' | 'acquire' | 'defeat'; card: CardId }
  | { type: 'endTurn' };

export function newGame(seed: number, mode: OpponentMode = 'samael'): GameState {
  const cards: string[] = [];
  const centerDeck: CardId[] = [];
  const deck: CardId[] = [];
  const piles: Record<string, CardId[]> = {};
  for (const card of CARDS) {
    const zone =
      card.pile === 'center' ? centerDeck : card.pile === 'starter' ? deck : (piles[card.id] = []);
    for (let copy = 0; copy < card.copies; copy++) zone.push(cards.push(card.id) - 1);
  }

  const state: GameState = {
    mode,
    rng: seed >>> 0,
    turn: 1,
    cards,
    centerDeck,
    row: [],
    void: [],
    piles,
    box: [],
    deck,
    hand: [],
    played: [],
    constructs: [],
    discard: [],
    usedConstructs: [],
    runes: 0,
    power: 0,
    opponentCards: [],
    honorPool: HONOR_POOL,
    honorTokens: { player: 0, opponent: 0 },
    result: null,
    log: [],
  };
  shuffle(state, state.centerDeck);
  shuffle(state, state.deck);
  refillRow(state);
  addLog(state, { type: 'turn' });
  drawCards(state, HAND_SIZE);
  return state;
}

/** The always-available pile this card is on top of, if any. */
function pileOf(state: GameState, card: CardId): CardId[] | undefined {
  return Object.values(state.piles).find((pile) => pile.at(-1) === card);
}

/** Returns why an action is not allowed, or null if it is legal. */
export function whyIllegal(state: GameState, action: Action): string | null {
  if (state.result !== null) return 'the game is over';
  if (action.type === 'endTurn') return null;

  const { card } = action;
  if (action.type === 'playCard') return state.hand.includes(card) ? null : 'not in your hand';
  if (action.type === 'useConstruct') {
    if (!state.constructs.includes(card)) return 'not a Construct you control';
    if (state.usedConstructs.includes(card)) return 'already used this turn';
    return EFFECTS[definition(state, card).id] ? null : 'effect not built yet';
  }

  if (!state.row.includes(card) && pileOf(state, card) === undefined) return 'not available';
  const { cost } = definition(state, card);
  if (action.type === 'acquire') {
    if (cost === null || !('runes' in cost)) return 'cannot be acquired';
    return cost.runes <= state.runes ? null : 'not enough Runes';
  }
  if (cost === null || !('power' in cost)) return 'cannot be defeated';
  return cost.power <= state.power ? null : 'not enough Power';
}

export function legalActions(state: GameState): Action[] {
  const available = [
    ...state.row.filter((card) => card !== null),
    ...Object.values(state.piles).flatMap((pile) => pile.slice(-1)),
  ];
  const actions: Action[] = [
    ...state.hand.map((card) => ({ type: 'playCard' as const, card })),
    ...state.constructs.map((card) => ({ type: 'useConstruct' as const, card })),
    ...available.map((card) => ({ type: 'acquire' as const, card })),
    ...available.map((card) => ({ type: 'defeat' as const, card })),
    { type: 'endTurn' },
  ];
  return actions.filter((action) => whyIllegal(state, action) === null);
}

function resolveEffect(state: GameState, card: CardId): void {
  const effect = EFFECTS[definition(state, card).id];
  if (effect === undefined) {
    addLog(state, { type: 'notImplemented', card });
    return;
  }
  state.runes += effect.runes ?? 0;
  state.power += effect.power ?? 0;
  gainHonor(state, 'player', effect.honor ?? 0);
  drawCards(state, effect.draw ?? 0);
}

function playCard(state: GameState, card: CardId): void {
  removeFrom(state.hand, card);
  addLog(state, { type: 'play', side: 'player', card });
  if (definition(state, card).type === 'construct') {
    state.constructs.push(card);
  } else {
    state.played.push(card);
    resolveEffect(state, card);
  }
}

function buy(state: GameState, card: CardId): void {
  const { cost, rewardHonor, type } = definition(state, card);
  if (cost === null) throw new Error('Card has no cost');
  if ('runes' in cost) state.runes -= cost.runes;
  else state.power -= cost.power;
  addLog(state, { type: type === 'monster' ? 'defeat' : 'acquire', side: 'player', card });

  if (state.row.includes(card)) takeFromRow(state, card, 'player');
  else if (type !== 'monster') state.discard.push(pileOf(state, card)!.pop()!);
  // A Monster outside the row is the Cultist, which never leaves.

  if (type === 'monster') {
    gainHonor(state, 'player', rewardHonor ?? 0);
    resolveEffect(state, card);
  }
}

export function score(state: GameState, side: Side): number {
  const owned =
    side === 'opponent'
      ? state.opponentCards
      : [state.deck, state.hand, state.played, state.constructs, state.discard].flat();
  return owned.reduce(
    (total, card) => total + definition(state, card).honor,
    state.honorTokens[side],
  );
}

/** Ends the game if the pool is empty. The player needs more Honor, so a tie is a loss. */
function finishIfPoolEmpty(state: GameState): boolean {
  if (state.honorPool > 0) return false;
  const player = score(state, 'player');
  const opponent = score(state, 'opponent');
  const result: GameResult = {
    player,
    opponent,
    winner: player > opponent ? 'player' : 'opponent',
  };
  state.result = result;
  addLog(state, { type: 'end', result });
  return true;
}

function endTurn(state: GameState): void {
  state.discard.push(...state.played, ...state.hand);
  state.played = [];
  state.hand = [];
  state.usedConstructs = [];
  state.runes = 0;
  state.power = 0;
  drawCards(state, HAND_SIZE);

  if (finishIfPoolEmpty(state)) return;
  OPPONENTS[state.mode].takeTurn(state);
  if (finishIfPoolEmpty(state)) return;
  state.turn++;
  addLog(state, { type: 'turn' });
}

/** Returns the state after an action. The given state is not changed. */
export function applyAction(state: GameState, action: Action): GameState {
  const reason = whyIllegal(state, action);
  if (reason !== null) throw new Error(`Illegal action ${JSON.stringify(action)}: ${reason}`);

  const next = cloneState(state);
  switch (action.type) {
    case 'playCard':
      playCard(next, action.card);
      break;
    case 'useConstruct':
      next.usedConstructs.push(action.card);
      addLog(next, { type: 'use', side: 'player', card: action.card });
      resolveEffect(next, action.card);
      break;
    case 'acquire':
    case 'defeat':
      buy(next, action.card);
      break;
    case 'endTurn':
      endTurn(next);
      break;
  }
  return next;
}
