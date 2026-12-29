import type { Action } from '../src/engine/game.ts';
import { applyAction, newGame } from '../src/engine/game.ts';
import type { SetId } from '../src/data/types.ts';
import { definition } from '../src/engine/state.ts';
import type { CardId, GameState } from '../src/engine/state.ts';

export const WITH_FALLEN: readonly SetId[] = ['fourth-edition', 'return-of-the-fallen'];
export const WITH_STORM: readonly SetId[] = ['fourth-edition', 'storm-of-souls'];
export const WITH_IMMORTAL: readonly SetId[] = ['storm-of-souls', 'immortal-heroes'];
export const WITH_ETERNAL: readonly SetId[] = ['fourth-edition', 'eternal'];

type Zone = 'deck' | 'hand' | 'played' | 'constructs' | 'discard' | 'trophies' | 'void' | 'opponentCards' | 'opponentDiscard' | 'gems' | 'spentGems' | 'spentEvents';
/**
 * Card names by definition ID. For decks, the last one is the top card. The Soul Gems and Events not named
 * are under those in gemPile and eventPile. Giving eventPile turns the Event pile on.
 */
type Layout = Partial<Record<Zone | 'row' | 'centerDeck' | 'gemPile' | 'eventPile', string[]>> &
  /** Cards under each Construct in play, by its name. */
  { event?: string; under?: Record<string, string[]> } &
  Partial<Pick<GameState, 'mode' | 'sets' | 'runes' | 'mechanaRunes' | 'power' | 'honorPool' | 'honorTokens'>>;

const DEFAULT_ROW = ['mephit', 'mephit', 'mephit', 'demon-slayer', 'demon-slayer', 'muramasa'];

/**
 * Builds a position with the given cards in place. Other center cards go to the center deck,
 * or to Samael's cards if centerDeck is given. Other starter cards go to the box.
 */
export function arrange(layout: Layout): GameState {
  const state = newGame(1, layout.mode, undefined, layout.sets, layout.eventPile !== undefined);
  const free = new Map<string, CardId[]>();
  state.cards.forEach((id, card) => free.set(id, [...(free.get(id) ?? []), card]));
  const take = (ids: string[] = []) =>
    ids.map((id) => {
      const card = free.get(id)?.pop();
      if (card === undefined) throw new Error(`No copy of ${id} left to place`);
      return card;
    });

  for (const zone of ['deck', 'hand', 'played', 'constructs', 'discard', 'trophies', 'void', 'opponentCards', 'opponentDiscard', 'gems', 'spentGems', 'spentEvents'] as const) {
    state[zone] = take(layout[zone]);
  }
  state.event = take(layout.event === undefined ? [] : [layout.event])[0] ?? null;
  for (const [id, cards] of Object.entries(layout.under ?? {})) {
    state.under[state.constructs.find((card) => state.cards[card] === id)!] = take(cards);
  }
  const row = take(layout.row ?? DEFAULT_ROW);
  state.row = [...Array<null>(6 - row.length).fill(null), ...row];
  state.centerDeck = take(layout.centerDeck);
  state.box = [];
  state.gemPile = [];
  if (state.eventPile) state.eventPile = [];
  const topGems = take(layout.gemPile);
  const topEvents = take(layout.eventPile);
  for (const [id, rest] of free) {
    if (rest.length === 0 && state.piles[id] === undefined) continue;
    const def = definition(state, state.cards.indexOf(id));
    if (def.pile === 'always') state.piles[def.id] = rest;
    else if (def.pile === 'starter') state.box.push(...rest);
    else if (def.pile === 'gems') state.gemPile.push(...rest);
    else if (state.eventPile && def.type === 'event' && def.pile === 'center') state.eventPile.push(...rest);
    else if (layout.centerDeck) state.opponentCards.push(...rest);
    else state.centerDeck.push(...rest);
  }
  state.gemPile.push(...topGems);
  state.eventPile?.push(...topEvents);
  state.runes = layout.runes ?? 0;
  state.mechanaRunes = layout.mechanaRunes ?? 0;
  state.power = layout.power ?? 0;
  state.honorPool = layout.honorPool ?? 50;
  state.honorTokens = layout.honorTokens ?? { player: 0, opponent: 0 };
  // A Fate in the starting row may have left something behind.
  Object.assign(state, { log: [], steps: [], fates: [], pending: null, used: [], defeatNext: false });
  return state;
}

export const names = (state: GameState, zone: readonly (CardId | null)[]) =>
  zone.map((card) => (card === null ? null : state.cards[card]!));

/** Finds a card of this kind that the action could apply to. */
export function act(
  state: GameState,
  type: 'playCard' | 'useConstruct' | 'useCard' | 'acquire' | 'defeat',
  id: string,
  ability = 0,
): GameState {
  const places = {
    playCard: state.hand,
    useConstruct: state.constructs,
    useCard: [...state.gems, ...state.trophies, ...state.traders],
    acquire: [...state.row, state.piles[id]?.at(-1)],
    defeat: [...state.row, state.piles[id]?.at(-1)],
  }[type];
  const card = places.find((place) => place != null && state.cards[place] === id);
  if (card == null) throw new Error(`${id} is not there`);
  const action: Action = type === 'useConstruct' ? { type, card, ability } : { type, card };
  return applyAction(state, action);
}

/** Answers the open choice with a card of this kind, or null to choose nothing. */
export function choose(state: GameState, id: string | null): GameState {
  if (state.pending === null) throw new Error('No choice is open');
  const card = id === null ? null : state.pending.options.find((option) => state.cards[option] === id);
  if (card === undefined) throw new Error(`${id} is not an option`);
  return applyAction(state, { type: 'choose', card });
}

/** Answers a choice between things that are not cards. */
export const pick = (state: GameState, option: number) => applyAction(state, { type: 'pick', option });

export const options = (state: GameState) =>
  state.pending && names(state, state.pending.options).sort();

export const endTurn = (state: GameState) => applyAction(state, { type: 'endTurn' });

/** Every place a card can be, joined together. */
export const allCards = (state: GameState): CardId[] =>
  [
    state.centerDeck,
    state.row.filter((card) => card !== null),
    state.void,
    ...Object.values(state.piles),
    state.box,
    state.deck,
    state.hand,
    state.played,
    state.constructs,
    state.discard,
    state.trophies,
    ...Object.values(state.under),
    state.event === null ? [] : [state.event],
    state.opponentCards,
    state.opponentDiscard,
    state.eventPile ?? [],
    state.spentEvents,
    state.gemPile,
    state.gems,
    state.spentGems,
  ].flat();
