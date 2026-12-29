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

/** Ending a turn, with a stop at the Nemesis's trigger card. Samael's turn needs no stop. */
export function opponentFrames(before: GameState, after: GameState): Frame[] {
  const endTurn: Action = { type: 'endTurn' };
  const trigger = positionAtTrigger(before);
  if (trigger === null) return [{ state: after, action: endTurn, wait: PAUSE }];
  return [
    { state: trigger, action: endTurn, wait: 0 },
    { state: trigger, action: null, wait: READ, reveal: describeReveal(trigger, after) },
    { state: after, action: OPPONENT_ACTS, wait: after.pending ? 2 * PAUSE : PAUSE },
  ];
}

/** The last time a turn ended, from just before it, and with the tie the player broke, if any. */
export function replayFrames({ actions, states }: Session): Frame[] {
  const last = actions.findLastIndex(({ type }) => type === 'endTurn');
  if (last === -1) return [];
  const frames = [
    { state: states[last]!, action: null, wait: PAUSE },
    ...opponentFrames(states[last]!, states[last + 1]!),
  ];
  const wasTied = states[last + 1]!.pending?.step.do === 'breakTie';
  if (wasTied && actions[last + 1]) frames.push({ state: states[last + 2]!, action: actions[last + 1]!, wait: PAUSE });
  return frames;
}
