import { expect, it } from 'vitest';
import { playRandomGame } from '../scripts/random-player.ts';
import { BASE_SETS } from '../src/data/sets.ts';
import { applyAction, newGame } from '../src/engine/game.ts';
import type { OpponentMode } from '../src/engine/state.ts';
import { playThousand, problem, STYLES } from './random-checks.ts';
import { WITH_FALLEN } from './helpers.ts';

it.each<OpponentMode>(['samael', 'nemesis', 'nemesis-hard'])('plays 1,000 random games against %s without breaking a rule', (mode) => {
  playThousand(mode, BASE_SETS);
}, 60_000);

it.each([100, 150, 200])('plays 90 random games with an Honor Pool of %i', (honorPool) => {
  for (let seed = 0; seed < 90; seed++) {
    const mode = (['samael', 'nemesis', 'nemesis-hard'] as const)[Math.floor(seed / 3) % 3]!;
    const { state } = playRandomGame(seed, STYLES[seed % 3]!, (current) => {
      const found = problem(current, honorPool);
      if (found) throw new Error(`Seed ${seed}: ${found}`);
    }, mode, honorPool);
    expect(state.honorPool).toBe(0);
  }
}, 60_000);

it('gives the same game for the same seed and moves, even through JSON', () => {
  for (let seed = 0; seed < 20; seed++) {
    const mode = (['samael', 'nemesis', 'nemesis-hard'] as const)[seed % 4 % 3]!;
    const sets = seed % 2 ? WITH_FALLEN : BASE_SETS;
    const { state, actions } = playRandomGame(seed, STYLES[seed % 3]!, undefined, mode, undefined, sets);
    let replay = newGame(seed, mode, undefined, sets);
    for (const action of actions) replay = applyAction(JSON.parse(JSON.stringify(replay)), action);
    expect(replay).toEqual(state);
  }
});

it('never changes the state it is given', () => {
  let before = newGame(3);
  let copy = JSON.stringify(before);
  playRandomGame(3, 'saver', (after) => {
    expect(JSON.stringify(before)).toBe(copy);
    before = after;
    copy = JSON.stringify(after);
  });
});
