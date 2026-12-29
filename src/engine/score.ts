import { addLog } from './log.ts';
import type { GameResult, GameState, Side } from './state.ts';
import { definition } from './state.ts';

export function score(state: GameState, side: Side): number {
  const owned =
    side === 'opponent'
      ? state.opponentCards
      : [state.deck, state.hand, state.played, state.constructs, state.discard, ...Object.values(state.under)].flat();
  return owned.reduce(
    (total, card) => total + definition(state, card).honor,
    state.honorTokens[side],
  );
}

/** Ends the game if the pool is empty. The player needs more Honor, so a tie is a loss. */
export function finishIfPoolEmpty(state: GameState): boolean {
  if (state.honorPool > 0) return false;
  const player = score(state, 'player');
  const opponent = score(state, 'opponent');
  const result: GameResult = {
    player,
    opponent,
    winner: player > opponent ? 'player' : 'opponent',
  };
  state.result = result;
  addLog(state, { type: 'end', result });
  return true;
}
