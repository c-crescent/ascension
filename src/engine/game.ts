import { EFFECTS } from '../cards/effects.ts';
import { CARDS } from '../data/cards.generated.ts';
import { addLog } from './log.ts';
import {
  acquireCard,
  buyable,
  controls,
  defeatCard,
  isMechanaConstruct,
  runePrice,
  spendableRunes,
} from './moves.ts';
import { OPPONENTS } from './opponents.ts';
import { shuffle } from './rng.ts';
import type { CardId, GameResult, GameState, OpponentMode, Side } from './state.ts';
import { cloneState, definition, HAND_SIZE, HONOR_POOL } from './state.ts';
import { choose, runSteps } from './steps.ts';
import { drawCards, refillRow, removeFrom } from './zones.ts';

export type Action =
  | { type: 'playCard' | 'acquire' | 'defeat'; card: CardId }
  /** ability: index in the card's list of abilities. */
  | { type: 'useConstruct'; card: CardId; ability: number }
  /** Answers GameState.pending. null means choosing nothing. */
  | { type: 'choose'; card: CardId | null }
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
    runes: 0,
    mechanaRunes: 0,
    power: 0,
    used: [],
    constructDiscount: 0,
    lifeboundBonus: 0,
    rowMonstersDefeated: 0,
    extraTurns: 0,
    steps: [],
    pending: null,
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

/** Returns why an action is not allowed, or null if it is legal. */
export function whyIllegal(state: GameState, action: Action): string | null {
  if (state.result !== null) return 'the game is over';
  if (action.type === 'choose') {
    if (state.pending === null) return 'there is nothing to choose';
    if (action.card === null) return state.pending.optional ? null : 'you must choose a card';
    return state.pending.options.includes(action.card) ? null : 'not one of the options';
  }
  if (state.pending !== null) return 'a choice comes first';
  if (action.type === 'endTurn') return null;

  const { card } = action;
  if (action.type === 'playCard') return state.hand.includes(card) ? null : 'not in your hand';
  if (action.type === 'useConstruct') {
    if (!state.constructs.includes(card)) return 'not a Construct you control';
    const ability = EFFECTS[definition(state, card).id]?.abilities?.[action.ability];
    if (ability === undefined) return 'no such ability';
    if (state.used.includes(`${card}:${action.ability}`)) return 'already used this turn';
    if (ability.available && !ability.available(state)) return 'its condition is not met';
    return (ability.runes ?? 0) <= state.runes ? null : 'not enough Runes';
  }

  if (!buyable(state).includes(card)) return 'not available';
  const { cost } = definition(state, card);
  if (action.type === 'acquire') {
    if (cost === null || !('runes' in cost)) return 'cannot be acquired';
    return runePrice(state, card) <= spendableRunes(state, card) ? null : 'not enough Runes';
  }
  if (cost === null || !('power' in cost)) return 'cannot be defeated';
  return cost.power <= state.power ? null : 'not enough Power';
}

export function legalActions(state: GameState): Action[] {
  if (state.pending !== null) {
    const choices: Action[] = state.pending.options.map((card) => ({ type: 'choose', card }));
    return state.pending.optional ? [...choices, { type: 'choose', card: null }] : choices;
  }
  const available = buyable(state);
  const actions: Action[] = [
    ...state.hand.map((card) => ({ type: 'playCard' as const, card })),
    ...state.constructs.flatMap((card) =>
      (EFFECTS[definition(state, card).id]?.abilities ?? []).map((_ability, ability) => ({
        type: 'useConstruct' as const,
        card,
        ability,
      })),
    ),
    ...available.map((card) => ({ type: 'acquire' as const, card })),
    ...available.map((card) => ({ type: 'defeat' as const, card })),
    { type: 'endTurn' },
  ];
  return actions.filter((action) => whyIllegal(state, action) === null);
}

function playCard(state: GameState, card: CardId): void {
  removeFrom(state.hand, card);
  addLog(state, { type: 'play', side: 'player', card });
  const { id, type, faction } = definition(state, card);

  if (type === 'construct') {
    state.constructs.push(card);
    if (isMechanaConstruct(state, card)) {
      for (const burrower of controls(state, 'burrower-mark-ii')) {
        if (state.used.includes(`${burrower}:trigger`)) continue;
        state.used.push(`${burrower}:trigger`);
        state.steps.push({ do: 'gain', draw: 1 });
      }
    }
    return;
  }

  state.played.push(card);
  if (faction === 'lifebound') {
    state.power += state.lifeboundBonus;
    state.lifeboundBonus = 0;
  }
  state.steps.push(...(EFFECTS[id]?.steps?.(state, card) ?? []));
}

function useConstruct(state: GameState, card: CardId, index: number): void {
  const ability = EFFECTS[definition(state, card).id]!.abilities![index]!;
  state.used.push(`${card}:${index}`);
  addLog(state, { type: 'use', side: 'player', card });
  state.runes -= ability.runes ?? 0;
  state.steps.push(...ability.steps(state, card));
}

function buy(state: GameState, card: CardId): void {
  const { cost } = definition(state, card);
  if (cost === null) throw new Error('Card has no cost');
  if ('power' in cost) {
    state.power -= cost.power;
    defeatCard(state, card);
    return;
  }
  const price = runePrice(state, card);
  // Spend the limited Runes first, so the flexible ones are kept.
  const limited = isMechanaConstruct(state, card) ? Math.min(price, state.mechanaRunes) : 0;
  state.mechanaRunes -= limited;
  state.runes -= price - limited;
  acquireCard(state, card, 'discard');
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
  state.runes = 0;
  state.mechanaRunes = 0;
  state.power = 0;
  state.used = [];
  state.constructDiscount = 0;
  state.lifeboundBonus = 0;
  state.rowMonstersDefeated = 0;
  drawCards(state, HAND_SIZE);

  if (finishIfPoolEmpty(state)) return;
  if (state.extraTurns > 0) {
    state.extraTurns--;
    addLog(state, { type: 'extraTurn' });
  } else {
    OPPONENTS[state.mode].takeTurn(state);
    if (finishIfPoolEmpty(state)) return;
  }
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
      useConstruct(next, action.card, action.ability);
      break;
    case 'acquire':
    case 'defeat':
      buy(next, action.card);
      break;
    case 'endTurn':
      endTurn(next);
      break;
    case 'choose':
      choose(next, action.card);
      break;
  }
  runSteps(next);
  return next;
}
