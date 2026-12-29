import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/cards.generated.ts';
import { ALL_SETS, BASE_SETS, isPlayable, PACKAGES, packagesOf, setNames, setsOf, SUGGESTED_SETS } from '../src/data/sets.ts';
import { newGame } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import { definition } from '../src/engine/state.ts';
import { current, deserialize, serialize, startSession } from '../src/session.ts';
import { allCards, WITH_ETERNAL, WITH_FALLEN, WITH_IMMORTAL, WITH_STORM } from './helpers.ts';

describe('card sets', () => {
  it.each([
    ['Fourth Edition', BASE_SETS, 100, 151],
    ['Fourth Edition + Return of the Fallen', WITH_FALLEN, 165, 216],
    ['Fourth Edition + Storm of Souls', WITH_STORM, 201, 258],
    ['Fourth Edition + Eternal', WITH_ETERNAL, 163, 214],
    ['Fourth Edition + Return of the Fallen + Storm of Souls', ALL_SETS.slice(0, 3), 266, 323],
    ['Fourth Edition + Return of the Fallen + Eternal', ['fourth-edition', 'return-of-the-fallen', 'eternal'], 220, 271],
    ['Fourth Edition + Storm of Souls + Eternal', ['fourth-edition', 'storm-of-souls', 'eternal'], 252, 309],
    ['Fourth Edition + Return of the Fallen + Storm of Souls + Eternal', ALL_SETS.slice(0, 4), 309, 366],
    // Without Fourth Edition, its starter cards and basic piles are still there. Soul Gems make 40 more.
    ['Eternal', ['eternal'], 77, 128],
    ['Storm of Souls + Immortal Heroes', WITH_IMMORTAL, 170, 267],
    ['Storm of Souls + Eternal + Immortal Heroes', ALL_SETS.slice(2), 233, 330],
    ['Fourth Edition + Return of the Fallen + Storm of Souls + Immortal Heroes', ALL_SETS.filter((id) => id !== 'eternal'), 335, 432],
    ['Fourth Edition + Return of the Fallen + Storm of Souls + Eternal + Immortal Heroes', ALL_SETS, 376, 473],
  ] as const)('deals %s', (name, sets, center, all) => {
    expect(setNames(sets)).toBe(name);
    for (let seed = 0; seed < 20; seed++) {
      const state = newGame(seed, 'samael', 50, sets);
      expect(state.cards.filter((_id, card) => definition(state, card).pile === 'center')).toHaveLength(center);
      expect(new Set(allCards(state)).size).toBe(all);
      expect(state.row).not.toContain(null);
    }
  });

  it("use Eternal's printing of a shared card, with the other set's number of copies", () => {
    const copies = (state: GameState, id: string) => state.cards.filter((other) => other === id).length;
    const all = newGame(1, 'samael', 50, ALL_SETS.slice(0, 4));
    const without = newGame(1, 'samael', 50, ALL_SETS.slice(0, 3));
    const alone = newGame(1, 'samael', 50, WITH_ETERNAL);
    const shared = CARDS.filter(({ id, set }) => !['eternal', 'immortal-heroes'].includes(set) && CARDS.some((other) => other.set === 'eternal' && other.id === id));
    expect(shared).toHaveLength(20);
    for (const { id, copies: count } of shared) {
      expect([copies(all, id), copies(without, id)], id).toEqual([count, count]);
      expect([definition(all, all.cards.indexOf(id)).set, definition(without, without.cards.indexOf(id)).set]).not.toContain(undefined);
      expect(definition(all, all.cards.indexOf(id)).set).toBe('eternal');
      expect(definition(without, without.cards.indexOf(id)).set).not.toBe('eternal');
    }
    // A set that is off cannot give its number, so Eternal brings the card itself.
    for (const { id, copies: count } of CARDS.filter(({ set }) => set === 'eternal')) {
      const other = CARDS.find((card) => card.id === id && card.set === 'fourth-edition');
      expect(copies(alone, id), id).toBe(other?.copies ?? count);
    }
  });

  it('start with Fourth Edition, Return of the Fallen and Eternal on', () => {
    expect(SUGGESTED_SETS).toEqual(['fourth-edition', 'return-of-the-fallen', 'eternal']);
  });

  it('come in packages, and an older choice turns on every package it has a part of', () => {
    expect(PACKAGES.map(({ sets }) => setNames(sets))).toEqual(['Fourth Edition + Return of the Fallen', 'Storm of Souls + Immortal Heroes', 'Eternal']);
    expect(setsOf(PACKAGES)).toEqual(ALL_SETS);
    expect(setsOf(packagesOf(WITH_ETERNAL))).toEqual(SUGGESTED_SETS);
    expect(setsOf(packagesOf(WITH_STORM))).toEqual(ALL_SETS.filter((id) => id !== 'eternal'));
  });

  it('can have a pile for the Events only with Immortal Heroes', () => {
    for (const [sets, newEvents, center] of [[WITH_IMMORTAL, 10, 170], [ALL_SETS, 20, 386]] as const) {
      const state = newGame(3, 'samael', 50, sets, true);
      expect(state.cards.filter((id) => id === 'new-event')).toHaveLength(newEvents);
      expect([...state.centerDeck, ...state.row, ...state.void]).toHaveLength(center);
      expect([...state.eventPile!, ...state.spentEvents, state.event].filter((card) => card !== null)).toHaveLength(10);
    }
    const session = startSession(9, 'nemesis', 50, WITH_IMMORTAL, true);
    expect(deserialize(serialize(session))).toEqual(session);
    const text = serialize({ ...session, sets: WITH_FALLEN });
    expect(deserialize(text)).toBeNull();
  });

  it('are saved with the game', () => {
    const session = startSession(9, 'nemesis', 100, WITH_FALLEN);
    const loaded = deserialize(serialize(session));
    expect(loaded).toEqual(session);
    expect(current(loaded!).cards).toHaveLength(216);
  });

  it('must be known, in order and at least one', () => {
    const both = ['fourth-edition', 'return-of-the-fallen'];
    expect([both, ['fourth-edition'], ['eternal']].every(isPlayable)).toBe(true);
    for (const bad of [[], both.toReversed(), [...both, 'other'], ['fourth-edition', 'fourth-edition'], 'fourth-edition', null]) {
      expect(isPlayable(bad)).toBe(false);
      if (bad === null) continue; // Counts as left out.
      expect(deserialize(JSON.stringify({ version: 2, seed: 9, mode: 'samael', sets: bad, actions: [] }))).toBeNull();
    }
  });
});

const SAVES_03 = JSON.parse(readFileSync(new URL('./fixtures/saves-0.3.json', import.meta.url), 'utf8')) as {
  save: { mode: string };
  position: object;
}[];

it.each(SAVES_03.map(({ save, position }) => [save.mode, save, position] as const))(
  'loads a game saved in 0.3 against %s to the same position',
  (_mode, save, position) => {
    const session = deserialize(JSON.stringify(save));
    expect(session!.sets).toEqual(WITH_FALLEN);
    expect(current(session!)).toMatchObject(position);
  },
);

const SAVES_04 = JSON.parse(readFileSync(new URL('./fixtures/saves-0.4.json', import.meta.url), 'utf8')) as typeof SAVES_03;

it.each(SAVES_04.map(({ save, position }) => [save.mode, save, position] as const))(
  'loads a game saved in 0.4 against %s to the same position',
  (_mode, save, position) => {
    const session = deserialize(JSON.stringify(save));
    expect([session!.sets, session!.eventPile]).toEqual([ALL_SETS.slice(0, 4), false]);
    expect(current(session!)).toMatchObject(position);
  },
);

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
