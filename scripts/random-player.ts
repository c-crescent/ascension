import type { SetId } from '../src/data/types.ts';
import type { Action } from '../src/engine/game.ts';
import { applyAction, legalActions, newGame } from '../src/engine/game.ts';
import { randomInt } from '../src/engine/rng.ts';
import type { GameState, OpponentMode } from '../src/engine/state.ts';
import { definition } from '../src/engine/state.ts';

const MAX_MOVES = 20_000;

/**
 * anything: any legal move, including ending the turn early.
 * busy: random moves, but ends the turn only when nothing else is left.
 * saver: plays every card first, then buys the most expensive card it can.
 */
export type Style = 'anything' | 'busy' | 'saver';

function narrow(state: GameState, legal: Action[], style: Style): Action[] {
  const others = legal.filter((action) => action.type !== 'endTurn');
  if (style === 'anything' || others.length === 0) return legal;
  if (style === 'busy') return others;

  const price = (action: Action): number => {
    if (action.type !== 'acquire' && action.type !== 'defeat') return Infinity;
    const { cost } = definition(state, action.card);
    return cost === null ? 0 : 'runes' in cost ? cost.runes : cost.power;
  };
  const highest = Math.max(...others.map(price));
  return others.filter((action) => price(action) === highest);
}

/** Plays a whole game, choosing at random among the moves its style allows. */
export function playRandomGame(
  seed: number,
  style: Style,
  onMove: (state: GameState, action: Action) => void = () => {},
  mode: OpponentMode = 'samael',
  honorPool?: number,
  sets?: readonly SetId[],
  eventPile?: boolean,
): { state: GameState; actions: Action[] } {
  // The player's choices use their own generator, separate from the game's shuffles.
  const choices = { rng: (seed ^ 0x9e3779b9) >>> 0 };
  const actions: Action[] = [];
  let state = newGame(seed, mode, honorPool, sets, eventPile);
  while (state.result === null) {
    if (actions.length >= MAX_MOVES) throw new Error(`Game ${seed} did not finish`);
    const options = narrow(state, legalActions(state), style);
    const action = options[randomInt(choices, options.length)]!;
    state = applyAction(state, action);
    actions.push(action);
    onMove(state, action);
  }
  return { state, actions };
}
