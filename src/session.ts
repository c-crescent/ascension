import { BASE_SETS, canHaveEventPile, isPlayable } from './data/sets.ts';
import type { SetId } from './data/types.ts';
import type { Action } from './engine/game.ts';
import { applyAction, newGame } from './engine/game.ts';
import { OPPONENTS } from './engine/opponents.ts';
import type { GameState, OpponentMode } from './engine/state.ts';
import { HONOR_POOL, HONOR_POOLS } from './engine/state.ts';

/** A game with its whole history, so any move can be undone. */
export interface Session {
  seed: number;
  mode: OpponentMode;
  /** The size of the Honor Pool at the start. */
  honorPool: number;
  sets: readonly SetId[];
  /** Whether the Events have a pile of their own. */
  eventPile: boolean;
  actions: readonly Action[];
  /** states[0] is the start; states[n] is the position after n actions. */
  states: readonly GameState[];
}

export const MAX_SEED = 2 ** 32 - 1;
const SAVE_VERSION = 2;

export function startSession(
  seed: number,
  mode: OpponentMode = 'samael',
  honorPool = HONOR_POOL,
  sets: readonly SetId[] = BASE_SETS,
  eventPile = false,
): Session {
  return { seed, mode, honorPool, sets, eventPile, actions: [], states: [newGame(seed, mode, honorPool, sets, eventPile)] };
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

/** Goes back to the start of this turn, or of the one before if nothing has been done yet. */
export function undoTurn(session: Session): Session {
  const previous = session.states.at(-2);
  if (previous === undefined) return session;
  // Ending a turn, with any tie the Nemesis leaves, belongs to the turn that ended.
  const start = session.states.findIndex(({ turn }) => turn === previous.turn);
  return { ...session, actions: session.actions.slice(0, start), states: session.states.slice(0, start + 1) };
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

/** Only the game's settings and moves are saved; loading replays them. */
export function serialize({ seed, mode, honorPool, sets, eventPile, actions }: Session): string {
  return JSON.stringify({ version: SAVE_VERSION, seed, mode, honorPool, sets, eventPile, actions });
}

/** Returns null if the save is damaged or no longer fits the rules. */
export function deserialize(text: string): Session | null {
  try {
    const save = JSON.parse(text) as Pick<Session, 'seed' | 'mode' | 'honorPool' | 'sets' | 'eventPile' | 'actions'> & { version: number };
    if (save.version !== SAVE_VERSION || parseSeed(String(save.seed)) === null) return null;
    if (!Object.hasOwn(OPPONENTS, save.mode)) return null;
    // Saves from before the size could be chosen have none.
    const honorPool = save.honorPool ?? HONOR_POOL;
    if (!HONOR_POOLS.includes(honorPool)) return null;
    // Saves from before 0.3 have none, and are Fourth Edition only.
    const sets = save.sets ?? BASE_SETS;
    if (!isPlayable(sets)) return null;
    // Saves from before 0.5 have none.
    const eventPile = save.eventPile ?? false;
    if (typeof eventPile !== 'boolean' || (eventPile && !canHaveEventPile(sets))) return null;
    return save.actions.reduce(perform, startSession(save.seed, save.mode, honorPool, sets, eventPile));
  } catch {
    return null;
  }
}

export function parseSeed(text: string): number | null {
  const seed = /^\d+$/.test(text.trim()) ? Number(text) : NaN;
  return seed <= MAX_SEED ? seed : null;
}
