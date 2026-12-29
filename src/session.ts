import type { Action } from './engine/game.ts';
import { applyAction, newGame } from './engine/game.ts';
import { OPPONENTS } from './engine/opponents.ts';
import type { GameState, OpponentMode } from './engine/state.ts';

/** A game with its whole history, so any move can be undone. */
export interface Session {
  seed: number;
  mode: OpponentMode;
  actions: readonly Action[];
  /** states[0] is the start; states[n] is the position after n actions. */
  states: readonly GameState[];
}

export const MAX_SEED = 2 ** 32 - 1;
const SAVE_VERSION = 2;

export function startSession(seed: number, mode: OpponentMode = 'samael'): Session {
  return { seed, mode, actions: [], states: [newGame(seed, mode)] };
}

export const current = (session: Session): GameState => session.states.at(-1)!;

export function perform(session: Session, action: Action): Session {
  return {
    ...session,
    actions: [...session.actions, action],
    states: [...session.states, applyAction(current(session), action)],
  };
}

export function undo(session: Session): Session {
  if (session.actions.length === 0) return session;
  return {
    ...session,
    actions: session.actions.slice(0, -1),
    states: session.states.slice(0, -1),
  };
}

/** Plays cards from hand, including ones drawn on the way, until one needs a choice. */
export function playAll(session: Session): Session {
  let next = session;
  for (;;) {
    const state = current(next);
    const card = state.hand[0];
    if (card === undefined || state.pending !== null || state.result !== null) return next;
    next = perform(next, { type: 'playCard', card });
  }
}

/** Only the seed and moves are saved; loading replays them. */
export function serialize({ seed, mode, actions }: Session): string {
  return JSON.stringify({ version: SAVE_VERSION, seed, mode, actions });
}

/** Returns null if the save is damaged or no longer fits the rules. */
export function deserialize(text: string): Session | null {
  try {
    const save = JSON.parse(text) as Pick<Session, 'seed' | 'mode' | 'actions'> & { version: number };
    if (save.version !== SAVE_VERSION || parseSeed(String(save.seed)) === null) return null;
    if (!Object.hasOwn(OPPONENTS, save.mode)) return null;
    return save.actions.reduce(perform, startSession(save.seed, save.mode));
  } catch {
    return null;
  }
}

export function parseSeed(text: string): number | null {
  const seed = /^\d+$/.test(text.trim()) ? Number(text) : NaN;
  return seed <= MAX_SEED ? seed : null;
}
