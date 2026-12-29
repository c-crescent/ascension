import { EFFECTS } from '../cards/effects.ts';
import { CARDS } from '../data/cards.generated.ts';
import { BASE_SETS } from '../data/sets.ts';
import type { SetId } from '../data/types.ts';
import { addLog } from './log.ts';
import { nemesisReveal } from './opponents.ts';
import { buy, buyable, controls, isMechanaConstruct, whyUnaffordable } from './moves.ts';
import { shuffle } from './rng.ts';
import { finishIfPoolEmpty } from './score.ts';
import type { Step } from './steps.ts';
import type { CardId, GameState, OpponentMode } from './state.ts';
import { cloneState, definition, HAND_SIZE, HONOR_POOL } from './state.ts';
import { choose, pick, playSteps, runSteps } from './steps.ts';
import { drawCards, gainHonor, refillRow, removeFrom } from './zones.ts';

export type Action =
  | { type: 'playCard' | 'acquire' | 'defeat'; card: CardId }
  /** ability: index in the card's list of abilities. */
  | { type: 'useConstruct'; card: CardId; ability: number }
  /** Answers GameState.pending. null means choosing nothing. */
  | { type: 'choose'; card: CardId | null }
  /** Answers a chooseOne step. option: index in its list of choices. */
  | { type: 'pick'; option: number }
  | { type: 'endTurn' };

export function newGame(
  seed: number,
  mode: OpponentMode = 'samael',
  honorPool = HONOR_POOL,
  sets: readonly SetId[] = BASE_SETS,
): GameState {
  const cards: string[] = [];
  const centerDeck: CardId[] = [];
  const deck: CardId[] = [];
  const piles: Record<string, CardId[]> = {};
  for (const card of CARDS) {
    if (!sets.includes(card.set)) continue;
    const zone =
      card.pile === 'center' ? centerDeck : card.pile === 'starter' ? deck : (piles[card.id] = []);
    for (let copy = 0; copy < card.copies; copy++) zone.push(cards.push(card.id) - 1);
  }

  const state: GameState = {
    mode,
    sets,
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
    trophies: [],
    runes: 0,
    mechanaRunes: 0,
    power: 0,
    used: [],
    constructDiscount: 0,
    lifeboundBonus: 0,
    lifeboundHonor: 0,
    monsterBonus: 0,
    allMechana: false,
    tookCard: false,
    rowMonstersDefeated: 0,
    extraTurns: 0,
    steps: [],
    fates: [],
    pending: null,
    opponentCards: [],
    opponentDiscard: [],
    honorPool,
    honorTokens: { player: 0, opponent: 0 },
    result: null,
    log: [],
  };
  shuffle(state, state.centerDeck);
  shuffle(state, state.deck);
  refillRow(state);
  addLog(state, { type: 'turn' });
  drawCards(state, HAND_SIZE);
  runSteps(state); // Fates in the first center row, which come after the first hand.
  return state;
}

/** Returns why an action is not allowed, or null if it is legal. */
export function whyIllegal(state: GameState, action: Action): string | null {
  if (state.result !== null) return 'the game is over';
  if (action.type === 'pick') {
    const step = state.pending?.step;
    return step?.do === 'chooseOne' && step.choices[action.option] ? null : 'there is no such choice';
  }
  if (action.type === 'choose') {
    if (state.pending === null) return 'there is nothing to choose';
    if (state.pending.step.do === 'chooseOne') return 'pick one of the choices';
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
    if ((ability.runes ?? 0) > state.runes) return 'not enough Runes';
    return ability.available?.(state, card) === false ? 'it would do nothing' : null;
  }

  if (!buyable(state).includes(card)) return 'not available';
  const isMonster = definition(state, card).type === 'monster';
  if (action.type === 'acquire' && isMonster) return 'cannot be acquired';
  if (action.type === 'defeat' && !isMonster) return 'cannot be defeated';
  return whyUnaffordable(state, card);
}

export function legalActions(state: GameState): Action[] {
  if (state.pending !== null) {
    const { step } = state.pending;
    if (step.do === 'chooseOne') return step.choices.map((_choice, option) => ({ type: 'pick', option }));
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
  const { type, faction } = definition(state, card);

  if (type === 'construct') {
    state.constructs.push(card);
    if (isMechanaConstruct(state, card)) {
      for (const burrower of controls(state, 'burrower-mark-ii')) {
        if (state.used.includes(`${burrower}:trigger`)) continue;
        state.used.push(`${burrower}:trigger`);
        state.steps.push({ do: 'gain', draw: 1 });
      }
      for (const altar of controls(state, 'socket-altar')) {
        if (state.used.includes(`${altar}:trigger`)) continue;
        state.used.push(`${altar}:trigger`);
        state.steps.push({ do: 'gain', runes: 2 });
      }
    }
    return;
  }

  state.played.push(card);
  if (faction === 'lifebound') {
    state.power += state.lifeboundBonus;
    state.lifeboundBonus = 0;
    gainHonor(state, 'player', state.lifeboundHonor);
  }
  state.steps.push(...playSteps(state, card, card));
}

function useConstruct(state: GameState, card: CardId, index: number): void {
  const ability = EFFECTS[definition(state, card).id]!.abilities![index]!;
  state.used.push(`${card}:${index}`);
  addLog(state, { type: 'use', side: 'player', card });
  state.runes -= ability.runes ?? 0;
  state.steps.push(...ability.steps(state, card, []));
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
  state.lifeboundHonor = 0;
  state.monsterBonus = 0;
  state.allMechana = false;
  state.rowMonstersDefeated = 0;
  drawCards(state, HAND_SIZE);

  if (finishIfPoolEmpty(state)) return;
  if (!state.tookCard) {
    for (const card of controls(state, 'dharthas-retreat')) {
      const draw: Step = { do: 'gain', draw: 2 };
      state.steps.push({ do: 'chooseOne', card, choices: [{ label: 'Draw 2 cards', steps: [draw] }, { label: "Don't draw", steps: [] }] });
    }
  }
  state.tookCard = false;
  if (state.extraTurns > 0) {
    state.extraTurns--;
    addLog(state, { type: 'extraTurn' });
  } else {
    state.steps.push({ do: 'opponentTurn' });
  }
  state.steps.push({ do: 'startTurn' });
}

/**
 * The position in the middle of an action, when the Nemesis has shown its trigger card but not
 * acted on it. Null if that does not happen. Only for showing the turn; the game never needs it.
 */
export function positionAtTrigger(state: GameState, action: Action): GameState | null {
  if (state.mode === 'samael' || whyIllegal(state, action) !== null) return null;
  const next = cloneState(state);
  start(next, action);
  runSteps(next, 'opponentTurn');
  if (next.pending !== null || next.steps[0]?.do !== 'opponentTurn' || nemesisReveal(next) === undefined) return null;
  next.steps = [];
  next.fates = [];
  return next;
}

/**
 * The position in the middle of an action when the first Fate that moves other cards is about to
 * happen, and the card whose Fate it is. Null if there is none. Only for showing it.
 */
export function positionAtFate(state: GameState, action: Action): { state: GameState; card: CardId } | null {
  if (whyIllegal(state, action) !== null) return null;
  const next = cloneState(state);
  start(next, action);
  runSteps(next, 'banishNeighbor');
  const step = next.steps[0];
  if (next.pending !== null || step?.do !== 'banishNeighbor') return null;
  next.steps = [];
  next.fates = [];
  return { state: next, card: step.by };
}

/** Returns the state after an action. The given state is not changed. */
export function applyAction(state: GameState, action: Action): GameState {
  const reason = whyIllegal(state, action);
  if (reason !== null) throw new Error(`Illegal action ${JSON.stringify(action)}: ${reason}`);

  const next = cloneState(state);
  start(next, action);
  runSteps(next);
  return next;
}

/** Does the first part of an action. The steps it leaves are still to run. */
function start(next: GameState, action: Action): void {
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
    case 'pick':
      pick(next, action.option);
      break;
  }
}
