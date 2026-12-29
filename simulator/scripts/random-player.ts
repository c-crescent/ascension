import type { Action } from '../src/engine/game.ts';
import { applyAction, legalActions, newGame } from '../src/engine/game.ts';
import { randomInt } from '../src/engine/rng.ts';
import type { GameState } from '../src/engine/state.ts';

const MAX_MOVES = 20_000;

/**
 * Plays a whole game with random legal moves.
 * endEarly: also allow ending the turn while other moves are left.
 */
export function playRandomGame(
  seed: number,
  endEarly: boolean,
  onMove: (state: GameState, action: Action) => void = () => {},
): { state: GameState; actions: Action[] } {
  // The player's choices use their own generator, separate from the game's shuffles.
  const choices = { rng: (seed ^ 0x9e3779b9) >>> 0 };
  const actions: Action[] = [];
  let state = newGame(seed);
  while (state.result === null) {
    if (actions.length >= MAX_MOVES) throw new Error(`Game ${seed} did not finish`);
    const legal = legalActions(state);
    const others = legal.filter((action) => action.type !== 'endTurn');
    const options = endEarly || others.length === 0 ? legal : others;
    const action = options[randomInt(choices, options.length)]!;
    state = applyAction(state, action);
    actions.push(action);
    onMove(state, action);
  }
  return { state, actions };
}
