import type { SetId } from './types.ts';

export interface CardSet {
  id: SetId;
  /** Also the name of its rows in the CSV. */
  name: string;
  /** Brings the starter cards, Mystic, Heavy Infantry and Cultist to every game, even when its other cards are off. */
  base?: true;
  /** Its printing replaces that of any other set in play, but the other set's number of copies counts. */
  reprints?: true;
}

/**
 * Every set that can be played, in the order its cards are numbered. Add new ones at the end:
 * saved games depend on the order.
 */
export const SETS: readonly CardSet[] = [
  { id: 'fourth-edition', name: 'Fourth Edition', base: true },
  { id: 'return-of-the-fallen', name: 'Return of the Fallen' },
  { id: 'storm-of-souls', name: 'Storm of Souls' },
  { id: 'eternal', name: 'Eternal', reprints: true },
  { id: 'immortal-heroes', name: 'Immortal Heroes' },
];

export const BASE_SETS: readonly SetId[] = SETS.filter(({ base }) => base).map(({ id }) => id);
export const ALL_SETS: readonly SetId[] = SETS.map(({ id }) => id);

/** What the player switches on or off for a new game. The sets of a package go together. */
export interface Package {
  sets: readonly SetId[];
  /** On for a player who has not chosen yet. */
  suggested?: true;
}
export const PACKAGES: readonly Package[] = [
  { sets: ['fourth-edition', 'return-of-the-fallen'], suggested: true },
  { sets: ['storm-of-souls', 'immortal-heroes'] },
  { sets: ['eternal'], suggested: true },
];

/** The sets of these packages, in order. */
export const setsOf = (packages: readonly Package[]): readonly SetId[] =>
  ALL_SETS.filter((id) => packages.some(({ sets }) => sets.includes(id)));
/** The packages that have any of these sets. A choice from before there were packages may have only a part of one. */
export const packagesOf = (sets: readonly SetId[]) => PACKAGES.filter((one) => one.sets.some((id) => sets.includes(id)));
export const SUGGESTED_SETS: readonly SetId[] = setsOf(PACKAGES.filter(({ suggested }) => suggested));

/** The Events can have a pile of their own only with these sets: Immortal Heroes brings the New Event cards. */
export const canHaveEventPile = (sets: readonly SetId[]) => sets.includes('immortal-heroes');

/** "Fourth Edition + Return of the Fallen" */
export const setNames = (sets: readonly SetId[]) =>
  SETS.filter(({ id }) => sets.includes(id)).map(({ name }) => name).join(' + ');

/**
 * Whether these sets can be played together: at least one, known, in order and once each. A saved game may have
 * a choice that a new one cannot have.
 */
export function isPlayable(sets: unknown): sets is readonly SetId[] {
  if (!Array.isArray(sets)) return false;
  const known = ALL_SETS.filter((id) => sets.includes(id));
  return sets.length > 0 && known.length === sets.length && known.every((id, index) => id === sets[index]);
}
