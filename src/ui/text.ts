import type { CardDef } from '../data/types.ts';
import type { GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import type { PendingChoice } from '../engine/steps.ts';

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function typeLine(card: CardDef): string {
  return [card.faction, card.type].filter((part) => part !== null).map(capital).join(' ');
}

export interface Prompt {
  text: string;
  /** Label of the button that chooses nothing, or null if a card must be chosen. */
  skip: string | null;
}

export function describePrompt(state: GameState, { step, optional }: PendingChoice): Prompt {
  const skip = optional ? 'Skip' : null;
  switch (step.do) {
    case 'banish': {
      const where = {
        hand: 'your hand',
        discard: 'your discard pile',
        handOrDiscard: 'your hand or discard pile',
        row: 'the center row',
      }[step.from];
      return { text: `${optional ? 'You may banish' : 'Banish'} a card from ${where}.`, skip };
    }
    case 'discardToDraw':
      return { text: `Discard a card, then draw ${plural(step.draw, 'card')}.`, skip };
    case 'takeFree': {
      const from = step.from === 'row' ? ' in the center row' : '';
      if (step.types.length > 1) {
        return { text: `You may acquire or defeat any card${from} for free.`, skip };
      }
      const isMonster = step.types[0] === 'monster';
      const limit =
        step.maxCost === undefined ? '' : ` that costs ${step.maxCost} ${isMonster ? 'Power' : 'Runes'} or less`;
      const what = `${isMonster ? 'Defeat a Monster' : `Acquire a ${capital(step.types[0]!)}`}${from}${limit} for free.`;
      return { text: step.to === 'deckTop' ? `${what} It goes on top of your deck.` : what, skip };
    }
    case 'copyHero':
      return { text: 'Copy the effect of a Hero you played this turn.', skip };
    case 'acquiredToHand':
      return {
        text: `Rocket Courier: put ${definition(state, step.card).name} into your hand?`,
        skip: 'Leave it in the discard pile',
      };
    default:
      throw new Error(`Step ${step.do} has no prompt`);
  }
}

/** What the opponent did just before this position, or null if nothing. */
export function opponentSummary(state: GameState): string | null {
  const turn = state.result === null ? state.turn - 1 : state.turn;
  const names = { acquire: [] as string[], defeat: [] as string[] };
  let honor = 0;
  for (const entry of state.log) {
    if (entry.turn !== turn || !('side' in entry) || entry.side !== 'opponent') continue;
    if (entry.type === 'honor') honor += entry.amount;
    else if (entry.type === 'acquire' || entry.type === 'defeat') {
      names[entry.type].push(definition(state, entry.card).name);
    }
  }
  const parts: string[] = [];
  if (names.acquire.length > 0) parts.push(`acquired ${names.acquire.join(' and ')}`);
  if (names.defeat.length > 0) parts.push(`defeated ${names.defeat.join(' and ')}`);
  if (parts.length === 0) return null;
  return `Samael ${parts.join(' and ')}${honor > 0 ? `, gaining ${honor} Honor` : ''}.`;
}
