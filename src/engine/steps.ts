import { EFFECTS } from '../cards/effects.ts';
import type { CardType } from '../data/types.ts';
import { addLog } from './log.ts';
import {
  acquireCard,
  banishCard,
  buy,
  buyable,
  canBanish,
  defeatCard,
  isMechanaConstruct,
  moveDefeated,
  neighborsOf,
  whyUnaffordable,
} from './moves.ts';
import { OPPONENTS, opponentTakes } from './opponents.ts';
import { finishIfPoolEmpty } from './score.ts';
import type { CardId, GameState } from './state.ts';
import { definition } from './state.ts';
import { drawCards, fillDeck, gainHonor, removeFrom } from './zones.ts';

/**
 * One piece of a card effect. Steps are plain data, so a game can be saved while an effect
 * is waiting for the player. GameState.steps holds the ones still to do, next one first.
 */
export type Step = {
  /** Set on a step that is part of a Fate: the card whose Fate it is. */
  fateOf?: CardId;
} & (
  | { do: 'gain'; runes?: number; mechanaRunes?: number; power?: number; honor?: number; draw?: number }
  | { do: 'discount'; runes: number }
  /** power: once, for the next Lifebound Hero. honor: for every one from now on. */
  | { do: 'waitForLifebound'; power?: number; honor?: number }
  | { do: 'waitForMonster'; honor: number }
  | { do: 'allMechana' }
  /** Takes Honor tokens from an opponent who has more than the player. */
  | { do: 'steal'; amount: number }
  | { do: 'extraTurn'; banish: CardId }
  | {
      do: 'banish';
      from: 'hand' | 'handOrDiscard' | 'discard' | 'row';
      optional: boolean;
      /** Only these cards. */
      among?: readonly CardId[];
      /** Follows if a card is banished. */
      then?: readonly Step[];
      /** Honor if the banished card is a Monster. */
      monsterHonor?: number;
    }
  | { do: 'discardToDraw'; draw: number }
  | {
      do: 'takeFree';
      types: readonly CardType[];
      /** Only this card, by definition ID. */
      only?: string;
      maxCost?: number;
      from: 'row' | 'rowOrPiles' | 'piles';
      to: 'discard' | 'deckTop' | 'hand';
      optional: boolean;
    }
  | { do: 'copyHero'; source: CardId }
  /** Pays for a card in the Void, as though it were in the center row. */
  | { do: 'buyFromVoid'; type: CardType; mechana?: true; to?: 'centerBottom'; optional: boolean }
  /** Rocket Courier or Stone Circle offers to move a card that was just acquired. */
  | { do: 'moveAcquired'; card: CardId; by: CardId; to: 'hand' | 'deckTop' }
  | { do: 'moveDefeated'; card: CardId; to: 'discard' | 'centerBottom' }
  | { do: 'discardConstruct'; card: CardId }
  | { do: 'constructToHand' }
  /** Great-Omen Raven. The deck is filled first, so there is something to name. */
  | { do: 'fillDeck' }
  | { do: 'nameCard'; honor: number }
  /** A choice between things that are not cards. card: the one that asks. */
  | { do: 'chooseOne'; card: CardId; choices: readonly { label: string; steps: readonly Step[] }[] }
  /** What a card does on entering the center row. */
  | { do: 'fate'; card: CardId }
  | { do: 'banishNeighbor'; card: CardId; by: CardId }
  /** The rest of ending a turn. The Nemesis can stop in between to have a tie broken. */
  | { do: 'opponentTurn' }
  | { do: 'breakTie'; cards: readonly CardId[] }
  | { do: 'startTurn' }
);

export interface PendingChoice {
  step: Step;
  /** Empty for chooseOne, which has its own list. */
  options: readonly CardId[];
  /** The player may choose nothing. */
  optional: boolean;
}

function costOf(state: GameState, card: CardId): number {
  const { cost } = definition(state, card);
  if (cost === null) return 0;
  return 'runes' in cost ? cost.runes : cost.power;
}

/** Cards the player can pick for a step, or null if the step needs no choice. */
function optionsFor(state: GameState, step: Step): CardId[] | null {
  switch (step.do) {
    case 'banish': {
      if (step.from === 'hand') return [...state.hand];
      if (step.from === 'discard') return [...state.discard];
      if (step.from === 'handOrDiscard') return [...state.hand, ...state.discard];
      return state.row
        .filter((card) => card !== null)
        .filter((card) => canBanish(state, card) && (step.among?.includes(card) ?? true));
    }
    case 'discardToDraw':
      return [...state.hand];
    case 'takeFree': {
      const cards = buyable(state).filter(
        (card) => step.from === 'rowOrPiles' || state.row.includes(card) === (step.from === 'row'),
      );
      return cards.filter(
        (card) =>
          step.types.includes(definition(state, card).type) &&
          (step.only === undefined || definition(state, card).id === step.only) &&
          costOf(state, card) <= (step.maxCost ?? Infinity),
      );
    }
    case 'copyHero':
      return state.played.filter((card) => definition(state, card).id !== 'two-fold-askara');
    case 'buyFromVoid':
      return state.void.filter(
        (card) =>
          definition(state, card).type === step.type &&
          (!step.mechana || isMechanaConstruct(state, card)) &&
          whyUnaffordable(state, card) === null,
      );
    case 'moveAcquired':
      return [step.card];
    case 'constructToHand':
      return state.discard.filter((card) => definition(state, card).type === 'construct');
    case 'nameCard': {
      // One of each card, sorted by physical card, so the order in the deck stays secret.
      const first = new Map<string, CardId>();
      for (const card of state.deck.toSorted((a, b) => a - b)) {
        const { id } = definition(state, card);
        if (!first.has(id)) first.set(id, card);
      }
      return [...first.values()];
    }
    case 'chooseOne':
      return [];
    case 'breakTie':
      return [...step.cards];
    default:
      return null;
  }
}

function isOptional(step: Step): boolean {
  return step.do === 'moveAcquired' || step.do === 'constructToHand' || ('optional' in step && step.optional);
}

function runStep(state: GameState, step: Step): void {
  switch (step.do) {
    case 'gain':
      state.runes += step.runes ?? 0;
      state.mechanaRunes += step.mechanaRunes ?? 0;
      state.power += step.power ?? 0;
      gainHonor(state, 'player', step.honor ?? 0);
      drawCards(state, step.draw ?? 0);
      break;
    case 'discount':
      state.constructDiscount += step.runes;
      break;
    case 'waitForLifebound':
      state.lifeboundBonus += step.power ?? 0;
      state.lifeboundHonor += step.honor ?? 0;
      break;
    case 'waitForMonster':
      state.monsterBonus += step.honor;
      break;
    case 'allMechana':
      state.allMechana = true;
      break;
    case 'steal': {
      const { player, opponent } = state.honorTokens;
      if (opponent <= player) break;
      const amount = Math.min(step.amount, opponent);
      state.honorTokens = { player: player + amount, opponent: opponent - amount };
      addLog(state, { type: 'steal', side: 'player', amount });
      break;
    }
    case 'moveDefeated':
      moveDefeated(state, step.card, step.to);
      break;
    case 'discardConstruct':
      removeFrom(state.constructs, step.card);
      state.discard.push(step.card);
      // It is a new card if it comes back this turn.
      state.used = state.used.filter((entry) => !entry.startsWith(`${step.card}:`));
      addLog(state, { type: 'discard', card: step.card });
      break;
    case 'fillDeck':
      fillDeck(state);
      break;
    case 'fate':
      startFate(state, step.card);
      break;
    case 'banishNeighbor':
      if (state.row.includes(step.card) && canBanish(state, step.card)) banishCard(state, step.card, step.by);
      break;
    case 'extraTurn':
      banishCard(state, step.banish);
      state.extraTurns++;
      break;
    case 'opponentTurn':
      OPPONENTS[state.mode].takeTurn(state);
      break;
    case 'startTurn':
      if (finishIfPoolEmpty(state)) break;
      state.turn++;
      // Fates on the opponent's turn were not part of this one.
      state.used = [];
      state.tookCard = false;
      addLog(state, { type: 'turn' });
      break;
    default:
      throw new Error(`Step ${step.do} needs a choice`);
  }
}

function runChosen(state: GameState, step: Step, card: CardId): void {
  switch (step.do) {
    case 'banish': {
      const isMonster = definition(state, card).type === 'monster';
      banishCard(state, card);
      if (isMonster) gainHonor(state, 'player', step.monsterHonor ?? 0);
      state.steps.unshift(...(step.then ?? []));
      break;
    }
    case 'buyFromVoid':
      buy(state, card, step.to);
      break;
    case 'constructToHand':
      removeFrom(state.discard, card);
      state.hand.push(card);
      addLog(state, { type: 'toHand', card });
      break;
    case 'nameCard': {
      addLog(state, { type: 'name', card });
      const top = state.deck.pop()!;
      state.hand.push(top);
      addLog(state, { type: 'reveal', card: top });
      if (state.cards[top] === state.cards[card]) gainHonor(state, 'player', step.honor);
      break;
    }
    case 'discardToDraw':
      removeFrom(state.hand, card);
      state.discard.push(card);
      addLog(state, { type: 'discard', card });
      state.steps.unshift({ do: 'gain', draw: step.draw });
      break;
    case 'takeFree':
      if (definition(state, card).type === 'monster') defeatCard(state, card);
      else acquireCard(state, card, step.to);
      break;
    case 'copyHero': {
      addLog(state, { type: 'copy', card });
      state.steps.unshift(...playSteps(state, card, step.source));
      break;
    }
    case 'moveAcquired':
      removeFrom(state.discard, card);
      (step.to === 'hand' ? state.hand : state.deck).push(card);
      state.used.push(`${step.by}:trigger`);
      addLog(state, { type: step.to === 'hand' ? 'toHand' : 'toDeck', card });
      break;
    case 'breakTie':
      opponentTakes(state, card);
      break;
    default:
      throw new Error(`Step ${step.do} takes no choice`);
  }
}

/** What a card does when played or copied. A Monster played as a Hero gives its cost in Power. */
export function playSteps(state: GameState, card: CardId, source: CardId): Step[] {
  const { id, type } = definition(state, card);
  if (type === 'monster') return [{ do: 'gain', power: costOf(state, card) }];
  return EFFECTS[id]?.steps?.(state, source, []) ?? [];
}

function startFate(state: GameState, card: CardId): void {
  const { id } = definition(state, card);
  if (id === 'ravenous-gorph') {
    // Otherwise two of them could banish each other forever.
    if (state.used.includes(`${card}:fate`)) return;
    state.used.push(`${card}:fate`);
  }
  addLog(state, { type: 'fate', card });
  const steps = EFFECTS[id]?.fate?.(state, card, neighborsOf(state, card)) ?? [];
  state.steps.unshift(...steps.map((step): Step => ({ ...step, fateOf: card })));
}

/**
 * Fates wait until the current action is finished: a reward first, or the opponent's whole turn.
 * Those that a Fate itself reveals come before the rest of that Fate and before later ones.
 */
function fatesAreDue(state: GameState): boolean {
  const next = state.steps[0]?.do;
  return next === undefined || next === 'startTurn' || next === 'fate' || next === 'banishNeighbor';
}

/** Queues the free Construct effects earned but not yet given this turn. */
function queueEveryTurnEffects(state: GameState): void {
  if (state.result !== null) return;
  for (const card of state.constructs) {
    let gave = false;
    EFFECTS[definition(state, card).id]?.everyTurn?.forEach(({ gain, times }, index) => {
      const key = `${card}:every${index}`;
      const given = state.used.filter((entry) => entry === key).length;
      for (let left = (times?.(state) ?? 1) - given; left > 0; left--) {
        state.used.push(key);
        state.steps.push({ do: 'gain', ...gain });
        gave = true;
      }
    });
    if (gave) addLog(state, { type: 'use', side: 'player', card });
  }
}

/**
 * Runs steps until none are left or the player has to choose. Impossible steps are skipped.
 * Free Construct effects wait until the current effect is finished.
 * until: stops before this step, if it comes up.
 */
export function runSteps(state: GameState, until?: Step['do']): void {
  while (state.pending === null) {
    if (state.fates.length > 0 && fatesAreDue(state)) {
      state.steps.unshift(...state.fates.map((card): Step => ({ do: 'fate', card })));
      state.fates = [];
    }
    if (until !== undefined && state.steps[0]?.do === until) return;
    if (state.steps.length === 0) queueEveryTurnEffects(state);
    const step = state.steps.shift();
    if (step === undefined) return;
    const options = optionsFor(state, step);
    if (options === null) runStep(state, step);
    else if (options.length > 0 || step.do === 'chooseOne') state.pending = { step, options, optional: isOptional(step) };
  }
}

export function choose(state: GameState, card: CardId | null): void {
  const { step } = state.pending!;
  state.pending = null;
  if (card !== null) runChosen(state, step, card);
}

export function pick(state: GameState, option: number): void {
  const { step } = state.pending!;
  if (step.do !== 'chooseOne') throw new Error(`Step ${step.do} has no list of choices`);
  state.pending = null;
  state.steps.unshift(...step.choices[option]!.steps);
}
