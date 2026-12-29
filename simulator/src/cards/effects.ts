/**
 * What each card does when played (Heroes), used once per turn (Constructs), or defeated
 * (Monsters). A Monster's Honor comes from its definition, not from here.
 * Cards missing from this list still need their effect: see handoff step 3.
 */
export interface Effect {
  runes?: number;
  power?: number;
  honor?: number;
  draw?: number;
}

export const EFFECTS: Readonly<Record<string, Effect>> = {
  // Starter and always available
  apprentice: { runes: 1 },
  militia: { power: 1 },
  mystic: { runes: 2 },
  'heavy-infantry': { power: 2 },
  cultist: {},

  // Heroes
  'arha-initiate': { draw: 1 },
  'ascetic-of-the-lidless-eye': { draw: 2 },
  'master-dhartha': { draw: 3 },
  'flytrap-witch': { honor: 2, draw: 1 },
  landtalker: { runes: 3 },
  'lifebound-initiate': { runes: 1, honor: 1 },
  'wolf-shaman': { runes: 1, draw: 1 },
  'mechana-initiate': { runes: 1, power: 1 },
  'demon-slayer': { power: 3 },
  'emri-one-with-the-void': { power: 4 },
  'spike-vixen': { power: 1, draw: 1 },

  // Constructs
  muramasa: { power: 3 },
  'shadow-star': { power: 1 },

  // Monsters
  'earth-tyrant': { draw: 2 },
  'samaels-trickster': { runes: 1 },
  'tormented-soul': { draw: 1 },
  'wind-tyrant': { runes: 3 },
  // The rest of these rewards targets opponents, who have no hand or Constructs in solo.
  'corrosive-widow': {},
  'sea-tyrant': {},
  'xeron-duke-of-lies': {},
};
