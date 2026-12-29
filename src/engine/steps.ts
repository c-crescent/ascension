import { EFFECTS } from '../cards/effects.ts';
import type { CardType } from '../data/types.ts';
import { addLog } from './log.ts';
import { acquireCard, banishCard, buyable, defeatCard } from './moves.ts';
import { OPPONENTS, opponentTakes } from './opponents.ts';
import { finishIfPoolEmpty } from './score.ts';
import type { CardId, GameState } from './state.ts';
import { definition } from './state.ts';
import { drawCards, gainHonor, removeFrom } from './zones.ts';

/**
 * One piece of a card effect. Steps are plain data, so a game can be saved while an effect
 * is waiting for the player. GameState.steps holds the ones still to do, next one first.
 */
export type Step =
  | { do: 'gain'; runes?: number; mechanaRunes?: number; power?: number; honor?: number; draw?: number }
  | { do: 'discount'; runes: number }
  | { do: 'waitForLifebound'; power: number }
  | { do: 'extraTurn'; banish: CardId }
  | { do: 'banish'; from: 'hand' | 'handOrDiscard' | 'discard' | 'row'; optional: boolean }
  | { do: 'discardToDraw'; draw: number }
  | {
      do: 'takeFree';
      types: readonly CardType[];
      maxCost?: number;
      from: 'row' | 'rowOrPiles';
      to: 'discard' | 'deckTop';
      optional: boolean;
    }
  | { do: 'copyHero'; source: CardId }
  | { do: 'acquiredToHand'; card: CardId; rocketCourier: CardId }
  /** The rest of ending a turn. The Nemesis can stop in between to have a tie broken. */
  | { do: 'opponentTurn' }
  | { do: 'breakTie'; cards: readonly CardId[] }
  | { do: 'startTurn' };

export interface PendingChoice {
  step: Step;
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
      return state.row.filter(
        (card) => card !== null && !EFFECTS[definition(state, card).id]?.unbanishable,
      ) as CardId[];
    }
    case 'discardToDraw':
      return [...state.hand];
    case 'takeFree': {
      const cards = step.from === 'row' ? state.row.filter((card) => card !== null) : buyable(state);
      return cards.filter(
        (card) =>
          step.types.includes(definition(state, card).type) &&
          costOf(state, card) <= (step.maxCost ?? Infinity),
      );
    }
    case 'copyHero':
      return state.played.filter((card) => definition(state, card).id !== 'two-fold-askara');
    case 'acquiredToHand':
      return [step.card];
    case 'breakTie':
      return [...step.cards];
    default:
      return null;
  }
}

function isOptional(step: Step): boolean {
  return step.do === 'acquiredToHand' || ('optional' in step && step.optional);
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
      state.lifeboundBonus += step.power;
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
      addLog(state, { type: 'turn' });
      break;
    default:
      throw new Error(`Step ${step.do} needs a choice`);
  }
}

function runChosen(state: GameState, step: Step, card: CardId): void {
  switch (step.do) {
    case 'banish':
      banishCard(state, card);
      break;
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
      const effect = EFFECTS[definition(state, card).id];
      state.steps.unshift(...(effect?.steps?.(state, step.source) ?? []));
      break;
    }
    case 'acquiredToHand':
      removeFrom(state.discard, card);
      state.hand.push(card);
      state.used.push(`${step.rocketCourier}:trigger`);
      addLog(state, { type: 'toHand', card });
      break;
    case 'breakTie':
      opponentTakes(state, card);
      break;
    default:
      throw new Error(`Step ${step.do} takes no choice`);
  }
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
 */
export function runSteps(state: GameState): void {
  while (state.pending === null) {
    if (state.steps.length === 0) queueEveryTurnEffects(state);
    const step = state.steps.shift();
    if (step === undefined) return;
    const options = optionsFor(state, step);
    if (options === null) runStep(state, step);
    else if (options.length > 0) state.pending = { step, options, optional: isOptional(step) };
  }
}

export function choose(state: GameState, card: CardId | null): void {
  const { step } = state.pending!;
  state.pending = null;
  if (card !== null) runChosen(state, step, card);
}
