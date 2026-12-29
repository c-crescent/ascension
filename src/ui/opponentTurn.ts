import type { Action } from '../engine/game.ts';
import { positionAtFate, positionAtTrigger } from '../engine/game.ts';
import type { CardId, GameState } from '../engine/state.ts';
import type { Session } from '../session.ts';
import type { Reveal } from './text.ts';
import { describeReveal } from './text.ts';

/** One position in the showing of a move that has several parts, such as the opponent's turn. */
export interface Frame {
  state: GameState;
  /** What led here from the frame before, to animate it. Null to change at once. */
  action: Action | null;
  /** How long to stay, in milliseconds, once everything has stopped moving. */
  wait: number;
  /** The trigger card, shown large with what it does. */
  reveal?: Reveal;
  /** The card whose Fate is about to happen. */
  fate?: CardId;
}

/** Long enough to read the trigger card's two or three lines. */
const READ = 3000;
const PAUSE = 500;
/** Long enough to see which card's Fate it is. */
const FATE = 1000;
/** What happens after a stop is not the end of the player's turn. */
const CONTINUE: Action = { type: 'choose', card: null };

/**
 * What an action leads to, with a stop at the Nemesis's trigger card if it acts, and at a Fate that
 * banishes cards by itself. Samael's turn needs no stop.
 */
export function opponentFrames(before: GameState, after: GameState, action: Action = { type: 'endTurn' }): Frame[] {
  const wait = after.pending ? 2 * PAUSE : PAUSE;
  const trigger = positionAtTrigger(before, action);
  if (trigger === null) return fateFrames(before, after, action, action, wait);
  return [
    { state: trigger, action, wait: 0 },
    { state: trigger, action: null, wait: READ, reveal: describeReveal(trigger, after) },
    ...fateFrames(before, after, action, CONTINUE, wait),
  ];
}

/** The end of an action, with a stop before a Fate that banishes cards by itself. */
function fateFrames(before: GameState, after: GameState, action: Action, shownAs: Action, wait: number): Frame[] {
  const fate = positionAtFate(before, action);
  if (fate === null) return [{ state: after, action: shownAs, wait }];
  return [
    { state: fate.state, action: shownAs, wait: 0 },
    { state: fate.state, action: null, wait: FATE, fate: fate.card },
    { state: after, action: CONTINUE, wait },
  ];
}

/** The last time a turn ended, from just before it, with the choices the player made on the way. */
export function replayFrames({ actions, states }: Session): Frame[] {
  const last = actions.findLastIndex(({ type }) => type === 'endTurn');
  if (last === -1) return [];
  const frames: Frame[] = [{ state: states[last]!, action: null, wait: PAUSE }];
  for (let index = last; index < actions.length && states[index]!.turn === states[last]!.turn; index++) {
    frames.push(...opponentFrames(states[index]!, states[index + 1]!, actions[index]));
  }
  return frames;
}
