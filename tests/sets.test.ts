import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ALL_SETS, BASE_SETS, isPlayable, setNames } from '../src/data/sets.ts';
import { newGame } from '../src/engine/game.ts';
import { definition } from '../src/engine/state.ts';
import { current, deserialize, serialize, startSession } from '../src/session.ts';
import { allCards } from './helpers.ts';

describe('card sets', () => {
  it.each([
    ['Fourth Edition', BASE_SETS, 100, 151],
    ['Fourth Edition + Return of the Fallen', ALL_SETS, 165, 216],
  ])('deals %s', (name, sets, center, all) => {
    expect(setNames(sets)).toBe(name);
    for (let seed = 0; seed < 20; seed++) {
      const state = newGame(seed, 'samael', 50, sets);
      expect(state.cards.filter((_id, card) => definition(state, card).pile === 'center')).toHaveLength(center);
      expect(new Set(allCards(state)).size).toBe(all);
      expect(state.row).not.toContain(null);
    }
  });

  it('are saved with the game', () => {
    const session = startSession(9, 'nemesis', 100, ALL_SETS);
    const loaded = deserialize(serialize(session));
    expect(loaded).toEqual(session);
    expect(current(loaded!).cards).toHaveLength(216);
  });

  it('must be known, in order and include Fourth Edition', () => {
    const both = ['fourth-edition', 'return-of-the-fallen'];
    expect([both, ['fourth-edition']].every(isPlayable)).toBe(true);
    for (const bad of [[], ['return-of-the-fallen'], both.toReversed(), [...both, 'other'], ['fourth-edition', 'fourth-edition'], 'fourth-edition', null]) {
      expect(isPlayable(bad)).toBe(false);
      if (bad === null) continue; // Counts as left out.
      expect(deserialize(JSON.stringify({ version: 2, seed: 9, mode: 'samael', sets: bad, actions: [] }))).toBeNull();
    }
  });
});

const OLD_SAVES = JSON.parse(readFileSync(new URL('./fixtures/saves-0.2.json', import.meta.url), 'utf8')) as {
  save: { mode: string };
  position: object;
}[];

it.each(OLD_SAVES.map(({ save, position }) => [save.mode, save, position] as const))(
  'loads a game saved in 0.2 against %s to the same position',
  (_mode, save, position) => {
    expect(save).not.toHaveProperty('sets');
    const session = deserialize(JSON.stringify(save));
    expect(session!.sets).toEqual(BASE_SETS);
    expect(current(session!)).toMatchObject(position);
  },
);
