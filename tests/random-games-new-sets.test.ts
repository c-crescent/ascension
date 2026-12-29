import { expect, it } from 'vitest';
import { STYLES, problem, playThousand } from './random-checks.ts';
import { playRandomGame } from '../scripts/random-player.ts';
import { ALL_SETS, isPlayable } from '../src/data/sets.ts';
import type { SetId } from '../src/data/types.ts';
import { current, deserialize, serialize, startSession } from '../src/session.ts';
import { WITH_ETERNAL } from './helpers.ts';

it('plays 1,000 random games with Fourth Edition and Eternal', () => playThousand('samael', WITH_ETERNAL), 120_000);
it('plays 1,000 random games with every set', () => playThousand('nemesis-hard', ALL_SETS), 120_000);

/** Every choice of sets there is. */
const COMBINATIONS = Array.from({ length: 2 ** ALL_SETS.length }, (_, bits): SetId[] => ALL_SETS.filter((_id, index) => bits & (1 << index))).filter(isPlayable);

it('plays every combination of sets, and saved games end the same', () => {
  expect(COMBINATIONS).toHaveLength(8);
  for (const [index, sets] of COMBINATIONS.entries()) {
    for (let seed = 0; seed < 30; seed++) {
      const mode = (['samael', 'nemesis', 'nemesis-hard'] as const)[seed % 3]!;
      const { state, actions } = playRandomGame(1000 * index + seed, STYLES[seed % 3]!, (now, action) => {
        const found = problem(now);
        if (found) throw new Error(`${sets.join()}, seed ${seed} (${JSON.stringify(action)}): ${found}`);
      }, mode, 50, sets);
      if (seed > 2) continue;
      const session = { ...startSession(1000 * index + seed, mode, 50, sets), actions };
      expect(current(deserialize(serialize(session))!)).toEqual(state);
    }
  }
}, 120_000);
