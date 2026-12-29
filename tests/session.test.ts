import { describe, expect, it } from 'vitest';
import { playRandomGame } from '../scripts/random-player.ts';
import type { Session } from '../src/session.ts';
import { current, deserialize, parseSeed, perform, playAll, serialize, startSession, undo, undoTurn } from '../src/session.ts';
import { arrange, names } from './helpers.ts';

const { state: finished, actions } = playRandomGame(5, 'saver');
const full: Session = actions.reduce(perform, startSession(5));

describe('sessions', () => {
  it('restores the same game from a save, including at every open choice', () => {
    expect(deserialize(serialize(full))).toEqual(full);
    expect(current(full)).toEqual(finished);
    const atChoice = full.states.findIndex((state) => state.pending !== null);
    expect(atChoice).toBeGreaterThan(0);
    const partial = { ...full, actions: full.actions.slice(0, atChoice), states: full.states.slice(0, atChoice + 1) };
    expect(deserialize(serialize(partial))).toEqual(partial);
  });

  it('undoes every move back to the start, across turns and after the game is over', () => {
    let session = full;
    for (let left = full.actions.length; left > 0; left--) {
      session = undo(session);
      expect(current(session)).toBe(full.states[left - 1]);
    }
    expect(session).toEqual(startSession(5));
    expect(undo(session)).toBe(session);
  });

  it.each(['samael', 'nemesis'] as const)('undoes a whole turn at a time, against %s', (mode) => {
    const { actions } = playRandomGame(9, 'saver', undefined, mode);
    const end = actions.reduce(perform, startSession(9, mode));
    const starts = end.states.flatMap(({ turn }, index) => (turn !== end.states[index - 1]?.turn ? [index] : []));
    expect(starts.length).toBeGreaterThan(5);
    end.states.forEach((_state, length) => {
      if (length === 0) return;
      const session = { ...end, actions: end.actions.slice(0, length), states: end.states.slice(0, length + 1) };
      const back = undoTurn(session);
      // The latest start before this position: this turn's, or the last one's if this is a start.
      expect(back.actions.length).toBe(starts.findLast((start) => start < length));
      expect(current(back)).toBe(end.states[back.actions.length]);
      expect(current(back).pending).toBeNull();
    });
    const start = startSession(9, mode);
    expect(undoTurn(start)).toBe(start);
  });

  it('gives the same cards again after undoing and repeating a move', () => {
    const again = perform(undo(full), full.actions.at(-1)!);
    expect(current(again)).toEqual(finished);
  });

  it.each([
    ['not JSON', '{'],
    ['another version', JSON.stringify({ version: 99, seed: 1, mode: 'samael', actions: [] })],
    ['a bad seed', JSON.stringify({ version: 2, seed: -1, mode: 'samael', actions: [] })],
    ['an illegal move', JSON.stringify({ version: 2, seed: 1, mode: 'samael', actions: [{ type: 'playCard', card: 150 }] })],
    ['an unknown opponent', JSON.stringify({ version: 2, seed: 1, mode: 'nobody', actions: [] })],
    ['an unknown Honor Pool', JSON.stringify({ version: 2, seed: 1, mode: 'samael', honorPool: 60, actions: [] })],
    ['missing moves', JSON.stringify({ version: 2, seed: 1, mode: 'samael' })],
  ])('rejects a save with %s', (_label, text) => {
    expect(deserialize(text)).toBeNull();
  });

  it('reads seeds', () => {
    expect(parseSeed(' 42 ')).toBe(42);
    expect(parseSeed('4294967295')).toBe(4294967295);
    for (const bad of ['', '-1', '1.5', 'abc', '4294967296']) expect(parseSeed(bad)).toBeNull();
  });
});

it.each(['nemesis', 'nemesis-hard'] as const)('saves and undoes a %s game', (mode) => {
  const game = playRandomGame(9, 'saver', undefined, mode);
  const session = game.actions.reduce(perform, startSession(9, mode));
  expect(deserialize(serialize(session))).toEqual(session);
  let undone = session;
  while (undone.actions.length > 0) undone = undo(undone);
  expect(undone).toEqual(startSession(9, mode));
});

describe('play all', () => {
  const from = (state: ReturnType<typeof arrange>): Session => ({ seed: 1, mode: 'samael', honorPool: 50, sets: ['fourth-edition'], eventPile: false, actions: [], states: [state] });

  it('plays the hand and any cards drawn, one undo step each', () => {
    const start = from(arrange({ row: [], hand: ['militia', 'spike-vixen', 'shadow-star'], deck: ['mystic'] }));
    const session = playAll(start);
    expect(current(session).hand).toEqual([]);
    expect(current(session)).toMatchObject({ power: 3, runes: 2 });
    expect(session.actions).toHaveLength(4);
  });

  it('stops at a choice', () => {
    const state = current(playAll(from(arrange({ row: [], hand: ['militia', 'void-initiate', 'mystic'] }))));
    expect(state.pending).not.toBeNull();
    expect(names(state, state.hand)).toEqual(['mystic']);
  });
});

it('saves the size of the Honor Pool, and uses 50 for saves without one', () => {
  const session = startSession(9, 'samael', 150);
  expect(current(session).honorPool).toBe(150);
  expect(deserialize(serialize(session))).toEqual(session);
  const old = JSON.stringify({ version: 2, seed: 9, mode: 'samael', actions: [] });
  expect(deserialize(old)).toEqual(startSession(9));
});
