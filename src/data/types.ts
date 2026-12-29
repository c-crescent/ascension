export const CARD_TYPES = ['hero', 'construct', 'monster', 'event'] as const;
export type CardType = (typeof CARD_TYPES)[number];

export const FACTIONS = ['enlightened', 'lifebound', 'mechana', 'void'] as const;
export type Faction = (typeof FACTIONS)[number];

export type Cost = { runes: number } | { power: number };

export const SET_IDS = ['fourth-edition', 'return-of-the-fallen', 'storm-of-souls', 'eternal'] as const;
export type SetId = (typeof SET_IDS)[number];

/** center: shuffled deck. starter: the player's first deck. always: the always-available piles. */
export type Pile = 'center' | 'starter' | 'always';

export interface CardDef {
  /** The same for every printing of a card, so rules can look for it. */
  id: string;
  set: SetId;
  name: string;
  type: CardType;
  faction: Faction | null;
  /** A Monster that stays in front of the player until they banish it for its effect. */
  trophy?: true;
  /** null for starter cards, which cannot be acquired, and Events. */
  cost: Cost | null;
  /** End-of-game value. 0 for Monsters, Events and starter cards. */
  honor: number;
  /** Honor for defeating a Monster. null for other cards. */
  rewardHonor: number | null;
  pile: Pile;
  copies: number;
  text: string;
}
