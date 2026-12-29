import { EFFECTS } from '../cards/effects.ts';
import { addLog } from './log.ts';
import type { CardId, GameState } from './state.ts';
import { definition } from './state.ts';
import type { Step } from './steps.ts';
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

/** The only place that decides this, because Hedron Link Device and Dimension Diver change it. */
export function isMechanaConstruct(state: GameState, card: CardId): boolean {
  const { type, faction } = definition(state, card);
  if (type !== 'construct') return false;
  return faction === 'mechana' || state.allMechana || controls(state, 'hedron-link-device').length > 0;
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

/** Why the player cannot pay for a card now, or null if they can. */
export function whyUnaffordable(state: GameState, card: CardId): string | null {
  const { cost } = definition(state, card);
  if (cost === null) return 'has no cost';
  if ('power' in cost) return cost.power <= state.power ? null : 'not enough Power';
  return runePrice(state, card) <= spendableRunes(state, card) ? null : 'not enough Runes';
}

/** Pays for a card in the row, the piles or the Void, then acquires or defeats it. */
export function buy(state: GameState, card: CardId, defeated?: 'centerBottom'): void {
  const { cost } = definition(state, card);
  if (cost === null) throw new Error('Card has no cost');
  if ('power' in cost) {
    state.power -= cost.power;
    defeatCard(state, card, defeated);
    return;
  }
  const price = runePrice(state, card);
  // Spend the limited Runes first, so the flexible ones are kept.
  const limited = isMechanaConstruct(state, card) ? Math.min(price, state.mechanaRunes) : 0;
  state.mechanaRunes -= limited;
  state.runes -= price - limited;
  acquireCard(state, card, 'discard');
}

/** Moves an available Hero or Construct to the player. Payment is separate. */
export function acquireCard(state: GameState, card: CardId, to: 'discard' | 'deckTop' | 'hand'): void {
  const { id, type } = definition(state, card);
  addLog(state, { type: 'acquire', side: 'player', card });
  state.tookCard = true;
  if (state.row.includes(card)) {
    takeFromRow(state, card, 'discard');
  } else {
    removeFrom(state.void.includes(card) ? state.void : state.piles[id]!, card);
    state.discard.push(card);
  }
  if (to !== 'discard') {
    removeFrom(state.discard, card);
    (to === 'hand' ? state.hand : state.deck).push(card);
  }

  if (type === 'construct') state.constructDiscount = 0;
  if (to !== 'discard') return;
  const unused = (id: string) => controls(state, id).find((other) => !state.used.includes(`${other}:trigger`));
  const by = isMechanaConstruct(state, card) ? unused('rocket-courier-x-99') : type === 'hero' ? unused('stone-circle') : undefined;
  if (by !== undefined) state.steps.unshift({ do: 'moveAcquired', card, by, to: type === 'hero' ? 'deckTop' : 'hand' });
}

/**
 * Defeats a Monster in the row, the piles or the Void. Payment is separate.
 * `to` is where a Monster from the Void goes, if it does not stay there.
 */
export function defeatCard(state: GameState, card: CardId, to?: 'centerBottom'): void {
  const { id, rewardHonor } = definition(state, card);
  addLog(state, { type: 'defeat', side: 'player', card });
  state.tookCard = true;
  const slot = state.row.indexOf(card);
  const neighbors = slot === -1 ? [] : neighborsOf(state, card);
  // A Monster that is in neither place is the Cultist, which never leaves.
  const fromCenter = slot !== -1 || state.void.includes(card);
  const hasSamael = state.trophies.length > 0;

  if (id === 'samael-the-fallen') {
    if (slot !== -1) takeFromRow(state, card, 'trophies');
    else {
      removeFrom(state.void, card);
      state.trophies.push(card);
    }
  } else if (slot !== -1) {
    takeFromRow(state, card, 'void');
  } else if (to && !hasSamael) {
    moveDefeated(state, card, to);
  }

  gainHonor(state, 'player', rewardHonor ?? 0);
  if (fromCenter) {
    state.rowMonstersDefeated++;
    if (state.rowMonstersDefeated === 1) {
      gainHonor(state, 'player', controls(state, 'voidthirster').length);
    }
    gainHonor(state, 'player', state.monsterBonus);
    state.monsterBonus = 0;
  }
  const steps: Step[] = [];
  if (hasSamael && fromCenter) {
    steps.push({
      do: 'chooseOne',
      card,
      choices: [
        { label: 'Your Discard Pile', steps: [{ do: 'moveDefeated', card, to: 'discard' }] },
        to
          ? { label: 'Bottom of the Center Deck', steps: [{ do: 'moveDefeated', card, to }] }
          : { label: 'The Void', steps: [] },
      ],
    });
  }
  state.steps.unshift(...steps, ...(EFFECTS[id]?.steps?.(state, card, neighbors) ?? []));
}

/** Takes a Monster that was just defeated from wherever it is by now to its final place. */
export function moveDefeated(state: GameState, card: CardId, to: 'discard' | 'centerBottom'): void {
  const slot = state.row.indexOf(card);
  // Usually the Void. It is somewhere else if the Void was just reshuffled into the center deck.
  if (slot !== -1) state.row[slot] = null;
  else removeFrom(state.void.includes(card) ? state.void : state.centerDeck, card);
  if (to === 'discard') {
    state.discard.push(card);
    addLog(state, { type: 'acquire', side: 'player', card });
  } else {
    state.centerDeck.unshift(card);
    addLog(state, { type: 'toBottom', card });
  }
  refillRow(state);
}

/** The cards beside this one in the center row, left one first. */
export function neighborsOf(state: GameState, card: CardId): CardId[] {
  const slot = state.row.indexOf(card);
  if (slot === -1) return [];
  return [state.row[slot - 1], state.row[slot + 1]].filter((other) => other != null);
}

export const canBanish = (state: GameState, card: CardId) => !EFFECTS[definition(state, card).id]?.unbanishable;

/** Banishes a card from the row, or from any zone the player owns. */
export function banishCard(state: GameState, card: CardId, by?: CardId): void {
  addLog(state, by === undefined ? { type: 'banish', card } : { type: 'banish', card, by });
  const { id, pile } = definition(state, card);
  const index = state.row.indexOf(card);
  let honor = 0;
  if (index !== -1) {
    state.row[index] = null;
  } else {
    const zone = [state.hand, state.discard, state.constructs].find((cards) => cards.includes(card));
    if (zone === undefined) throw new Error(`Card ${card} cannot be banished from where it is`);
    removeFrom(zone, card);
    if (zone !== state.constructs) honor = EFFECTS[id]?.banishHonor ?? 0;
  }

  if (pile === 'starter') state.box.push(card);
  else if (pile === 'always') state.piles[id]!.push(card);
  else state.void.push(card);
  gainHonor(state, 'player', honor);
  // Also fills slots left empty earlier, now that the Void has a card again.
  refillRow(state);
}
