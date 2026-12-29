import { EFFECTS } from '../cards/effects.ts';
import type { CardType } from '../data/types.ts';
import { addLog, logEventEffect } from './log.ts';
import {
  acquireCard,
  banishCard,
  banishTrophy,
  buy,
  buyable,
  canBanish,
  defeatCard,
  destroyConstruct,
  isMechanaConstruct,
  leavePlay,
  moveAcquired,
  moveDefeated,
  neighborsOf,
  isLifebound,
  powerCost,
  unite,
  whyUnaffordable,
} from './moves.ts';
import type { MoveTo } from './moves.ts';
import { nemesisActs, OPPONENTS, opponentTakes, savior } from './opponents.ts';
import { finishIfPoolEmpty } from './score.ts';
import type { CardId, GameState } from './state.ts';
import { definition } from './state.ts';
import { currentEvent, drawCards, drawFromCenter, fillDeck, gainGems, gainHonor, leaveEvent, refillRow, removeFrom } from './zones.ts';

export interface Gain {
  runes?: number;
  mechanaRunes?: number;
  power?: number;
  honor?: number;
  draw?: number;
  /** Soul Gems. */
  gems?: number;
}

/**
 * One piece of a card effect. Steps are plain data, so a game can be saved while an effect
 * is waiting for the player. GameState.steps holds the ones still to do, next one first.
 */
export type Step = {
  /** Set on a step that is part of a Fate: the card whose Fate it is. */
  fateOf?: CardId;
} & (
  | ({ do: 'gain' } & Gain)
  /** on: a Construct, if left out. */
  | { do: 'discount'; runes: number; on?: 'mechana' | 'hero' }
  /** trophy: only for a Trophy Monster, wherever it is. */
  | { do: 'discountMonster'; power: number; trophy?: true }
  | { do: 'heroesForHonor' }
  /** For the next Lifebound Hero. */
  | { do: 'waitForUnite'; gain: Gain }
  /** For the next Mystic or Heavy Infantry. */
  | { do: 'waitForHelper'; honor: number }
  /** by may put a Hero acquired this turn on top of the deck, or turn Runes into Honor. */
  | { do: 'waitForHero' | 'waitForTrade'; by: CardId }
  | { do: 'spend'; runes: number }
  /** power: once, for the next Lifebound Hero. honor: for every one from now on. */
  | { do: 'waitForLifebound'; power?: number; honor?: number }
  | { do: 'waitForMonster'; honor?: number; runes?: number; gems?: number }
  | { do: 'allMechana' }
  /** Takes Honor tokens from an opponent who has more than the player. */
  | { do: 'steal'; amount: number }
  | { do: 'extraTurn'; banish: CardId }
  | {
      do: 'banish';
      from: 'hand' | 'handOrDiscard' | 'discard' | 'row';
      optional: boolean;
      /** Only these cards. */
      among?: readonly CardId[];
      /** This card too, where it was played. */
      orPlayed?: CardId;
      type?: CardType;
      /** Power if it comes from the hand. */
      handPower?: number;
      /** The player then takes a Hero worth up to this much more Honor than the banished card. */
      heroWorth?: number;
      /** Follows if a card is banished. */
      then?: readonly Step[];
      /** Honor if the banished card is a Monster. */
      monsterHonor?: number;
    }
  /** orEnlightened: another card has to follow, unless this one is Enlightened. */
  | { do: 'discardToDraw'; draw: number; gems?: number; orEnlightened?: true }
  /** Arha Rising: one of the cards just discarded may come back. */
  | { do: 'returnDiscarded'; cards: readonly CardId[] }
  /** Puts a Construct in play into the discard pile. */
  | { do: 'destroy'; mechana?: true; optional: boolean; then: readonly Step[] }
  | { do: 'destroyThis'; card: CardId }
  /** Puts a Construct in play into the hand. except: not this one. */
  | { do: 'pickUp'; mechana?: true; except?: CardId; optional: boolean }
  | { do: 'heroToDeck' }
  | { do: 'putUnder'; card: CardId }
  | { do: 'peek' | 'topToDiscard' }
  /** Beast Staff: reveals the top card of the deck, for its Honor. It stays there. */
  | { do: 'honorOfTop' }
  /** The Great Eclipse: names a Hero, which is Lifebound for the rest of the turn. */
  | { do: 'nameLifebound' }
  /** Akam, the Genie: takes a Wish counter. The last one banishes him. */
  | { do: 'wish'; card: CardId }
  /** Notes that an Event helped, once the player has taken its offer. */
  | { do: 'eventDid'; event: CardId }
  | { do: 'returnPrime'; card: CardId }
  /** Banishes a Hero played this turn, if it is still there. */
  | { do: 'banishPlayed'; card: CardId; then: readonly Step[] }
  /** Fist of the Dragon. defeatNow: the Monster that turned up. */
  | { do: 'defeatNext' }
  | { do: 'defeatNow'; card: CardId }
  /** Samael, Eternal Sinner. The revealed cards wait in the Void, where they end up anyway. */
  | { do: 'revealCenter'; count: number }
  | { do: 'takeRevealed'; cards: readonly CardId[] }
  | { do: 'banishEvent'; by: CardId }
  /** Up to this many Trophies, one at a time. */
  | { do: 'trophyFromVoid'; upTo: number }
  | {
      do: 'takeFree';
      types: readonly CardType[];
      /** Only this card, by definition ID. */
      only?: string;
      maxCost?: number;
      maxHonor?: number;
      from: 'row' | 'rowOrPiles' | 'piles';
      to: 'discard' | 'deckTop' | 'hand';
      optional: boolean;
    }
  | { do: 'copyHero'; source: CardId }
  /** The same for a Hero in the center row. */
  | { do: 'copyFromRow'; source: CardId }
  /** Pays for a card in the Void, as though it were in the center row. */
  | { do: 'buyFromVoid'; type: CardType; mechana?: true; to?: 'centerBottom'; optional: boolean }
  /** by offers to move a card that was just acquired. moveNow: the player has already agreed. */
  | { do: 'moveAcquired' | 'moveNow'; card: CardId; by: CardId; to: MoveTo }
  | { do: 'moveDefeated'; card: CardId; to: 'discard' | 'centerBottom' }
  | { do: 'discardConstruct'; card: CardId }
  | { do: 'constructToHand' }
  /** Great-Omen Raven. The deck is filled first, so there is something to name. */
  | { do: 'fillDeck' }
  | { do: 'nameCard'; honor: number }
  /** A choice between things that are not cards. card: the one that asks, or the one it is about. */
  | { do: 'chooseOne'; card: CardId; about?: 'move' | 'spend' | 'peek' | 'wish'; choices: readonly { label: string; steps: readonly Step[] }[] }
  /** What a card does on entering the center row. */
  | { do: 'fate'; card: CardId }
  | { do: 'banishNeighbor'; card: CardId; by: CardId }
  /** The rest of ending a turn. The Nemesis can stop in between to have a tie broken. */
  | { do: 'opponentTurn' }
  /** Hedron Rising's Trophy, when the Nemesis is about to take every Construct. */
  | { do: 'saveConstruct' }
  | { do: 'nemesisActs'; trigger: CardId; hard: boolean; keep?: CardId }
  | { do: 'breakTie'; cards: readonly CardId[] }
  | { do: 'startTurn' }
);

/** Counters Akam, the Genie starts with. */
export const WISHES = 3;

export interface PendingChoice {
  step: Step;
  /** Empty for chooseOne, which has its own list. */
  options: readonly CardId[];
  /** The player may choose nothing. */
  optional: boolean;
}

function costOf(state: GameState, card: CardId): number {
  const { cost } = definition(state, card);
  if (cost === null) return 0;
  return 'runes' in cost ? cost.runes : powerCost(state, card);
}

/** One of each card, sorted by physical card, so the order in the deck stays secret. */
function oneOfEach(state: GameState, cards: readonly CardId[]): CardId[] {
  const first = new Map<string, CardId>();
  for (const card of cards.toSorted((a, b) => a - b)) {
    const { id } = definition(state, card);
    if (!first.has(id)) first.set(id, card);
  }
  return [...first.values()];
}

/** Cards the player can pick for a step, or null if the step needs no choice. */
function optionsFor(state: GameState, step: Step): CardId[] | null {
  switch (step.do) {
    case 'banish': {
      const isType = (card: CardId) => step.type === undefined || definition(state, card).type === step.type;
      const played = state.played.filter((card) => card === step.orPlayed);
      if (step.from === 'hand') return [...played, ...state.hand].filter(isType);
      if (step.from === 'discard') return state.discard.filter(isType);
      if (step.from === 'handOrDiscard') return [...played, ...state.hand, ...state.discard].filter(isType);
      return state.row
        .filter((card) => card !== null)
        .filter((card) => canBanish(state, card) && (step.among?.includes(card) ?? true));
    }
    case 'discardToDraw':
      return [...state.hand];
    case 'takeFree': {
      const cards = buyable(state).filter(
        (card) => step.from === 'rowOrPiles' || state.row.includes(card) === (step.from === 'row'),
      );
      return cards.filter(
        (card) =>
          step.types.includes(definition(state, card).type) &&
          (step.only === undefined || definition(state, card).id === step.only) &&
          costOf(state, card) <= (step.maxCost ?? Infinity) &&
          definition(state, card).honor <= (step.maxHonor ?? Infinity),
      );
    }
    case 'copyHero':
      return state.played.filter((card) => definition(state, card).id !== 'two-fold-askara');
    case 'copyFromRow':
      return state.row.filter((card) => card !== null).filter((card) => definition(state, card).type === 'hero');
    case 'returnDiscarded':
      return step.cards.filter((card) => state.discard.includes(card));
    case 'destroy':
      return state.constructs.filter((card) => !step.mechana || isMechanaConstruct(state, card));
    case 'pickUp':
      return state.constructs.filter((card) => card !== step.except && (!step.mechana || isMechanaConstruct(state, card)));
    case 'heroToDeck':
      return state.discard.filter((card) => definition(state, card).type === 'hero');
    case 'putUnder':
      return [...state.hand];
    case 'returnPrime':
      return state.discard.includes(step.card) ? [step.card] : [];
    case 'takeRevealed':
      return step.cards.filter((card) => definition(state, card).type !== 'event');
    case 'trophyFromVoid':
      return step.upTo > 0 ? state.void.filter((card) => definition(state, card).trophy) : [];
    case 'saveConstruct':
      return [...state.constructs];
    case 'buyFromVoid':
      return state.void.filter(
        (card) =>
          definition(state, card).type === step.type &&
          (!step.mechana || isMechanaConstruct(state, card)) &&
          whyUnaffordable(state, card) === null,
      );
    case 'moveAcquired':
      return [step.card];
    case 'constructToHand':
      return state.discard.filter((card) => definition(state, card).type === 'construct');
    case 'nameCard':
      return oneOfEach(state, state.deck);
    case 'nameLifebound': {
      const own = [...state.played, ...state.hand, ...state.deck, ...state.discard];
      return oneOfEach(state, own.filter((card) => definition(state, card).type === 'hero' && !isLifebound(state, card)));
    }
    case 'chooseOne':
      return [];
    case 'breakTie':
      return [...step.cards];
    default:
      return null;
  }
}

const OPTIONAL: readonly Step['do'][] = [
  'moveAcquired', 'constructToHand', 'returnDiscarded', 'copyFromRow', 'heroToDeck', 'returnPrime', 'takeRevealed', 'trophyFromVoid',
  'saveConstruct',
];

function isOptional(step: Step): boolean {
  return OPTIONAL.includes(step.do) || ('optional' in step && step.optional);
}

/** Marks a step as part of the same Fate as this one, if it is one. */
const sameFate = ({ fateOf }: Step) => (fateOf === undefined ? {} : { fateOf });

function runStep(state: GameState, step: Step): void {
  switch (step.do) {
    case 'gain':
      state.runes += step.runes ?? 0;
      state.mechanaRunes += step.mechanaRunes ?? 0;
      state.power += step.power ?? 0;
      gainHonor(state, 'player', step.honor ?? 0);
      drawCards(state, step.draw ?? 0);
      gainGems(state, step.gems ?? 0);
      break;
    case 'discount':
      if (step.on === 'hero') state.heroDiscount += step.runes;
      else if (step.on === 'mechana') state.mechanaDiscount += step.runes;
      else state.constructDiscount += step.runes;
      break;
    case 'discountMonster':
      if (step.trophy) state.trophyDiscount += step.power;
      else state.powerDiscount += step.power;
      break;
    case 'heroesForHonor':
      state.heroesForHonor = true;
      break;
    case 'waitForUnite':
      state.uniteGains.push(step.gain);
      break;
    case 'waitForHelper':
      state.helperHonor += step.honor;
      break;
    case 'waitForHero':
      state.heroMovers.push(step.by);
      break;
    case 'waitForTrade':
      state.traders.push(step.by);
      break;
    case 'spend':
      state.runes -= step.runes;
      gainHonor(state, 'player', step.runes);
      break;
    case 'destroyThis':
      destroyConstruct(state, step.card);
      break;
    case 'peek': {
      fillDeck(state);
      const top = state.deck.at(-1);
      if (top === undefined) break;
      state.steps.unshift({
        do: 'chooseOne',
        card: top,
        about: 'peek',
        ...sameFate(step),
        choices: [
          { label: 'Put it in your Discard Pile', steps: [{ do: 'topToDiscard' }] },
          { label: 'Leave it', steps: [] },
        ],
      });
      break;
    }
    case 'honorOfTop': {
      fillDeck(state);
      const top = state.deck.at(-1);
      if (top === undefined) break;
      addLog(state, { type: 'reveal', card: top });
      gainHonor(state, 'player', definition(state, top).honor);
      break;
    }
    case 'wish': {
      const left = (state.wishes[step.card] ?? WISHES) - 1;
      state.wishes[step.card] = left;
      if (left === 0) banishTrophy(state, step.card);
      break;
    }
    case 'eventDid':
      addLog(state, { type: 'eventEffect', card: step.event });
      break;
    case 'topToDiscard': {
      const top = state.deck.pop()!;
      state.discard.push(top);
      addLog(state, { type: 'discard', card: top });
      break;
    }
    case 'banishPlayed':
      if (!state.played.includes(step.card)) break;
      banishCard(state, step.card);
      state.steps.unshift(...step.then);
      break;
    case 'defeatNext':
      state.defeatNext = true;
      break;
    case 'defeatNow':
      if (state.row.includes(step.card)) defeatCard(state, step.card);
      break;
    case 'revealCenter': {
      const cards: CardId[] = [];
      while (cards.length < step.count) {
        const card = drawFromCenter(state);
        if (card === undefined) break;
        cards.push(card);
        addLog(state, { type: 'reveal', card });
      }
      state.void.push(...cards);
      state.steps.unshift({ do: 'takeRevealed', cards });
      break;
    }
    case 'banishEvent':
      if (state.event === null) break;
      addLog(state, { type: 'banish', card: state.event, by: step.by });
      leaveEvent(state);
      refillRow(state);
      break;
    case 'moveNow':
      moveAcquired(state, step.card, step.by, step.to);
      break;
    case 'nemesisActs':
      nemesisActs(state, step);
      break;
    case 'waitForLifebound':
      state.lifeboundBonus += step.power ?? 0;
      state.lifeboundHonor += step.honor ?? 0;
      break;
    case 'waitForMonster':
      state.monsterBonus += step.honor ?? 0;
      state.monsterRunes += step.runes ?? 0;
      state.monsterGems += step.gems ?? 0;
      break;
    case 'allMechana':
      state.allMechana = true;
      break;
    case 'steal': {
      const { player, opponent } = state.honorTokens;
      if (opponent <= player) break;
      const amount = Math.min(step.amount, opponent);
      state.honorTokens = { player: player + amount, opponent: opponent - amount };
      addLog(state, { type: 'steal', side: 'player', amount });
      break;
    }
    case 'moveDefeated':
      moveDefeated(state, step.card, step.to);
      break;
    case 'discardConstruct':
      destroyConstruct(state, step.card, 'discard');
      offerReturn(state, step.card);
      break;
    case 'fillDeck':
      fillDeck(state);
      break;
    case 'fate':
      startFate(state, step.card);
      break;
    case 'banishNeighbor':
      if (state.row.includes(step.card) && canBanish(state, step.card)) banishCard(state, step.card, step.by);
      break;
    case 'extraTurn':
      banishCard(state, step.banish);
      state.extraTurns++;
      break;
    case 'opponentTurn':
      OPPONENTS[state.mode].takeTurn(state);
      break;
    case 'startTurn':
      if (finishIfPoolEmpty(state)) break;
      state.turn++;
      // Fates on the opponent's turn were not part of this one.
      state.used = [];
      state.tookCard = false;
      addLog(state, { type: 'turn' });
      break;
    default:
      throw new Error(`Step ${step.do} needs a choice`);
  }
}

/** With Arha Rising, the player may take back one card they discard, once a turn. */
function offerReturn(state: GameState, card: CardId): void {
  if (currentEvent(state) !== 'arha-rising' || state.used.includes('event:arha-rising')) return;
  // If more discards follow, it waits for them.
  const place = state.steps.findIndex((step) => step.do !== 'discardToDraw');
  const index = place === -1 ? state.steps.length : place;
  const waiting = state.steps[index];
  if (waiting?.do === 'returnDiscarded') state.steps[index] = { ...waiting, cards: [...waiting.cards, card] };
  else state.steps.splice(index, 0, { do: 'returnDiscarded', cards: [card] });
}

function runChosen(state: GameState, step: Step, card: CardId): void {
  switch (step.do) {
    case 'banish': {
      const { type, honor } = definition(state, card);
      const wasInHand = state.hand.includes(card);
      banishCard(state, card);
      if (type === 'monster') gainHonor(state, 'player', step.monsterHonor ?? 0);
      if (wasInHand) state.power += step.handPower ?? 0;
      if (step.heroWorth !== undefined) {
        const maxHonor = honor + step.heroWorth;
        state.steps.unshift({ do: 'takeFree', types: ['hero'], maxHonor, from: 'rowOrPiles', to: 'hand', optional: false });
      }
      state.steps.unshift(...(step.then ?? []).map((next): Step => ({ ...next, ...sameFate(step) })));
      break;
    }
    case 'buyFromVoid':
      buy(state, card, step.to);
      break;
    case 'returnPrime':
    case 'constructToHand':
      removeFrom(state.discard, card);
      state.hand.push(card);
      addLog(state, { type: 'toHand', card });
      break;
    case 'nameCard': {
      addLog(state, { type: 'name', card });
      const top = state.deck.pop()!;
      state.hand.push(top);
      addLog(state, { type: 'reveal', card: top });
      if (state.cards[top] === state.cards[card]) gainHonor(state, 'player', step.honor);
      break;
    }
    case 'nameLifebound': {
      addLog(state, { type: 'name', card });
      const { id } = definition(state, card);
      state.lifeboundNames.push(id);
      if (state.played.some((other) => definition(state, other).id === id)) unite(state);
      break;
    }
    case 'discardToDraw':
      removeFrom(state.hand, card);
      state.discard.push(card);
      addLog(state, { type: 'discard', card });
      if (step.draw > 0 || step.gems) state.steps.unshift({ do: 'gain', draw: step.draw, gems: step.gems ?? 0 });
      if (step.orEnlightened && definition(state, card).faction !== 'enlightened') state.steps.unshift({ do: 'discardToDraw', draw: 0 });
      offerReturn(state, card);
      break;
    case 'returnDiscarded':
      state.used.push('event:arha-rising');
      logEventEffect(state, 'arha-rising', card);
      removeFrom(state.discard, card);
      state.hand.push(card);
      addLog(state, { type: 'toHand', card });
      break;
    case 'destroy':
      destroyConstruct(state, card);
      state.steps.unshift(...step.then);
      break;
    case 'pickUp':
      leavePlay(state, card);
      state.hand.push(card);
      addLog(state, { type: 'toHand', card });
      break;
    case 'heroToDeck':
      removeFrom(state.discard, card);
      state.deck.push(card);
      addLog(state, { type: 'toDeck', card });
      break;
    case 'putUnder':
      removeFrom(state.hand, card);
      (state.under[step.card] ??= []).push(card);
      addLog(state, { type: 'under', card });
      state.steps.unshift({ do: 'gain', draw: 1 });
      break;
    case 'takeRevealed':
      if (definition(state, card).type === 'monster') defeatCard(state, card, undefined, true);
      else acquireCard(state, card, 'discard');
      break;
    case 'trophyFromVoid':
      removeFrom(state.void, card);
      state.trophies.push(card);
      addLog(state, { type: 'fromVoid', card });
      state.steps.unshift({ ...step, upTo: step.upTo - 1 });
      break;
    case 'saveConstruct': {
      const next = state.steps[0];
      if (next?.do !== 'nemesisActs') throw new Error('Nothing to save a Construct from');
      state.steps[0] = { ...next, keep: card };
      banishTrophy(state, savior(state)!);
      break;
    }
    case 'takeFree':
      if (definition(state, card).type === 'monster') defeatCard(state, card);
      else acquireCard(state, card, step.to);
      break;
    case 'copyFromRow':
    case 'copyHero': {
      addLog(state, { type: 'copy', card });
      state.steps.unshift(...playSteps(state, card, step.source));
      break;
    }
    case 'moveAcquired':
      moveAcquired(state, card, step.by, step.to);
      break;
    case 'breakTie':
      opponentTakes(state, card);
      break;
    default:
      throw new Error(`Step ${step.do} takes no choice`);
  }
}

/** What a card does when played or copied. A Monster played as a Hero gives its cost in Power. */
export function playSteps(state: GameState, card: CardId, source: CardId): Step[] {
  const { id, type } = definition(state, card);
  if (type === 'monster') return [{ do: 'gain', power: costOf(state, card) }];
  return EFFECTS[id]?.steps?.(state, source, []) ?? [];
}

function startFate(state: GameState, card: CardId): void {
  const { id } = definition(state, card);
  if (id === 'ravenous-gorph') {
    // Otherwise two of them could banish each other forever.
    if (state.used.includes(`${card}:fate`)) return;
    state.used.push(`${card}:fate`);
  }
  addLog(state, { type: 'fate', card });
  const steps = EFFECTS[id]?.fate?.(state, card, neighborsOf(state, card)) ?? [];
  state.steps.unshift(...steps.map((step): Step => ({ ...step, fateOf: card })));
}

/**
 * Fates wait until the current action is finished: a reward first, or the opponent's whole turn.
 * Those that a Fate itself reveals come before the rest of that Fate and before later ones.
 */
function fatesAreDue(state: GameState): boolean {
  const next = state.steps[0]?.do;
  return next === undefined || next === 'startTurn' || next === 'fate' || next === 'banishNeighbor';
}

/** Queues the free Construct effects earned but not yet given this turn. */
function queueEveryTurnEffects(state: GameState): void {
  if (state.result !== null) return;
  for (const card of [...state.constructs, ...state.trophies]) {
    let gave = false;
    EFFECTS[definition(state, card).id]?.everyTurn?.forEach(({ gain, times }, index) => {
      const key = `${card}:every${index}`;
      const given = state.used.filter((entry) => entry === key).length;
      for (let left = (times?.(state) ?? 1) - given; left > 0; left--) {
        state.used.push(key);
        state.steps.push({ do: 'gain', ...gain });
        gave = true;
      }
    });
    if (gave) addLog(state, { type: 'use', side: 'player', card });
  }
}

/**
 * Runs steps until none are left or the player has to choose. Impossible steps are skipped.
 * Free Construct effects wait until the current effect is finished.
 * until: stops before this step, if it comes up.
 */
export function runSteps(state: GameState, until?: Step['do']): void {
  while (state.pending === null) {
    if (state.fates.length > 0 && fatesAreDue(state)) {
      state.steps.unshift(...state.fates.map((card): Step => ({ do: 'fate', card })));
      state.fates = [];
    }
    if (until !== undefined && state.steps[0]?.do === until) return;
    if (state.steps.length === 0) queueEveryTurnEffects(state);
    const step = state.steps.shift();
    if (step === undefined) return;
    const options = optionsFor(state, step);
    if (options === null) runStep(state, step);
    else if (options.length > 0 || step.do === 'chooseOne') state.pending = { step, options, optional: isOptional(step) };
  }
}

export function choose(state: GameState, card: CardId | null): void {
  const { step } = state.pending!;
  state.pending = null;
  if (card !== null) runChosen(state, step, card);
}

export function pick(state: GameState, option: number): void {
  const { step } = state.pending!;
  if (step.do !== 'chooseOne') throw new Error(`Step ${step.do} has no list of choices`);
  state.pending = null;
  state.steps.unshift(...step.choices[option]!.steps);
}
