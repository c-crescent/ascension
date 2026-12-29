import { addLog } from './log.ts';
import type { GameState, OpponentMode } from './state.ts';
import { definition } from './state.ts';
import { gainHonor, takeFromRow } from './zones.ts';

export interface Opponent {
  /** Changes the state it is given. */
  takeTurn(state: GameState): void;
}

/** Acquires or defeats the rightmost center row card. Does nothing if the row is empty. */
function takeRightmost(state: GameState): void {
  const card = state.row.at(-1) ?? null;
  if (card === null) return;
  const { type, rewardHonor } = definition(state, card);
  addLog(state, { type: type === 'monster' ? 'defeat' : 'acquire', side: 'opponent', card });
  takeFromRow(state, card, 'opponent');
  gainHonor(state, 'opponent', rewardHonor ?? 0);
}

export const OPPONENTS: Readonly<Record<OpponentMode, Opponent>> = {
  samael: {
    // The row slides after each card, so this takes the two that started rightmost.
    takeTurn(state) {
      takeRightmost(state);
      takeRightmost(state);
    },
  },
};
