import { describe, expect, it } from 'vitest';
import { cardId, parseCards } from '../scripts/parse-cards.ts';

const HERO = {
  Edition: 'Test',
  Name: 'Test Hero',
  Faction: 'Void',
  Type: 'Hero',
  Cost: '2',
  'Cost Type': 'Runes',
  'Honor Value': '1',
  'Monster Honor Reward': '',
  'Copies in Center Deck': '3',
  'Card Text': 'Draw a card.',
};
type Row = typeof HERO;

const toCsv = (rows: object[]) =>
  '\ufeff' +
  [Object.keys(rows[0]!), ...rows.map((row) => Object.values(row))]
    .map((cells) => cells.map((cell) => `"${cell}"`).join(','))
    .join('\r\n');
const parseHero = (changes: Partial<Row>) => parseCards(toCsv([{ ...HERO, ...changes }]), 'Test');

describe('parseCards', () => {
  it('reads a valid row and ignores other editions', () => {
    const cards = parseCards(toCsv([HERO, { ...HERO, Edition: 'Other', Type: 'Temple' }]), 'Test');
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ id: 'test-hero', cost: { runes: 2 }, honor: 1, copies: 3 });
  });

  it.each<[string, Partial<Row>, RegExp]>([
    ['unknown type', { Type: 'Temple' }, /unknown Type: "Temple"/],
    ['unknown faction', { Faction: 'Voyd' }, /unknown Faction: "Voyd"/],
    ['unknown cost type', { 'Cost Type': 'Insight' }, /unknown Cost Type: "Insight"/],
    ['bad cost', { Cost: '3+2' }, /Cost is not a whole number: "3\+2"/],
    ['missing honor', { 'Honor Value': '' }, /Honor Value is not a whole number/],
    ['missing copies', { 'Copies in Center Deck': '' }, /Copies in Center Deck is not a whole/],
    ['zero copies', { 'Copies in Center Deck': '0' }, /at least one copy/],
    ['missing text', { 'Card Text': '' }, /Card Text is blank/],
    ['reward on a Hero', { 'Monster Honor Reward': '2' }, /only Monsters/],
    ['Monster with no reward', { Type: 'Monster', 'Honor Value': '' }, /Reward is not a whole/],
    ['always-available card with no quantity', { 'Copies in Center Deck': 'always available' }, /no fixed quantity/],
  ])('rejects %s and names the card', (_label, changes, reason) => {
    expect(() => parseHero(changes)).toThrow(reason);
    expect(() => parseHero(changes)).toThrow(/Card "Test Hero"/);
  });

  it('rejects duplicate IDs, missing columns and an unknown edition', () => {
    expect(() => parseCards(toCsv([HERO, HERO]), 'Test')).toThrow(/duplicate ID "test-hero"/);
    const { Cost: _cost, ...noCost } = HERO;
    expect(() => parseCards(toCsv([noCost]), 'Test')).toThrow(/missing columns: Cost/);
    expect(() => parseCards(toCsv([HERO]), 'Nope')).toThrow(/No cards found/);
  });
});

describe('cardId', () => {
  it('makes plain slugs', () => {
    expect(cardId("Tablet of Time's Dawn")).toBe('tablet-of-times-dawn');
    expect(cardId('Rocket Courier X-99')).toBe('rocket-courier-x-99');
  });
});
