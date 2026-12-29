import { expect } from 'vitest';
import type { Style } from '../scripts/random-player.ts';
import { playRandomGame } from '../scripts/random-player.ts';
import { CARDS } from '../src/data/cards.generated.ts';
import type { SetId } from '../src/data/types.ts';
import type { CardId, GameState, OpponentMode } from '../src/engine/state.ts';
import { definition } from '../src/engine/state.ts';
import { allCards, names } from './helpers.ts';

export const STYLES: readonly Style[] = ['anything', 'busy', 'saver'];

/** Returns what is wrong with a state, or null. Plain checks: expect() is slow per move. */
export function problem(state: GameState, honorPool = 50): string | null {
  const seen = new Uint8Array(state.cards.length);
  const cards = allCards(state);
  for (const card of cards) seen[card]!++;
  if (cards.length !== state.cards.length || seen.some((count) => count !== 1)) return 'a card was lost or duplicated';
  if (state.runes < 0 || state.mechanaRunes < 0 || state.power < 0 || state.honorPool < 0) return 'a resource is negative';
  const tokens = state.honorTokens.player + state.honorTokens.opponent;
  if (state.honorPool !== Math.max(0, honorPool - tokens)) return 'the Honor Pool does not add up';
  if (state.pending === null && state.steps.length > 0) return 'an effect was left unfinished';
  if (state.pending === null && state.fates.length > 0) return 'a Fate was forgotten';
  if (state.pending?.options.length === 0 && state.pending.step.do !== 'chooseOne') return 'a choice has no options';
  if (state.row.length !== 6) return 'the row does not have 6 slots';
  const isEvent = (card: CardId) => definition(state, card).type === 'event';
  if (state.row.includes(null) && (state.centerDeck.length + state.opponentDiscard.length > 0 || !state.void.every(isEvent))) return 'the row was not refilled';
  const center = [...state.centerDeck, ...state.void, ...state.opponentDiscard, ...state.row.filter((card) => card !== null)];
  if (state.row.some((card) => card !== null && isEvent(card))) return 'an Event is in the row';
  if (state.sets.length > 1 && [state.deck, state.hand, state.played, state.discard, state.opponentCards].flat().some(isEvent)) return 'someone owns an Event';
  if (Object.keys(state.under).some((card) => !state.constructs.includes(Number(card)))) return 'cards are under a Construct that left play';
  if (names(state, state.trophies).filter((id) => id === 'fanatic').length > 1) return 'the player has two Fanatics';
  if (center.some((card) => !['center', 'newEvent'].includes(definition(state, card).pile))) return 'a wrong card is in the center';
  if (state.eventPile && center.some((card) => isEvent(card) && definition(state, card).id !== 'new-event')) return 'an Event is not in its pile';
  if ([state.gemPile, state.gems, state.spentGems].flat().some((card) => definition(state, card).pile !== 'gems')) return 'a wrong card is with the Soul Gems';
  if (state.gems.length > 0 && state.result !== null) return 'a Soul Gem was kept';
  if (Object.entries(state.wishes).some(([card, left]) => left < 1 || !state.trophies.includes(Number(card)))) return 'Wish counters are wrong';
  const monsters = [state.deck, state.hand, state.played, state.discard].flat().some((card) => definition(state, card).type === 'monster');
  if (monsters && !names(state, state.trophies).includes('samael-the-fallen')) return 'the player owns a Monster without Samael the Fallen';
  return null;
}

/** Plays 1,000 random games, checking the table after every move. */
export function playThousand(mode: OpponentMode, sets: readonly SetId[], eventPile = false): void {
  const seen = new Set<string>();
  for (let seed = 0; seed < 1000; seed++) {
    let move = 0;
    // Some long games, so the most expensive cards turn up too.
    const honorPool = sets.length > 1 && seed % (sets.length > 2 || eventPile ? 5 : 10) === 2 ? 200 : 50;
    const { state } = playRandomGame(seed, STYLES[seed % 3]!, (current, action) => {
      move++;
      const found = problem(current, honorPool);
      if (found) throw new Error(`Seed ${seed}, move ${move} (${JSON.stringify(action)}): ${found}`);
    }, mode, honorPool, sets, eventPile);
    expect(state.result).not.toBeNull();
    for (const entry of state.log) {
      if (entry.type === 'useGem') seen.add(definition(state, entry.card).id);
      if ('card' in entry && 'side' in entry && entry.side === 'player' && entry.type !== 'acquire') {
        seen.add(definition(state, entry.card).id);
      }
    }
  }
  // The games really exercise the cards: each was played or defeated at least once.
  const missed = CARDS.filter((card) => sets.includes(card.set) && card.type !== 'event' && !seen.has(card.id));
  expect(missed.map((card) => card.id)).toEqual([]);
}
