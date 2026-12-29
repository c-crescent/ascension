import type { CardType, Faction } from '../data/types.ts';
import { buyable, controls, isLifebound, isMechanaConstruct, whyUnaffordable } from '../engine/moves.ts';
import type { CardId, GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import type { Gain, Step } from '../engine/steps.ts';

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
  /** For a Trophy: it is not banished, but works once per turn. */
  stays?: true;
}

/** A free effect of a Construct or an Ongoing Trophy. It happens by itself, as early in the turn as it can. */
export interface EveryTurn {
  gain: Gain;
  /** How often it has been earned this turn, if not simply once. It may grow during the turn. */
  times?: (state: GameState) => number;
}

/**
 * steps: what a Hero does when played, or what a Monster gives when defeated. A Monster's
 * Honor comes from its definition, not from here.
 *
 * Effects that react to something else are in src/engine. When a card is acquired or defeated:
 * Voidthirster, Rocket Courier, Stone Circle, Eye of Destiny, Workshop Gargoyle, Canopic Jar and
 * Samael the Fallen, in moves.ts. When a card is played: ON_MECHANA, P.R.I.M.E. and the bonuses that
 * wait for a Lifebound Hero, a Mystic or a Heavy Infantry, in game.ts, with Dhartha's Retreat.
 * What an Event does while it is the current one is wherever currentEvent() is asked for.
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
  /** What a Trophy does when banished, or for an Event, what a Fanatic does while it is the current one. */
  trophy?: Ability;
}

/** Heroes that Faithful Guide and Temple of Arha look for. */
export const HELPERS: readonly string[] = ['mystic', 'heavy-infantry'];

const gain = (amounts: Gain): StepMaker => () => [{ do: 'gain', ...amounts }];
const again = (state: GameState, source: CardId) =>
  state.played.find((card) => card !== source && definition(state, card).id === 'wandering-askara');
const always = (...steps: Step[]): StepMaker => () => steps;
const everyTurn = (amounts: Gain): CardEffect => ({ everyTurn: [{ gain: amounts }] });

function playedLifebound(state: GameState, except?: CardId): boolean {
  return state.played.some((card) => card !== except && isLifebound(state, card));
}

const lifeboundPlayed = (state: GameState) =>
  state.played.filter((card) => isLifebound(state, card)).length;

const playedHelper = (state: GameState) =>
  state.played.some((card) => HELPERS.includes(definition(state, card).id));

/** Now, if another Lifebound Hero was played this turn, or as soon as one is. */
const unite = (state: GameState, source: CardId, amounts: Gain): Step =>
  playedLifebound(state, source) ? { do: 'gain', ...amounts } : { do: 'waitForUnite', gain: amounts };

const eventIs = (state: GameState, faction: Faction) =>
  state.event !== null && definition(state, state.event).faction === faction;

/** Echo: whether there is a Void card in the discard pile. */
const echoes = (state: GameState) => state.discard.some((card) => definition(state, card).faction === 'void');

/** Up to two cards from the hand or discard pile. handPower: Power for each one from the hand. */
const banishTwo = (handPower = 0): Step => {
  const banish = { do: 'banish', from: 'handOrDiscard', optional: true, handPower } as const;
  return { ...banish, then: [banish] };
};

const banishForMore = (amounts: Gain): StepMaker =>
  always({ do: 'gain', ...amounts }, { do: 'banish', from: 'hand', optional: true, then: [{ do: 'gain', runes: amounts.runes && 1, power: amounts.power && 1 }] });

const trophy = (label: string, amounts: Gain): CardEffect => ({ trophy: { label, steps: gain(amounts) } });

const edge = (other: string): CardEffect => ({
  everyTurn: [{ gain: { power: 2 } }, { gain: { power: 2 }, times: (state) => Math.min(1, controls(state, other).length) }],
});

const mechanaConstructs = (state: GameState) =>
  state.constructs.filter((card) => isMechanaConstruct(state, card)).length;

const canBuy = (state: GameState, card: CardId, type: CardType) =>
  definition(state, card).type === type && whyUnaffordable(state, card) === null;

function constructFactions(state: GameState): Set<Faction | null> {
  return new Set(state.constructs.map((card) => definition(state, card).faction));
}

const defeatFree = (maxCost?: number): StepMaker =>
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

  // Storm of Souls, some of them also in Eternal: Enlightened
  'elder-skeptic': { steps: always({ do: 'gain', draw: 2 }, { do: 'discardToDraw', draw: 0 }) },
  'elemental-adept': {
    steps: (state) => [
      { do: 'gain', draw: eventIs(state, 'enlightened') ? 2 : 1 },
      { do: 'banish', from: 'row', optional: true },
    ],
  },
  'nook-hound': {
    fate: always({ do: 'peek' }),
    steps: always({ do: 'peek' }, { do: 'gain', draw: 1 }),
  },
  prodigal: { steps: defeatFree(3) },
  'raj-psionic-master': {
    steps: always({ do: 'banish', from: 'hand', type: 'hero', heroWorth: 2, optional: false }),
  },
  'tower-askara': {
    steps: always({ do: 'gain', draw: 3 }, { do: 'discardToDraw', draw: 0, orEnlightened: true }),
  },
  'dreamers-glass': {
    abilities: [
      {
        label: 'Put a card from your Hand under this to draw a card',
        available: (state) => state.hand.length > 0,
        steps: (_state, source) => [{ do: 'putUnder', card: source }],
      },
    ],
  },
  'eye-of-destiny': {},
  'treasures-of-the-study': {
    abilities: [
      {
        label: 'Discard two cards to gain 3 Honor',
        available: (state) => state.hand.length >= 2,
        steps: always({ do: 'discardToDraw', draw: 0 }, { do: 'discardToDraw', draw: 0 }, { do: 'gain', honor: 3 }),
      },
    ],
  },

  // Storm of Souls: Lifebound
  'aiyanas-messenger': { steps: always({ do: 'gain', runes: 1 }, { do: 'discount', runes: 1, on: 'hero' }) },
  'avatar-of-aiyana': { steps: always({ do: 'gain', runes: 2 }, { do: 'heroesForHonor' }) },
  granger: {
    steps: (state, source) => [{ do: 'gain', runes: 1, honor: 1 }, unite(state, source, { runes: 1, honor: 1 })],
  },
  'honey-siren': {
    fate: always({ do: 'heroToDeck' }),
    steps: (_state, source) => [{ do: 'gain', runes: 2 }, { do: 'waitForHero', by: source }],
  },
  lionheart: { steps: (state, source) => [{ do: 'gain', honor: 3 }, unite(state, source, { draw: 1 })] },
  'snake-shaman': {
    steps: (state, source) => [
      { do: 'gain', runes: eventIs(state, 'lifebound') ? 2 : 1 },
      { do: 'waitForTrade', by: source },
    ],
  },
  starchild: { steps: gain({ runes: 1, honor: 1, draw: 1 }) },
  'syril-runic-alpha': {
    steps: (state, source) => [{ do: 'gain', runes: 3 }, unite(state, source, { power: 3 })],
  },
  everbloom: everyTurn({ honor: 1 }),

  // Storm of Souls: Mechana
  'brazer-drone': { steps: always({ do: 'gain', runes: 1 }, { do: 'constructToHand' }) },
  'grease-monk': { steps: always({ do: 'gain', runes: 1 }, { do: 'discount', runes: 1 }) },
  'p-r-i-m-e': {
    steps: (state, source) =>
      buyable(state).some((card) => definition(state, card).type === 'construct')
        ? [
            {
              do: 'chooseOne',
              card: source,
              choices: [
                {
                  label: 'Acquire a Construct for free',
                  steps: [{ do: 'takeFree', types: ['construct'], from: 'rowOrPiles', to: 'discard', optional: false }],
                },
                { label: 'Gain 3 Runes', steps: [{ do: 'gain', runes: 3 }] },
              ],
            },
          ]
        : [{ do: 'gain', runes: 3 }],
  },
  'scrap-flinger': {
    steps: always({ do: 'gain', power: 2 }, { do: 'destroy', optional: true, then: [{ do: 'gain', power: 2 }] }),
  },
  'autobuilder-5-0': {
    abilities: [
      {
        label: 'Destroy this to pay 2 Runes less for your next Mechana Construct',
        steps: (_state, source) => [
          { do: 'destroyThis', card: source },
          { do: 'discount', runes: 2, on: 'mechana' },
        ],
      },
    ],
  },
  'cog-maw': {
    abilities: [
      {
        label: 'Destroy a Mechana Construct to gain Runes',
        available: (state) => mechanaConstructs(state) > 0,
        steps: (state) => [
          {
            do: 'destroy',
            mechana: true,
            optional: false,
            then: [{ do: 'gain', runes: eventIs(state, 'mechana') ? 2 : 1 }],
          },
        ],
      },
    ],
  },
  'dream-machine': {
    fate: always({ do: 'pickUp', optional: true }),
    abilities: [
      {
        label: 'Return another Mechana Construct to your Hand',
        available: (state, source) => state.constructs.some((card) => card !== source && isMechanaConstruct(state, card)),
        steps: (_state, source) => [{ do: 'pickUp', mechana: true, except: source, optional: false }],
      },
    ],
  },
  'personal-wormhole': {},
  synchronizer: {},
  'weapon-303v': {},

  // Storm of Souls: Void
  abolisher: { steps: banishForMore({ runes: 1 }) },
  'emri-soulslayer': {
    fate: always(banishTwo()),
    steps: always({ do: 'gain', power: 4 }, banishTwo(1)),
  },
  nihilmancer: { steps: banishForMore({ power: 2 }) },
  shadowcaster: {
    steps: (state) => [
      { do: 'gain', draw: 1 },
      { do: 'banish', from: 'hand', optional: true, then: [{ do: 'gain', draw: 1 }] },
      ...(eventIs(state, 'void') ? [{ do: 'banish', from: 'discard', optional: true } as const] : []),
    ],
  },
  'soul-assassin': { steps: always({ do: 'gain', power: 2 }, { do: 'waitForMonster', runes: 2 }) },
  'void-militia': { steps: always({ do: 'gain', power: 1 }, { do: 'discountMonster', power: 1 }) },
  'canopic-jar': everyTurn({ power: 1 }),
  'penumbral-edge': edge('umbral-edge'),
  'umbral-edge': edge('penumbral-edge'),

  // Storm of Souls: Monsters
  fanatic: {},
  'fettered-soul': { steps: always({ do: 'banish', from: 'row', optional: true }) },
  'hoarding-tyrant': trophy('Gain 2 Runes', { runes: 2 }),
  'hoarding-whelp': trophy('Gain 1 Power', { power: 1 }),
  minotaur: trophy('Draw a card', { draw: 1 }),
  nemesis: {
    fate: (_state, source) => [{ do: 'banishEvent', by: source }],
    steps: always({ do: 'trophyFromVoid', upTo: 3 }),
  },
  'tarik-the-trickster': { steps: (_state, source) => [{ do: 'copyFromRow', source }] },
  'unchained-fates': trophy('Draw two cards', { draw: 2 }),
  // Honor only: the rest targets opponents.
  'noxious-soul': {},
  'polaris-demon': {},
  'vandal-soul': {},

  // Storm of Souls: Events
  'arha-rising': trophy('Draw a card', { draw: 1 }),
  // Its Trophy saves a Construct from the Nemesis. See savior() in opponents.ts.
  'hedron-rising': {},
  'ogo-rising': trophy('Gain 1 Rune', { runes: 1 }),
  'rise-of-the-cult': trophy('Gain 1 Honor', { honor: 1 }),
  'void-rising': {
    trophy: {
      label: 'Banish a card in your Hand or Discard Pile',
      available: (state) => state.hand.length + state.discard.length > 0,
      steps: always({ do: 'banish', from: 'handOrDiscard', optional: false }),
    },
  },

  // Eternal: Enlightened
  'arha-medium': {
    steps: (_state, source) => [
      {
        do: 'chooseOne',
        card: source,
        choices: [
          {
            label: 'Banish it to acquire a Mystic or Heavy Infantry',
            steps: [
              {
                do: 'banishPlayed',
                card: source,
                then: [{ do: 'takeFree', types: ['hero'], from: 'piles', to: 'hand', optional: false }],
              },
            ],
          },
          { label: 'Keep it', steps: [] },
        ],
      },
    ],
  },
  'faithful-guide': {
    steps: (state) => [
      { do: 'gain', draw: 1 },
      playedHelper(state) ? { do: 'gain', honor: 2 } : { do: 'waitForHelper', honor: 2 },
    ],
  },
  'fist-of-the-dragon': {
    // The banished card is replaced at once, so this has to be ready before.
    steps: always({ do: 'gain', draw: 1 }, { do: 'defeatNext' }, { do: 'banish', from: 'row', optional: false }),
  },
  'piercing-eye': {
    everyTurn: [{ gain: { draw: 1 }, times: (state) => Math.min(1, state.rowMonstersDefeated) }],
  },
  'temple-of-arha': { everyTurn: [{ gain: { draw: 1 }, times: (state) => (playedHelper(state) ? 1 : 0) }] },

  // Eternal: Lifebound
  'animus-of-the-wild': { steps: always({ do: 'gain', runes: 2 }, { do: 'discount', runes: 1, on: 'hero' }) },
  'cheerful-consort': { steps: gain({ honor: 1, draw: 1 }) },
  'kiri-meadow-witch': { steps: (state, source) => [{ do: 'gain', draw: 1 }, unite(state, source, { honor: 5 })] },
  'teyn-wolf-king': { steps: (state, source) => [{ do: 'gain', runes: 4 }, unite(state, source, { power: 4 })] },

  // Eternal: Mechana
  'kor-master-innovator': {
    steps: (state) => [{ do: 'gain', power: 4, draw: state.constructs.length >= 2 ? 2 : 0 }],
  },
  'plasma-cannon': {
    abilities: [
      {
        label: 'Acquire or defeat a card in the Center Row for free',
        available: (state) => mechanaConstructs(state) >= 4 && state.row.some((card) => card !== null),
        steps: always({
          do: 'takeFree',
          types: ['hero', 'construct', 'monster'],
          from: 'row',
          to: 'discard',
          optional: false,
        }),
      },
    ],
  },
  'processing-hub': {
    everyTurn: [{ gain: { runes: 2 }, times: (state) => (mechanaConstructs(state) >= 3 ? 1 : 0) }],
  },
  'workshop-gargoyle': {},

  // Eternal: Void
  'shadowblade-sentry': { steps: (state) => [{ do: 'gain', power: 3, draw: echoes(state) ? 1 : 0 }] },
  voidspeaker: { steps: (state) => [{ do: 'gain', power: 2, runes: echoes(state) ? 3 : 0 }] },

  // Eternal: Monsters
  'delirium-pixies': { steps: gain({ runes: 3 }) },
  'haunting-specter': { steps: always(banishTwo()) },
  'lagoon-troll': { steps: gain({ draw: 1 }) },
  phasefiend: { steps: always({ do: 'banish', from: 'handOrDiscard', optional: true }) },
  'samael-eternal-sinner': { steps: always({ do: 'revealCenter', count: 3 }) },
  tidestalker: {},
  // Honor only: the rest targets opponents.
  'protean-sea-slug': {},
  'tectonic-thrasher': {},

  // Immortal Heroes: Enlightened
  'aaron-the-godslayer': { steps: defeatFree() },
  'askara-of-souls': { steps: gain({ gems: 1 }) },
  'elan-soul-marshal': { steps: gain({ gems: 1, draw: 1 }) },
  'temple-guardian': {
    steps: (state, source) => [...defeatFree(5)(state, source, []), ...(eventIs(state, 'enlightened') ? [{ do: 'gain', draw: 1 } as const] : [])],
  },
  'wandering-askara': {
    steps: (state, source) => {
      const other = again(state, source);
      const isPlayed = state.played.includes(source);
      return [
        { do: 'gain', draw: 1 },
        { do: 'banish', from: 'row', optional: true },
        ...(other === undefined || !isPlayed
          ? []
          : [
              {
                do: 'chooseOne' as const,
                card: source,
                choices: [
                  { label: 'Banish both for another turn after this one', steps: [{ do: 'banishPlayed' as const, card: other, then: [{ do: 'extraTurn' as const, banish: source }] }] },
                  { label: 'Keep both', steps: [] },
                ],
              },
            ]),
      ];
    },
  },

  // Immortal Heroes: Lifebound
  'sabre-the-moonlit': {
    steps: (state, source) => {
      const all = { runes: 1, honor: 1, power: 1, draw: 1 };
      return [{ do: 'gain', ...all }, unite(state, source, all)];
    },
  },
  'spider-witch': { steps: (state, source) => [{ do: 'gain', honor: 2 }, unite(state, source, { gems: 1 })] },
  'stone-circle-elder': {
    steps: (state, source) => [...heroToDeck(5)(state, source, []), ...(eventIs(state, 'lifebound') ? [{ do: 'gain', draw: 1 } as const] : [])],
  },
  'wolf-acolyte': { steps: (state, source) => [{ do: 'gain', runes: 1 }, unite(state, source, { draw: 1 })] },
  'beast-staff': {
    everyTurn: [{ gain: { power: 1 } }],
    abilities: [
      {
        label: 'Pay 1 Rune to reveal the top card of your Deck and gain its Honor',
        runes: 1,
        available: (state) => state.deck.length + state.discard.length > 0,
        steps: always({ do: 'honorOfTop' }),
      },
    ],
  },
  'the-world-tree': {
    abilities: [
      {
        label: 'Turn up to 5 Runes into Honor',
        available: (state) => state.runes > 0,
        steps: (state, source) => [
          {
            do: 'chooseOne',
            card: source,
            about: 'spend',
            choices: Array.from({ length: Math.min(5, state.runes) }, (_, index) => ({ label: String(index + 1), steps: [{ do: 'spend' as const, runes: index + 1 }] })),
          },
        ],
      },
    ],
  },

  // Immortal Heroes: Mechana
  'energy-monk': { steps: always({ do: 'gain', power: 2 }, { do: 'pickUp', optional: true }) },
  'hedron-pyromaniac': {
    steps: always({ do: 'gain', runes: 2 }, { do: 'destroy', optional: true, then: [{ do: 'gain', gems: 1 }] }),
  },
  'astrolabe-trx': {},
  'driller-mark-iv': {},
  recyclicrab: {},
  repurposer: {},
  'spark-sprayer': {
    abilities: [
      {
        label: 'Destroy a Mechana Construct to gain Power',
        available: (state) => mechanaConstructs(state) > 0,
        steps: (state) => [
          { do: 'destroy', mechana: true, optional: false, then: [{ do: 'gain', power: eventIs(state, 'mechana') ? 2 : 1 }] },
        ],
      },
    ],
  },

  // Immortal Heroes: Void
  'belthar-soul-collector': { steps: always({ do: 'gain', power: 3 }, { do: 'waitForMonster', runes: 3 }) },
  'deathsworn-warrior': {
    fate: always({ do: 'banish', from: 'handOrDiscard', optional: true }),
    steps: (_state, source) => [
      { do: 'gain', power: 1 },
      {
        do: 'banish',
        from: 'handOrDiscard',
        optional: true,
        then: [
          {
            do: 'chooseOne',
            card: source,
            choices: [
              { label: 'Banish it to banish a second card', steps: [{ do: 'banishPlayed', card: source, then: [{ do: 'banish', from: 'handOrDiscard', optional: false }] }] },
              { label: 'Keep it', steps: [] },
            ],
          },
        ],
      },
    ],
  },
  'soul-shaper': {
    steps: (state, source) => [
      { do: 'banish', from: eventIs(state, 'void') ? 'handOrDiscard' : 'hand', orPlayed: source, optional: true, then: [{ do: 'gain', gems: 1 }] },
    ],
  },
  'trophy-hunter': { steps: always({ do: 'gain', power: 2 }, { do: 'discountMonster', power: 1, trophy: true }) },
  'void-avenger': { steps: always({ do: 'gain', power: 3 }, { do: 'waitForMonster', gems: 1 }) },
  'orb-of-nyx': everyTurn({ power: 3 }),

  // Immortal Heroes: Monsters
  'akam-the-genie': {
    trophy: {
      label: 'Use a Wish for 2 Runes or 2 Power',
      stays: true,
      steps: (_state, source) => [
        {
          do: 'chooseOne',
          card: source,
          about: 'wish',
          choices: [
            { label: 'Gain 2 Runes', steps: [{ do: 'wish', card: source }, { do: 'gain', runes: 2 }] },
            { label: 'Gain 2 Power', steps: [{ do: 'wish', card: source }, { do: 'gain', power: 2 }] },
          ],
        },
      ],
    },
  },
  'cackling-jackal': trophy('Gain 1 Rune', { runes: 1 }),
  growmites: {},
  'kythis-rebel-godling': everyTurn({ gems: 1 }),
  'nothing-man': trophy('Gain a Soul Gem', { gems: 1 }),
  // Honor only: the rest targets opponents.
  'acidic-crawler': {},

  // Immortal Heroes: Events
  annihilation: trophy('Gain 1 Power', { power: 1 }),
  'cosmic-protocol': {
    trophy: { label: 'Pay 2 Runes less for your next Mechana Construct', steps: always({ do: 'discount', runes: 2, on: 'mechana' }) },
  },
  'moment-of-clarity': {
    trophy: {
      label: 'Banish a card in your Hand to acquire a Mystic',
      available: (state) => state.hand.length > 0,
      steps: always({
        do: 'banish',
        from: 'hand',
        optional: false,
        then: [{ do: 'takeFree', types: ['hero'], only: 'mystic', from: 'piles', to: 'hand', optional: false }],
      }),
    },
  },
  'souls-unbound': {
    trophy: {
      label: 'Discard a card to gain a Soul Gem',
      available: (state) => state.hand.length > 0,
      steps: always({ do: 'discardToDraw', draw: 0, gems: 1 }),
    },
  },
  'the-great-eclipse': { trophy: { label: 'Name a Hero to make it Lifebound this turn', steps: always({ do: 'nameLifebound' }) } },
  'new-event': {},

  // Immortal Heroes: Soul Gems. Most say the same as the Hero with their name.
  ...Object.fromEntries(
    [
      'arbiter-of-fate', 'arha-initiate', 'arha-templar', 'ascetic-of-the-lidless-eye', 'askara-of-fate', 'avatar-golem', 'demon-slayer',
      'dimension-diver', 'great-omen-raven', 'landtalker', 'lifebound-initiate', 'master-dhartha', 'reactor-monk', 'seer-of-the-forked-path',
      'shade-of-the-black-watch', 'spike-vixen', 'void-initiate', 'wolf-shaman',
    ].map((id): [string, CardEffect] => [
      `gem-${id}`,
      { steps: (state, source, neighbors) => EFFECTS[id]!.steps!(state, source, neighbors) },
    ]),
  ),
  'gem-druids-of-the-stone-circle': { steps: heroToDeck(3) },
  'gem-mechana-initiate': {
    steps: (_state, source) => [
      {
        do: 'chooseOne',
        card: source,
        choices: [
          { label: 'Gain 1 Rune', steps: [{ do: 'gain', runes: 1 }] },
          { label: 'Gain 1 Power', steps: [{ do: 'gain', power: 1 }] },
        ],
      },
    ],
  },
  // Unlike the Hero, it only looks back.
  'gem-runic-lycanthrope': { steps: (state) => [{ do: 'gain', runes: 2, power: playedLifebound(state) ? 2 : 0 }] },
};
