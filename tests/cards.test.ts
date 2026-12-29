import { describe, expect, it } from 'vitest';
import { CARDS as ALL_CARDS } from '../src/data/cards.generated.ts';
import type { CardDef, Pile } from '../src/data/types.ts';

const CARDS = ALL_CARDS.filter((card) => card.set === 'fourth-edition');
const inPile = (pile: Pile) => CARDS.filter((card) => card.pile === pile);
const copies = (cards: readonly CardDef[]) => cards.reduce((sum, card) => sum + card.copies, 0);
const byId = (id: string) => CARDS.find((card) => card.id === id);

describe('Fourth Edition card data', () => {
  it('has 53 cards: 2 starter, 3 always available, 48 center', () => {
    expect(CARDS).toHaveLength(53);
    expect(inPile('starter').map((card) => card.id)).toEqual(['apprentice', 'militia']);
    expect(inPile('always').map((card) => card.id)).toEqual(['mystic', 'heavy-infantry', 'cultist']);
    expect(inPile('center')).toHaveLength(48);
  });

  it('has the rulebook quantities', () => {
    expect(copies(inPile('center'))).toBe(100);
    expect(copies(inPile('center').filter((card) => card.type === 'construct'))).toBe(21);
    expect(copies(inPile('starter'))).toBe(10);
    expect(copies(inPile('always'))).toBe(41);
  });

  it('charges Runes for Heroes and Constructs, and Power for Monsters', () => {
    for (const card of CARDS) {
      if (card.pile === 'starter') expect(card.cost, card.name).toBeNull();
      else expect(card.cost, card.name).toHaveProperty(card.type === 'monster' ? 'power' : 'runes');
    }
  });

  it('gives center deck Heroes and Constructs a faction, and Monsters none', () => {
    for (const card of inPile('center')) {
      expect(card.faction !== null, card.name).toBe(card.type !== 'monster');
    }
  });

  it('has Monster rewards that match the card text', () => {
    const monsters = CARDS.filter((card) => card.type === 'monster');
    expect(monsters).toHaveLength(11);
    for (const card of monsters) {
      const printed = /Reward: Gain (\d+) Honor/.exec(card.text)?.[1];
      expect(card.rewardHonor, card.name).toBe(Number(printed));
    }
  });

  it('reads names with commas and apostrophes', () => {
    expect(byId('kor-the-ferromancer')).toEqual({
      id: 'kor-the-ferromancer',
      set: 'fourth-edition',
      name: 'Kor, the Ferromancer',
      type: 'hero',
      faction: 'mechana',
      cost: { runes: 3 },
      honor: 3,
      rewardHonor: null,
      pile: 'center',
      copies: 1,
      text: 'Gain 2 Power. If you control two or more Constructs, draw a card.',
    });
    expect(byId('watchmakers-altar')?.name).toBe("Watchmaker's Altar");
    expect(byId('xeron-duke-of-lies')).toMatchObject({ cost: { power: 6 }, rewardHonor: 4 });
  });
});

describe('Return of the Fallen card data', () => {
  const fallen = ALL_CARDS.filter((card) => card.set === 'return-of-the-fallen');

  it('adds 31 center deck cards, 65 copies, and no starter or always-available cards', () => {
    expect(ALL_CARDS.slice(0, 53)).toEqual(CARDS); // Saved games depend on this order.
    expect(fallen).toHaveLength(31);
    expect(fallen.every((card) => card.pile === 'center')).toBe(true);
    expect(copies(fallen)).toBe(65);
    const ofType = (type: string) => copies(fallen.filter((card) => card.type === type));
    expect([ofType('hero'), ofType('construct'), ofType('monster')]).toEqual([36, 12, 17]);
  });

  it('has Monster rewards that match the card text', () => {
    for (const card of fallen.filter(({ type }) => type === 'monster')) {
      expect(card.rewardHonor, card.name).toBe(Number(/Reward: Gain (\d+) Honor/.exec(card.text)?.[1]));
    }
  });
});
