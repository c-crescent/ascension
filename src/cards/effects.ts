import type { Faction } from '../data/types.ts';
import { isMechanaConstruct } from '../engine/moves.ts';
import type { CardId, GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import type { Step } from '../engine/steps.ts';

type StepMaker = (state: GameState, source: CardId) => Step[];

/** A Construct effect that costs something, so the player decides. Once per turn. */
export interface Ability {
  label: string;
  /** Runes to pay. Runes limited to Mechana Constructs cannot pay for this. */
  runes?: number;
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
 * Effects that react to other events are in src/engine: Voidthirster and Rocket Courier in
 * moves.ts, Burrower Mark II and the waiting Lycanthrope bonus in game.ts.
 */
export interface CardEffect {
  steps?: StepMaker;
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
        times: (state) => state.constructs.filter((card) => isMechanaConstruct(state, card)).length,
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
};
