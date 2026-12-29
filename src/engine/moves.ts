import type { Ability } from '../cards/effects.ts';
import { EFFECTS } from '../cards/effects.ts';
import { addLog, logEventEffect } from './log.ts';
import type { CardId, GameState } from './state.ts';
import { definition } from './state.ts';
import type { Step } from './steps.ts';
import { currentEvent, dropUnder, gainGems, gainHonor, refillRow, removeFrom, takeFromRow } from './zones.ts';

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

/** The only place that decides this, because some cards and an Event change it. */
export function isMechanaConstruct(state: GameState, card: CardId): boolean {
  if (definition(state, card).type !== 'construct') return false;
  return isMechanaAnyway(state, card) || currentEvent(state) === 'hedron-rising';
}

/** Whether a Construct is a Mechana Construct without help from an Event. */
export const isMechanaAnyway = (state: GameState, card: CardId): boolean =>
  definition(state, card).faction === 'mechana' || state.allMechana || controls(state, 'hedron-link-device').length > 0;

export const isLifebound = (state: GameState, card: CardId) =>
  definition(state, card).faction === 'lifebound' ||
  state.alsoLifebound.includes(card) ||
  state.lifeboundNames.includes(definition(state, card).id);

/** Pays what waits for another Lifebound Hero. */
export function unite(state: GameState): void {
  state.power += state.lifeboundBonus;
  state.lifeboundBonus = 0;
  state.steps.push(...state.uniteGains.map((gain): Step => ({ do: 'gain', ...gain })));
  state.uniteGains = [];
}

/** In the center row, or in the Void when a card lets the player use it as if it were. */
const countsAsRow = (state: GameState, card: CardId) => state.row.includes(card) || state.void.includes(card);

const isCultOf = (state: GameState, card: CardId) =>
  currentEvent(state) === 'rise-of-the-cult' && ['cultist', 'fanatic'].includes(definition(state, card).id);

/** Power a Monster has now, before discounts. Limits such as "4 Power or less" look at this. */
export function powerCost(state: GameState, card: CardId): number {
  const { cost } = definition(state, card);
  if (cost === null || !('power' in cost)) throw new Error('Card has no Power cost');
  return cost.power + (isCultOf(state, card) ? 1 : 0);
}

/** Power to pay for a Monster, after discounts. */
export const powerPrice = (state: GameState, card: CardId) =>
  Math.max(
    0,
    powerCost(state, card) -
      (countsAsRow(state, card) ? state.powerDiscount : 0) -
      (definition(state, card).trophy ? state.trophyDiscount : 0),
  );

/** Runes to pay for a Hero or Construct, after discounts. */
export function runePrice(state: GameState, card: CardId): number {
  const { cost, type, honor } = definition(state, card);
  if (cost === null || !('runes' in cost)) throw new Error('Card has no Rune cost');
  if (type === 'construct') {
    const discount = state.constructDiscount + (isMechanaConstruct(state, card) ? state.mechanaDiscount : 0);
    return Math.max(0, cost.runes - discount);
  }
  const price = state.heroesForHonor && countsAsRow(state, card) ? Math.min(cost.runes, honor) : cost.runes;
  return Math.max(0, price - state.heroDiscount);
}

export function spendableRunes(state: GameState, card: CardId): number {
  return state.runes + (isMechanaConstruct(state, card) ? state.mechanaRunes : 0);
}

/** Why the player cannot pay for a card now, or null if they can. */
export function whyUnaffordable(state: GameState, card: CardId): string | null {
  const { cost } = definition(state, card);
  if (cost === null) return 'has no cost';
  if ('power' in cost) return powerPrice(state, card) <= state.power ? null : 'not enough Power';
  return runePrice(state, card) <= spendableRunes(state, card) ? null : 'not enough Runes';
}

/** Pays for a card in the row, the piles or the Void, then acquires or defeats it. */
export function buy(state: GameState, card: CardId, defeated?: 'centerBottom'): void {
  const { cost } = definition(state, card);
  if (cost === null) throw new Error('Card has no cost');
  if ('power' in cost) {
    state.power -= powerPrice(state, card);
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
  const { id, type, faction } = definition(state, card);
  addLog(state, { type: 'acquire', side: 'player', card });
  state.tookCard = true;
  // The Event that counts is the one before the row refills.
  const event = state.event;
  const isMechana = isMechanaConstruct(state, card);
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
  if (type === 'hero') state.heroDiscount = 0;
  if (isMechana) state.mechanaDiscount = 0;
  if (isMechana || faction === 'mechana') {
    for (const gargoyle of controls(state, 'workshop-gargoyle')) {
      if (useTrigger(state, gargoyle)) gainHonor(state, 'player', 1);
    }
  }
  offerEvent(state, card, event);
  if (to === 'discard') offerToMove(state, card, isMechana, event);
}

/** Where a card that was just acquired can go. play: straight into play, which is not playing it. */
export type MoveTo = 'hand' | 'deckTop' | 'play';
export const MOVES_TO: Readonly<Record<MoveTo, string>> = { hand: 'into your Hand', deckTop: 'on top of your Deck', play: 'into play' };

/** Marks a Construct's once-per-turn trigger as used. False if it already was. */
export function useTrigger(state: GameState, card: CardId): boolean {
  if (state.used.includes(`${card}:trigger`)) return false;
  state.used.push(`${card}:trigger`);
  return true;
}

/** What an Event of Immortal Heroes offers when the player acquires a card of its faction. */
function offerEvent(state: GameState, card: CardId, event: CardId | null): void {
  if (event === null) return;
  const { faction } = definition(state, card);
  const did: Step = { do: 'eventDid', event };
  switch (definition(state, event).id) {
    case 'annihilation':
      if (faction === 'void') state.steps.unshift({ do: 'banish', from: 'handOrDiscard', optional: true, then: [did] });
      break;
    case 'moment-of-clarity':
      if (faction !== 'enlightened') break;
      state.steps.unshift({
        do: 'chooseOne',
        card: event,
        choices: [{ label: 'Draw a card', steps: [did, { do: 'gain', draw: 1 }] }, { label: "Don't draw", steps: [] }],
      });
      break;
  }
}

/** Asks whether to move a card that was just acquired, if something of the player's can. */
function offerToMove(state: GameState, card: CardId, isMechana: boolean, event: CardId | null): void {
  type Offer = { do: 'moveAcquired'; card: CardId; by: CardId; to: MoveTo };
  const offers: Offer[] = [];
  const add = (by: CardId | undefined, to: Offer['to']) => {
    if (by !== undefined) offers.push({ do: 'moveAcquired', card, by, to });
  };
  const unused = (id: string) => controls(state, id).find((other) => !state.used.includes(`${other}:trigger`));
  if (isMechana) add(unused('rocket-courier-x-99'), 'hand');
  if (definition(state, card).type === 'hero') {
    add(unused('eye-of-destiny'), 'hand');
    add(unused('stone-circle'), 'deckTop');
    add(state.heroMovers[0], 'deckTop');
  }
  if (event !== null) {
    const { id } = definition(state, event);
    if (id === 'cosmic-protocol' && isMechana) add(event, 'play');
    if (id === 'the-great-eclipse' && definition(state, card).type === 'hero' && definition(state, card).faction === 'lifebound') add(event, 'deckTop');
  }
  if (offers.length < 2) {
    state.steps.unshift(...offers);
    return;
  }
  state.steps.unshift({
    do: 'chooseOne',
    card,
    about: 'move',
    choices: [
      ...offers.map((offer) => ({
        label: `${definition(state, offer.by).name}: ${MOVES_TO[offer.to]}`,
        steps: [{ ...offer, do: 'moveNow' as const }],
      })),
      { label: 'Leave it in the Discard Pile', steps: [] },
    ],
  });
}

/** Moves a card that was just acquired, using up what allows it. An Event can do it every time. */
export function moveAcquired(state: GameState, card: CardId, by: CardId, to: MoveTo): void {
  // A reward or a Fate may have moved it in the meantime.
  if (!state.discard.includes(card)) return;
  removeFrom(state.discard, card);
  ({ hand: state.hand, deckTop: state.deck, play: state.constructs })[to].push(card);
  if (definition(state, by).type === 'event') addLog(state, { type: 'eventEffect', card: by, to: card });
  else if (state.heroMovers.includes(by)) removeFrom(state.heroMovers, by);
  else state.used.push(`${by}:trigger`);
  addLog(state, { type: ({ hand: 'toHand', deckTop: 'toDeck', play: 'toPlay' } as const)[to], card });
}

/**
 * Defeats a Monster in the row, the piles or the Void. Payment is separate.
 * `to` is where a Monster from the Void goes, if it does not stay there.
 * `revealed`: it is in the Void only because it was revealed, so it does not count as a center row card.
 */
export function defeatCard(state: GameState, card: CardId, to?: 'centerBottom', revealed = false): void {
  const { id, rewardHonor, trophy } = definition(state, card);
  addLog(state, { type: 'defeat', side: 'player', card });
  state.tookCard = true;
  const slot = state.row.indexOf(card);
  const neighbors = slot === -1 ? [] : neighborsOf(state, card);
  // A Monster that is in neither place is a Cultist or Fanatic.
  const fromCenter = !revealed && countsAsRow(state, card);
  const isInFront = (other: string) => state.trophies.some((mine) => definition(state, mine).id === other);
  const hasSamael = isInFront('samael-the-fallen');
  const kept = id === 'samael-the-fallen' || (trophy === true && (id !== 'fanatic' || !isInFront('fanatic')));
  // The Event that counts is the one before the row refills, but the reward comes after.
  const wasVoidRising = fromCenter && currentEvent(state) === 'void-rising';
  const extra = isCultOf(state, card) ? 1 : 0;
  const growmites = id === 'growmites' ? state.trophies.filter((mine) => definition(state, mine).id === id).length : 0;
  if (trophy) state.trophyDiscount = 0;

  if (slot !== -1) {
    takeFromRow(state, card, kept ? 'trophies' : 'void');
  } else if (kept) {
    removeFrom(state.void.includes(card) ? state.void : state.piles[id]!, card);
    state.trophies.push(card);
  } else if (to && !hasSamael) {
    moveDefeated(state, card, to);
  }

  if (extra > 0) logEventEffect(state, 'rise-of-the-cult');
  gainHonor(state, 'player', (rewardHonor ?? 0) + extra + 2 * growmites);
  if (fromCenter) {
    state.rowMonstersDefeated++;
    if (state.rowMonstersDefeated === 1) {
      gainHonor(state, 'player', controls(state, 'voidthirster').length);
    }
    gainHonor(state, 'player', state.monsterBonus);
    state.monsterBonus = 0;
    state.runes += state.monsterRunes;
    state.monsterRunes = 0;
    state.powerDiscount = 0;
    gainGems(state, state.monsterGems + controls(state, 'orb-of-nyx').length);
    state.monsterGems = 0;
    for (const jar of controls(state, 'canopic-jar')) if (useTrigger(state, jar)) state.runes++;
    if (wasVoidRising && !state.used.includes('event:void-rising')) {
      state.used.push('event:void-rising');
      logEventEffect(state, 'void-rising');
      gainHonor(state, 'player', 1);
    }
  }
  const choices = [
    ...(hasSamael && fromCenter
      ? [{ label: 'Your Discard Pile', steps: [{ do: 'moveDefeated' as const, card, to: 'discard' as const }] }]
      : []),
    ...(to && (hasSamael || trophy)
      ? [{ label: 'Bottom of the Center Deck', steps: [{ do: 'moveDefeated' as const, card, to }] }]
      : []),
    ...(trophy && kept ? [{ label: 'In front of you', steps: [] }] : to ? [] : [{ label: 'The Void', steps: [] }]),
  ];
  const steps: Step[] = choices.length > 1 ? [{ do: 'chooseOne', card, choices }] : [];
  state.steps.unshift(...steps, ...(EFFECTS[id]?.steps?.(state, card, neighbors) ?? []));
}

/** Banishes a Trophy for its effect. A Fanatic goes back to its pile. */
export function banishTrophy(state: GameState, card: CardId): void {
  const { id, pile } = definition(state, card);
  removeFrom(state.trophies, card);
  delete state.wishes[card];
  (pile === 'always' ? state.piles[id]! : state.void).push(card);
  addLog(state, { type: 'trophy', card });
  refillRow(state);
}

/** The Trophy effect a card in front of the player has now: its own, or the current Event's. */
export function trophyOf(state: GameState, card: CardId): Ability | undefined {
  const { id } = definition(state, card);
  return EFFECTS[id === 'fanatic' ? (currentEvent(state) ?? '') : id]?.trophy;
}

/** Puts a Construct into the discard pile, with anything under it. */
export function destroyConstruct(state: GameState, card: CardId, log: 'discard' | 'destroy' = 'destroy'): void {
  leavePlay(state, card);
  state.discard.push(card);
  addLog(state, { type: log, card });
}

/** Takes a Construct out of play. It is a new card if it comes back this turn. */
export function leavePlay(state: GameState, card: CardId): void {
  removeFrom(state.constructs, card);
  dropUnder(state, card);
  state.used = state.used.filter((entry) => !entry.startsWith(`${card}:`));
}

/** Takes a Monster that was just defeated from wherever it is by now to its final place. */
export function moveDefeated(state: GameState, card: CardId, to: 'discard' | 'centerBottom'): void {
  const slot = state.row.indexOf(card);
  // Usually the Void. It is somewhere else if the Void was just reshuffled into the center deck.
  if (slot !== -1) state.row[slot] = null;
  else removeFrom([state.void, state.trophies].find((zone) => zone.includes(card)) ?? state.centerDeck, card);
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

export function canBanish(state: GameState, card: CardId): boolean {
  const { id, type } = definition(state, card);
  if (type === 'monster' && state.row.includes(card) && currentEvent(state) === 'souls-unbound') return false;
  return !EFFECTS[id]?.unbanishable;
}

/** Banishes a card from the row, or from any zone the player owns. */
export function banishCard(state: GameState, card: CardId, by?: CardId): void {
  addLog(state, by === undefined ? { type: 'banish', card } : { type: 'banish', card, by });
  const { id, pile } = definition(state, card);
  const index = state.row.indexOf(card);
  let honor = 0;
  if (index !== -1) {
    state.row[index] = null;
  } else {
    const zone = [state.hand, state.discard, state.constructs, state.played].find((cards) => cards.includes(card));
    if (zone === undefined) throw new Error(`Card ${card} cannot be banished from where it is`);
    removeFrom(zone, card);
    if (zone === state.constructs) dropUnder(state, card);
    if (zone === state.hand || zone === state.discard) honor = EFFECTS[id]?.banishHonor ?? 0;
  }

  if (pile === 'starter') state.box.push(card);
  else if (pile === 'always') state.piles[id]!.push(card);
  else state.void.push(card);
  gainHonor(state, 'player', honor);
  // Also fills slots left empty earlier, now that the Void has a card again.
  refillRow(state);
}
