import type { SetId } from './types.ts';

export interface CardSet {
  id: SetId;
  /** Also the name of its rows in the CSV. */
  name: string;
  /** Always in the game. It brings the starter cards and the always-available piles. */
  base?: true;
  /** On for a player who has not chosen yet. */
  suggested?: true;
  /** Its printing replaces that of any other set in play, but the other set's number of copies counts. */
  reprints?: true;
}

/**
 * Every set that can be played, in the order its cards are numbered. Add new ones at the end:
 * saved games depend on the order.
 */
export const SETS: readonly CardSet[] = [
  { id: 'fourth-edition', name: 'Fourth Edition', base: true, suggested: true },
  { id: 'return-of-the-fallen', name: 'Return of the Fallen' },
  { id: 'storm-of-souls', name: 'Storm of Souls' },
  { id: 'eternal', name: 'Eternal', suggested: true, reprints: true },
];

export const BASE_SETS: readonly SetId[] = SETS.filter(({ base }) => base).map(({ id }) => id);
export const SUGGESTED_SETS: readonly SetId[] = SETS.filter(({ suggested }) => suggested).map(({ id }) => id);
export const ALL_SETS: readonly SetId[] = SETS.map(({ id }) => id);

/** "Fourth Edition + Return of the Fallen" */
export const setNames = (sets: readonly SetId[]) =>
  SETS.filter(({ id }) => sets.includes(id)).map(({ name }) => name).join(' + ');

/** Whether these sets can be played together: known, in order, once each, with every base set. */
export function isPlayable(sets: unknown): sets is readonly SetId[] {
  if (!Array.isArray(sets)) return false;
  const known = ALL_SETS.filter((id) => sets.includes(id));
  return known.length === sets.length && known.every((id, index) => id === sets[index]) && BASE_SETS.every((id) => sets.includes(id));
}
