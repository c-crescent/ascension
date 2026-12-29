import { EFFECTS, HELPERS } from '../cards/effects.ts';
import { CARDS } from '../data/cards.generated.ts';
import { BASE_SETS, SETS } from '../data/sets.ts';
import type { CardDef, SetId } from '../data/types.ts';
import { addLog, logEventEffect } from './log.ts';
import { nemesisReveal } from './opponents.ts';
import { banishTrophy, buy, buyable, controls, isLifebound, isMechanaAnyway, isMechanaConstruct, trophyOf, unite, useTrigger, whyUnaffordable } from './moves.ts';
import { shuffle } from './rng.ts';
import { finishIfPoolEmpty } from './score.ts';
import type { Step } from './steps.ts';
import type { CardId, GameState, OpponentMode } from './state.ts';
import { cloneState, definition, freshTurn, HAND_SIZE, HONOR_POOL, printing } from './state.ts';
import { choose, pick, playSteps, runSteps } from './steps.ts';
import { currentEvent, drawCards, gainHonor, refillRow, removeFrom } from './zones.ts';

export type Action =
  | { type: 'playCard' | 'acquire' | 'defeat'; card: CardId }
  /** ability: index in the card's list of abilities. */
  | { type: 'useConstruct'; card: CardId; ability: number }
  /** Banishes a Trophy for its effect, or uses a Hero's effect that can wait until later in the turn. */
  | { type: 'useCard'; card: CardId }
  /** Answers GameState.pending. null means choosing nothing. */
  | { type: 'choose'; card: CardId | null }
  /** Answers a chooseOne step. option: index in its list of choices. */
  | { type: 'pick'; option: number }
  | { type: 'endTurn' };

const inOtherSet = ({ id, set }: CardDef, sets: readonly SetId[]) =>
  CARDS.some((other) => other.id === id && other.set !== set && sets.includes(other.set));

export function newGame(
  seed: number,
  mode: OpponentMode = 'samael',
  honorPool = HONOR_POOL,
  sets: readonly SetId[] = BASE_SETS,
  hasEventPile = false,
): GameState {
  const cards: string[] = [];
  const centerDeck: CardId[] = [];
  const deck: CardId[] = [];
  const piles: Record<string, CardId[]> = {};
  const eventPile: CardId[] | null = hasEventPile ? [] : null;
  const gemPile: CardId[] = [];
  const originals = sets.filter((id) => !SETS.find((set) => set.id === id)?.reprints).length;
  for (const card of CARDS) {
    // A card in two of the sets is dealt once, with the copies of the set that is not a reprint.
    // The starter cards and basic piles are the same in every set, so Fourth Edition's are always used.
    const isBasic = BASE_SETS.includes(card.set) && card.pile !== 'center';
    if (!(isBasic || sets.includes(card.set)) || (printing(card.id, sets) === card && inOtherSet(card, sets))) continue;
    if (card.pile === 'newEvent' && !hasEventPile) continue;
    const zones = { center: centerDeck, newEvent: centerDeck, starter: deck, gems: gemPile, always: card.pile === 'always' ? (piles[card.id] = []) : [] };
    const zone = eventPile && card.pile === 'center' && card.type === 'event' ? eventPile : zones[card.pile];
    const copies = card.copies * (card.pile === 'newEvent' ? originals : 1);
    for (let copy = 0; copy < copies; copy++) zone.push(cards.push(card.id) - 1);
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
    event: null,
    eventPile,
    spentEvents: [],
    gemPile,
    gems: [],
    spentGems: [],
    piles,
    box: [],
    deck,
    hand: [],
    played: [],
    constructs: [],
    under: {},
    discard: [],
    trophies: [],
    wishes: {},
    ...freshTurn(),
    tookCard: false,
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
  if (eventPile) shuffle(state, eventPile);
  if (gemPile.length > 0) shuffle(state, gemPile);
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

  if (action.type === 'useCard') {
    if (state.traders.includes(card)) return state.runes > 0 ? null : 'not enough Runes';
    if (state.gems.includes(card)) return null;
    if (!state.trophies.includes(card)) return 'not a card you can use';
    const trophy = trophyOf(state, card);
    if (state.used.includes(`${card}:trophy`)) return 'already used this turn';
    return trophy && trophy.available?.(state, card) !== false ? null : 'it would do nothing';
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
    ...[...state.gems, ...state.trophies, ...new Set(state.traders)].map((card) => ({ type: 'useCard' as const, card })),
    ...available.map((card) => ({ type: 'acquire' as const, card })),
    ...available.map((card) => ({ type: 'defeat' as const, card })),
    { type: 'endTurn' },
  ];
  return actions.filter((action) => whyIllegal(state, action) === null);
}

/** What Constructs do, once a turn each, when the player plays a Mechana Construct. */
const ON_MECHANA: readonly (readonly [id: string, step: Step])[] = [
  ['burrower-mark-ii', { do: 'gain', draw: 1 }],
  ['socket-altar', { do: 'gain', runes: 2 }],
  ['synchronizer', { do: 'gain', runes: 1 }],
  ['weapon-303v', { do: 'gain', power: 3 }],
  ['personal-wormhole', { do: 'banish', from: 'handOrDiscard', optional: true }],
  ['astrolabe-trx', { do: 'gain', honor: 1 }],
  ['driller-mark-iv', { do: 'gain', gems: 1 }],
  ['repurposer', { do: 'constructToHand' }],
];

/** Cards that may come back from the discard pile then. */
const RETURNS_ON_MECHANA: readonly string[] = ['p-r-i-m-e', 'recyclicrab'];

function playCard(state: GameState, card: CardId): void {
  removeFrom(state.hand, card);
  addLog(state, { type: 'play', side: 'player', card });
  const { id, type } = definition(state, card);

  if (type === 'construct') {
    state.constructs.push(card);
    if (isMechanaConstruct(state, card)) {
      if (!isMechanaAnyway(state, card)) logEventEffect(state, 'hedron-rising', card);
      for (const [id, step] of ON_MECHANA) {
        // It would do nothing yet, so it can wait for a later one.
        if (step.do === 'constructToHand' && !state.discard.some((other) => definition(state, other).type === 'construct')) continue;
        for (const other of controls(state, id)) if (useTrigger(state, other)) state.steps.push(step);
      }
      for (const other of state.discard) {
        if (RETURNS_ON_MECHANA.includes(definition(state, other).id)) state.steps.push({ do: 'returnPrime', card: other });
      }
    }
    return;
  }

  state.played.push(card);
  if (currentEvent(state) === 'ogo-rising' && !state.used.includes('event:ogo-rising')) {
    state.used.push('event:ogo-rising');
    if (!isLifebound(state, card)) logEventEffect(state, 'ogo-rising', card);
    state.alsoLifebound.push(card);
  }
  if (isLifebound(state, card)) {
    unite(state);
    gainHonor(state, 'player', state.lifeboundHonor);
    state.runes += controls(state, 'the-world-tree').length;
  }
  if (HELPERS.includes(id)) {
    gainHonor(state, 'player', state.helperHonor);
    state.helperHonor = 0;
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

function useCard(state: GameState, card: CardId): void {
  if (state.traders.includes(card)) {
    removeFrom(state.traders, card);
    addLog(state, { type: 'use', side: 'player', card });
    const amounts = Array.from({ length: Math.min(4, state.runes) }, (_, index) => index + 1);
    state.steps.push({
      do: 'chooseOne',
      card,
      about: 'spend',
      choices: amounts.map((runes) => ({ label: String(runes), steps: [{ do: 'spend', runes }] })),
    });
    return;
  }
  if (state.gems.includes(card)) {
    removeFrom(state.gems, card);
    state.spentGems.push(card);
    addLog(state, { type: 'useGem', card });
    state.steps.push(...playSteps(state, card, card));
    return;
  }
  const { steps, stays } = trophyOf(state, card)!;
  if (stays) {
    state.used.push(`${card}:trophy`);
    addLog(state, { type: 'use', side: 'player', card });
  } else {
    banishTrophy(state, card);
  }
  state.steps.push(...steps(state, card, []));
}

function endTurn(state: GameState): void {
  state.discard.push(...state.played, ...state.hand);
  state.played = [];
  state.hand = [];
  state.spentGems.push(...state.gems);
  state.gems = [];
  Object.assign(state, freshTurn());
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
    case 'useCard':
      useCard(next, action.card);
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
