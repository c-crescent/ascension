import type { CardType, Faction } from '../data/types.ts';
import { buyable, isMechanaConstruct, whyUnaffordable } from '../engine/moves.ts';
import type { CardId, GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import type { Step } from '../engine/steps.ts';

/** neighbors: the cards beside this one in the center row, for rewards and Fates. */
type StepMaker = (state: GameState, source: CardId, neighbors: readonly CardId[]) => Step[];

/** A Construct effect that costs something, so the player decides. Once per turn. */
export interface Ability {
  label: string;
  /** Runes to pay. Runes limited to Mechana Constructs cannot pay for this. */
  runes?: number;
  /** Whether it would do anything now. Always, if left out. */
  available?: (state: GameState, source: CardId) => boolean;
  steps: StepMaker;
}

/** A free Construct effect. It happens by itself, as early in the turn as it can. */
export interface EveryTurn {
  gain: Gain;
  /** How often it has been earned this turn, if not simply once. It may grow during the turn. */
  times?: (state: GameState) => number;
}

/**
 * steps: what a Hero does when played, or what a Monster gives when defeated. A Monster's
 * Honor comes from its definition, not from here.
 *
 * Effects that react to other events are in src/engine: Voidthirster, Rocket Courier, Stone Circle
 * and Samael the Fallen in moves.ts, Burrower Mark II, Socket Altar, Dhartha's Retreat and the
 * bonuses that wait for a Lifebound Hero in game.ts.
 */
export interface CardEffect {
  steps?: StepMaker;
  /** Happens when the card enters the center row. */
  fate?: StepMaker;
  /** Honor when it is banished from the player's hand or discard pile. */
  banishHonor?: number;
  everyTurn?: readonly EveryTurn[];
  abilities?: readonly Ability[];
  unbanishable?: true;
}

type Gain = Omit<Extract<Step, { do: 'gain' }>, 'do'>;

const gain = (amounts: Gain): StepMaker => () => [{ do: 'gain', ...amounts }];
const always = (...steps: Step[]): StepMaker => () => steps;
const everyTurn = (amounts: Gain): CardEffect => ({ everyTurn: [{ gain: amounts }] });

function playedLifebound(state: GameState, except?: CardId): boolean {
  return state.played.some(
    (card) => card !== except && definition(state, card).faction === 'lifebound',
  );
}

const lifeboundPlayed = (state: GameState) =>
  state.played.filter((card) => definition(state, card).faction === 'lifebound').length;

const mechanaConstructs = (state: GameState) =>
  state.constructs.filter((card) => isMechanaConstruct(state, card)).length;

const canBuy = (state: GameState, card: CardId, type: CardType) =>
  definition(state, card).type === type && whyUnaffordable(state, card) === null;

function constructFactions(state: GameState): Set<Faction | null> {
  return new Set(state.constructs.map((card) => definition(state, card).faction));
}

const defeatFree = (maxCost: number): StepMaker =>
  always({ do: 'takeFree', types: ['monster'], maxCost, from: 'rowOrPiles', to: 'discard', optional: false });
const heroToDeck = (maxCost?: number): StepMaker =>
  always({ do: 'takeFree', types: ['hero'], maxCost, from: 'rowOrPiles', to: 'deckTop', optional: false });

export const EFFECTS: Readonly<Record<string, CardEffect>> = {
  // Starter and always available
  apprentice: { steps: gain({ runes: 1 }) },
  militia: { steps: gain({ power: 1 }) },
  mystic: { steps: gain({ runes: 2 }) },
  'heavy-infantry': { steps: gain({ power: 2 }) },
  cultist: {},

  // Enlightened
  'arha-initiate': { steps: gain({ draw: 1 }) },
  'arha-templar': { steps: defeatFree(4) },
  'ascetic-of-the-lidless-eye': { steps: gain({ draw: 2 }) },
  'master-dhartha': { steps: gain({ draw: 3 }) },
  'oziah-the-peerless': { steps: defeatFree(6) },
  'seer-of-the-forked-path': {
    steps: always({ do: 'gain', draw: 1 }, { do: 'banish', from: 'row', optional: true }),
  },
  'tablet-of-times-dawn': {
    abilities: [
      {
        label: 'Banish this to take another turn after this one',
        steps: (_state, source) => [{ do: 'extraTurn', banish: source }],
      },
    ],
  },
  'temple-librarian': { steps: always({ do: 'discardToDraw', draw: 2 }) },
  'the-all-seeing-eye': everyTurn({ draw: 1 }),
  'two-fold-askara': { steps: (_state, source) => [{ do: 'copyHero', source }] },

  // Lifebound
  'cetra-weaver-of-stars': { steps: heroToDeck() },
  'druids-of-the-stone-circle': { steps: heroToDeck(4) },
  'flytrap-witch': { steps: gain({ honor: 2, draw: 1 }) },
  landtalker: { steps: gain({ runes: 3 }) },
  'lifebound-initiate': { steps: gain({ runes: 1, honor: 1 }) },
  'runic-lycanthrope': {
    steps: (state, source) => [
      { do: 'gain', runes: 2 },
      playedLifebound(state, source)
        ? { do: 'gain', power: 2 }
        : { do: 'waitForLifebound', power: 2 },
    ],
  },
  snapdragon: {
    everyTurn: [
      { gain: { runes: 1 } },
      { gain: { honor: 1 }, times: (state) => (playedLifebound(state) ? 1 : 0) },
    ],
  },
  'wolf-shaman': { steps: gain({ runes: 1, draw: 1 }) },
  'yggdrasil-staff': {
    everyTurn: [{ gain: { power: 1 } }],
    abilities: [
      {
        label: 'Spend 4 Runes to gain 3 Honor',
        runes: 4,
        steps: gain({ honor: 3 }),
      },
    ],
  },

  // Mechana
  'avatar-golem': {
    steps: (state) => [{ do: 'gain', power: 2, honor: constructFactions(state).size }],
  },
  'burrower-mark-ii': {},
  'hedron-cannon': {
    // Constructs played later in the turn add their Power then, so nothing is lost by not waiting.
    everyTurn: [
      {
        gain: { power: 1 },
        times: mechanaConstructs,
      },
    ],
  },
  'hedron-link-device': {},
  'kor-the-ferromancer': {
    steps: (state) => [{ do: 'gain', power: 2, draw: state.constructs.length >= 2 ? 1 : 0 }],
  },
  'mechana-initiate': { steps: gain({ runes: 1, power: 1 }) },
  'reactor-monk': { steps: always({ do: 'gain', runes: 2 }, { do: 'discount', runes: 1 }) },
  'rocket-courier-x-99': {},
  'the-grand-design': everyTurn({ mechanaRunes: 2 }),
  'watchmakers-altar': everyTurn({ mechanaRunes: 1 }),

  // Void
  'arbiter-of-the-precipice': {
    steps: always({ do: 'gain', draw: 2 }, { do: 'banish', from: 'hand', optional: false }),
  },
  'demon-slayer': { steps: gain({ power: 3 }) },
  'emri-one-with-the-void': { steps: gain({ power: 4 }) },
  muramasa: everyTurn({ power: 3 }),
  'shade-of-the-black-watch': {
    steps: always({ do: 'gain', power: 2 }, { do: 'banish', from: 'handOrDiscard', optional: true }),
  },
  'shadow-star': everyTurn({ power: 1 }),
  'spike-vixen': { steps: gain({ power: 1, draw: 1 }) },
  'void-initiate': {
    steps: always({ do: 'gain', runes: 1 }, { do: 'banish', from: 'handOrDiscard', optional: true }),
  },
  voidthirster: everyTurn({ power: 1 }),

  // Monsters
  'avatar-of-the-fallen': {
    unbanishable: true,
    steps: always({
      do: 'takeFree',
      types: ['hero', 'construct', 'monster'],
      from: 'row',
      to: 'discard',
      optional: true,
    }),
  },
  'earth-tyrant': { steps: gain({ draw: 2 }) },
  mephit: { steps: always({ do: 'banish', from: 'row', optional: true }) },
  'mistake-of-creation': {
    steps: always(
      { do: 'banish', from: 'row', optional: true },
      { do: 'banish', from: 'discard', optional: true },
    ),
  },
  'samaels-trickster': { steps: gain({ runes: 1 }) },
  'tormented-soul': { steps: gain({ draw: 1 }) },
  'wind-tyrant': { steps: gain({ runes: 3 }) },
  // The rest of these rewards targets opponents, who have no hand or Constructs in solo.
  'corrosive-widow': {},
  'sea-tyrant': {},
  'xeron-duke-of-lies': {},

  // Return of the Fallen: Enlightened
  'adayu-the-chosen': {
    steps: always({
      do: 'takeFree',
      types: ['hero', 'construct', 'monster'],
      from: 'row',
      to: 'discard',
      optional: false,
    }),
  },
  'arha-sensei': {
    steps: always({
      do: 'banish',
      from: 'hand',
      optional: false,
      then: [{ do: 'takeFree', types: ['hero'], from: 'piles', to: 'hand', optional: false }],
    }),
  },
  'askara-of-fate': {
    fate: (_state, source) => [
      {
        do: 'chooseOne',
        card: source,
        choices: [
          { label: 'Draw a card', steps: [{ do: 'gain', draw: 1 }] },
          { label: "Don't draw", steps: [] },
        ],
      },
    ],
    steps: always({ do: 'gain', draw: 2 }, { do: 'banish', from: 'row', optional: true }),
  },
  'dharthas-retreat': {},
  'eternal-askara': {
    steps: always({ do: 'banish', from: 'row', optional: false, monsterHonor: 3 }),
  },
  'hectic-scribe': {
    steps: always({ do: 'gain', draw: 2 }, { do: 'discardToDraw', draw: 0 }, { do: 'discardToDraw', draw: 0 }),
  },

  // Return of the Fallen: Lifebound
  'dandelion-witch': {
    steps: (state) => [
      { do: 'gain', draw: 1, honor: lifeboundPlayed(state) },
      { do: 'waitForLifebound', honor: 1 },
    ],
  },
  'great-omen-raven': { steps: always({ do: 'fillDeck' }, { do: 'nameCard', honor: 3 }) },
  'lunar-stag': {
    steps: (_state, source) => [
      {
        do: 'chooseOne',
        card: source,
        choices: [
          { label: 'Gain 2 Runes', steps: [{ do: 'gain', runes: 2 }] },
          { label: 'Gain 2 Honor', steps: [{ do: 'gain', honor: 2 }] },
        ],
      },
    ],
  },
  'nairi-henge-queen': { steps: gain({ honor: 5 }) },
  serpentcall: {
    everyTurn: [{ gain: { runes: 2 } }],
    abilities: [
      {
        label: 'Acquire a Hero in the Void',
        available: (state) => state.void.some((card) => canBuy(state, card, 'hero')),
        steps: always({ do: 'buyFromVoid', type: 'hero', optional: false }),
      },
    ],
  },
  'stone-circle': {
    fate: always({
      do: 'takeFree',
      types: ['hero'],
      only: 'mystic',
      from: 'piles',
      to: 'deckTop',
      optional: true,
    }),
  },

  // Return of the Fallen: Mechana
  'battery-monk': { steps: always({ do: 'discount', runes: 1 }, { do: 'gain', draw: 1 }) },
  'combustion-idol': {
    everyTurn: [{ gain: { draw: 1 }, times: (state) => (mechanaConstructs(state) >= 3 ? 1 : 0) }],
  },
  'dimension-diver': { steps: always({ do: 'gain', runes: 2 }, { do: 'allMechana' }) },
  'project-alpha': {
    abilities: [
      {
        label: 'Acquire a Hero or Construct for free',
        available: (state) => {
          const limit = mechanaConstructs(state);
          return buyable(state).some((card) => {
            const { cost } = definition(state, card);
            return cost !== null && 'runes' in cost && cost.runes <= limit;
          });
        },
        steps: (state) => [
          {
            do: 'takeFree',
            types: ['hero', 'construct'],
            maxCost: mechanaConstructs(state),
            from: 'rowOrPiles',
            to: 'discard',
            optional: false,
          },
        ],
      },
    ],
  },
  reclamax: {
    fate: always({ do: 'constructToHand' }),
    abilities: [
      {
        label: 'Discard this to acquire a Mechana Construct in the Void',
        available: (state) =>
          state.void.some((card) => isMechanaConstruct(state, card) && canBuy(state, card, 'construct')),
        steps: (_state, source) => [
          { do: 'discardConstruct', card: source },
          { do: 'buyFromVoid', type: 'construct', mechana: true, optional: false },
        ],
      },
    ],
  },
  'socket-altar': {},

  // Return of the Fallen: Void
  'arbiter-of-fate': {
    fate: always({ do: 'banish', from: 'handOrDiscard', optional: true }),
    steps: always({ do: 'gain', draw: 1 }, { do: 'banish', from: 'handOrDiscard', optional: true }),
  },
  'black-hole': {
    abilities: [
      {
        label: 'Banish a card from your Hand to gain 1 Power',
        available: (state) => state.hand.length > 0,
        steps: always({ do: 'banish', from: 'hand', optional: false, then: [{ do: 'gain', power: 1 }] }),
      },
    ],
  },
  'black-watch-elite': {
    steps: always({ do: 'gain', power: 3 }, { do: 'banish', from: 'handOrDiscard', optional: true }),
  },
  deathseeker: { steps: gain({ power: 2 }), banishHonor: 3 },
  'guardian-of-sadranis': {
    steps: always({ do: 'gain', power: 1 }, { do: 'waitForMonster', honor: 2 }),
  },
  'sadranis-dark-emissary': {
    steps: always(
      { do: 'gain', power: 3 },
      { do: 'buyFromVoid', type: 'monster', to: 'centerBottom', optional: true },
    ),
  },

  // Return of the Fallen: Monsters
  'doom-weeper': { steps: gain({ runes: 2 }) },
  'ravenous-gorph': {
    fate: (_state, source, neighbors) => neighbors.map((card) => ({ do: 'banishNeighbor', card, by: source })),
    steps: (_state, _source, neighbors) => [{ do: 'banish', from: 'row', among: neighbors, optional: true }],
  },
  'samael-the-fallen': { unbanishable: true },
  'sordid-asp': { steps: always({ do: 'steal', amount: 2 }) },
  // Honor only: the rest targets opponents.
  'bazu-duke-of-scorn': {},
  'fire-tyrant': {},
  'vaultbreaker-wurm': {},
};
