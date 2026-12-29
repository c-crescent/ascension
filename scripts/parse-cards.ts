import { parse } from 'csv-parse/sync';
import { FIXED_QUANTITIES } from '../src/data/quantities.ts';
import { CARD_TYPES, FACTIONS } from '../src/data/types.ts';
import type { CardSet } from '../src/data/sets.ts';
import type { CardDef, Cost, Pile, SetId } from '../src/data/types.ts';

const COLUMNS = [
  'Edition',
  'Name',
  'Faction',
  'Type',
  'Cost',
  'Cost Type',
  'Honor Value',
  'Monster Honor Reward',
  'Copies in Center Deck',
  'Card Text',
] as const;
type Row = Record<(typeof COLUMNS)[number], string>;

const FIXED_PILES: Readonly<Record<string, Pile>> = {
  starter: 'starter',
  'always available': 'always',
  'event pile': 'newEvent',
};

export function cardId(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f'’]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function wholeNumber(row: Row, column: keyof Row): number {
  const value = row[column];
  if (!/^\d+$/.test(value)) throw new Error(`${column} is not a whole number: "${value}"`);
  return Number(value);
}

function oneOf<T extends string>(row: Row, column: keyof Row, allowed: readonly T[]): T {
  const match = allowed.find((option) => option === row[column].toLowerCase());
  if (match === undefined) throw new Error(`unknown ${column}: "${row[column]}"`);
  return match;
}

function parseCost(row: Row): Cost {
  const amount = wholeNumber(row, 'Cost');
  switch (row['Cost Type']) {
    case 'Runes':
      return { runes: amount };
    case 'Power':
      return { power: amount };
    default:
      throw new Error(`unknown Cost Type: "${row['Cost Type']}"`);
  }
}

function parseRow(row: Row): Omit<CardDef, 'set'> {
  if (row.Name === '') throw new Error('Name is blank');
  if (row['Card Text'] === '') throw new Error('Card Text is blank');

  // A Soul Gem has the name of a Hero, but it is another card.
  const isGem = row.Type === 'Soul Gem';
  const id = (isGem ? 'gem-' : '') + cardId(row.Name);
  const trophy = row.Type === 'Monster (Trophy)';
  const type = trophy ? 'monster' : oneOf(row, 'Type', CARD_TYPES);
  const isEvent = type === 'event';
  const isMonster = type === 'monster';
  const pile = isGem ? 'gems' : (FIXED_PILES[row['Copies in Center Deck']] ?? 'center');
  const isStarter = pile === 'starter';

  // Blank is only correct where the card really has no such value.
  if (isStarter && (row.Cost !== '' || row['Cost Type'] !== '')) {
    throw new Error('starter cards cannot have a cost');
  }
  if ((isEvent || isGem) && (row.Cost !== '' || row['Cost Type'] !== '' || row['Honor Value'] !== '')) {
    throw new Error('Events and Soul Gems cannot have a cost or an Honor Value');
  }
  if ((isMonster || isStarter) && row['Honor Value'] !== '') {
    throw new Error('Monsters and starter cards cannot have an Honor Value');
  }
  if (!isMonster && row['Monster Honor Reward'] !== '') {
    throw new Error('only Monsters can have a Monster Honor Reward');
  }

  const copies =
    pile === 'center' || isGem ? wholeNumber(row, 'Copies in Center Deck') : FIXED_QUANTITIES[id];
  if (copies === undefined) throw new Error(`no fixed quantity for ${pile} card "${id}"`);
  if (copies === 0) throw new Error('a card needs at least one copy');

  return {
    id,
    name: row.Name,
    type,
    ...(trophy && { trophy }),
    faction: row.Faction === '' ? null : oneOf(row, 'Faction', FACTIONS),
    cost: isStarter || isEvent || isGem ? null : parseCost(row),
    honor: isMonster || isStarter || isEvent || isGem ? 0 : wholeNumber(row, 'Honor Value'),
    rewardHonor: isMonster ? wholeNumber(row, 'Monster Honor Reward') : null,
    pile,
    copies,
    text: row['Card Text'],
  };
}

/** Turns the all-sets CSV into card definitions for one edition. Throws on any bad row. */
export function parseCards(csv: string, edition: string): Omit<CardDef, 'set'>[] {
  const rows: Row[] = parse(csv, {
    bom: true,
    trim: true,
    skip_empty_lines: true,
    columns: (header: string[]) => {
      const missing = COLUMNS.filter((column) => !header.includes(column));
      if (missing.length > 0) throw new Error(`CSV is missing columns: ${missing.join(', ')}`);
      return header;
    },
  });

  const seen = new Set<string>();
  const cards = rows
    .filter((row) => row.Edition === edition)
    .map((row) => {
      try {
        const card = parseRow(row);
        if (seen.has(card.id)) throw new Error(`duplicate ID "${card.id}"`);
        seen.add(card.id);
        return card;
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`Card "${row.Name}" (${edition}): ${reason}`, { cause: error });
      }
    });
  if (cards.length === 0) throw new Error(`No cards found for edition "${edition}"`);
  return cards;
}

/**
 * The cards of several sets, in the order given. Base sets bring the starter and always-available
 * cards. The other sets print most of those again, so they only bring always-available ones of their own.
 * A card can be in two sets only if one of them is a set of reprints.
 */
export function parseSets(csv: string, sets: readonly CardSet[]): CardDef[] {
  const basic = new Set<string>();
  const owners = new Map<string, SetId>();
  return sets.flatMap(({ id: set, name, base, reprints }) =>
    parseCards(csv, name)
      .filter(({ id, pile }) => base || !['starter', 'always'].includes(pile) || (pile === 'always' && !basic.has(id)))
      .map(({ id, ...card }) => {
        if (base && card.pile !== 'center') basic.add(id);
        const owner = owners.get(id);
        if (owner !== undefined && !reprints) throw new Error(`Card "${card.name}" is in both ${owner} and ${set}`);
        if (!reprints) owners.set(id, set);
        return { id, set, ...card };
      }),
  );
}
