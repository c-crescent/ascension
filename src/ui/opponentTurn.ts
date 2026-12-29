import type { Action } from '../engine/game.ts';
import { positionAtTrigger } from '../engine/game.ts';
import type { GameState } from '../engine/state.ts';
import type { Session } from '../session.ts';
import type { Reveal } from './text.ts';
import { describeReveal } from './text.ts';

/** One position in the showing of an opponent's turn. */
export interface Frame {
  state: GameState;
  /** What led here from the frame before, to animate it. Null to change at once. */
  action: Action | null;
  /** How long to stay, in milliseconds, once everything has stopped moving. */
  wait: number;
  /** The trigger card, shown large with what it does. */
  reveal?: Reveal;
}

/** Long enough to read the trigger card's two or three lines. */
const READ = 3000;
const PAUSE = 500;
/** What the opponent does after its trigger is not the end of the player's turn. */
const OPPONENT_ACTS: Action = { type: 'choose', card: null };

/**
 * What an action leads to, with a stop at the Nemesis's trigger card if it acts. Samael's turn needs
 * no stop. The action is ending a turn, or a choice that comes between that and the next turn.
 */
export function opponentFrames(before: GameState, after: GameState, action: Action = { type: 'endTurn' }): Frame[] {
  const wait = after.pending ? 2 * PAUSE : PAUSE;
  const trigger = positionAtTrigger(before, action);
  if (trigger === null) return [{ state: after, action, wait }];
  return [
    { state: trigger, action, wait: 0 },
    { state: trigger, action: null, wait: READ, reveal: describeReveal(trigger, after) },
    { state: after, action: OPPONENT_ACTS, wait },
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
