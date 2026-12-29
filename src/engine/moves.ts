import { EFFECTS } from '../cards/effects.ts';
import { addLog } from './log.ts';
import type { CardId, GameState } from './state.ts';
import { definition } from './state.ts';
import { gainHonor, refillRow, removeFrom, takeFromRow } from './zones.ts';

// These helpers change the state they are given. Only call them on a copy.

/** Every card that can be acquired or defeated: the row and the top of each pile. */
export function buyable(state: GameState): CardId[] {
  return [
    ...state.row.filter((card) => card !== null),
    ...Object.values(state.piles).flatMap((pile) => pile.slice(-1)),
  ];
}

export function controls(state: GameState, id: string): CardId[] {
  return state.constructs.filter((card) => definition(state, card).id === id);
}

/** The only place that decides this, because Hedron Link Device changes the answer. */
export function isMechanaConstruct(state: GameState, card: CardId): boolean {
  const { type, faction } = definition(state, card);
  if (type !== 'construct') return false;
  return faction === 'mechana' || controls(state, 'hedron-link-device').length > 0;
}

/** Runes to pay for a Hero or Construct, after discounts. */
export function runePrice(state: GameState, card: CardId): number {
  const { cost, type } = definition(state, card);
  if (cost === null || !('runes' in cost)) throw new Error('Card has no Rune cost');
  return type === 'construct' ? Math.max(0, cost.runes - state.constructDiscount) : cost.runes;
}

export function spendableRunes(state: GameState, card: CardId): number {
  return state.runes + (isMechanaConstruct(state, card) ? state.mechanaRunes : 0);
}

/** Moves an available Hero or Construct to the player. Payment is separate. */
export function acquireCard(state: GameState, card: CardId, to: 'discard' | 'deckTop'): void {
  addLog(state, { type: 'acquire', side: 'player', card });
  if (state.row.includes(card)) {
    takeFromRow(state, card, 'player');
  } else {
    removeFrom(state.piles[definition(state, card).id]!, card);
    state.discard.push(card);
  }
  if (to === 'deckTop') {
    removeFrom(state.discard, card);
    state.deck.push(card);
  }

  if (definition(state, card).type === 'construct') state.constructDiscount = 0;
  if (to === 'discard' && isMechanaConstruct(state, card)) {
    const rocketCourier = controls(state, 'rocket-courier-x-99').find(
      (courier) => !state.used.includes(`${courier}:trigger`),
    );
    if (rocketCourier !== undefined) {
      state.steps.unshift({ do: 'acquiredToHand', card, rocketCourier });
    }
  }
}

/** Defeats an available Monster. Payment is separate. */
export function defeatCard(state: GameState, card: CardId): void {
  const { id, rewardHonor } = definition(state, card);
  addLog(state, { type: 'defeat', side: 'player', card });
  // A Monster outside the row is the Cultist, which never leaves.
  const inRow = state.row.includes(card);
  if (inRow) takeFromRow(state, card, 'player');

  gainHonor(state, 'player', rewardHonor ?? 0);
  if (inRow) {
    state.rowMonstersDefeated++;
    if (state.rowMonstersDefeated === 1) {
      gainHonor(state, 'player', controls(state, 'voidthirster').length);
    }
  }
  state.steps.unshift(...(EFFECTS[id]?.steps?.(state, card) ?? []));
}

/** Banishes a card from the row, or from any zone the player owns. */
export function banishCard(state: GameState, card: CardId): void {
  addLog(state, { type: 'banish', card });
  const index = state.row.indexOf(card);
  if (index !== -1) {
    state.row[index] = null;
  } else {
    const zone = [state.hand, state.discard, state.constructs].find((cards) => cards.includes(card));
    if (zone === undefined) throw new Error(`Card ${card} cannot be banished from where it is`);
    removeFrom(zone, card);
  }

  const { id, pile } = definition(state, card);
  if (pile === 'starter') state.box.push(card);
  else if (pile === 'always') state.piles[id]!.push(card);
  else state.void.push(card);
  // Also fills slots left empty earlier, now that the Void has a card again.
  refillRow(state);
}
