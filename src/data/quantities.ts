/**
 * Quantities the CSV does not give, from the Fourth Edition rulebook (p1 and p3)
 * and the Storm of Souls one (Fanatic).
 * Starter quantities are per player.
 */
export const FIXED_QUANTITIES: Readonly<Record<string, number>> = {
  apprentice: 8,
  militia: 2,
  mystic: 20,
  'heavy-infantry': 20,
  cultist: 1,
  fanatic: 6,
  // For each set in the game, except reprints. From the Immortal Heroes rulebook.
  'new-event': 5,
};
