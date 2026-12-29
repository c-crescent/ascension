import { expect, it } from 'vitest';
import { STYLES, problem, playThousand } from './random-checks.ts';
import { playRandomGame } from '../scripts/random-player.ts';
import { ALL_SETS, canHaveEventPile, PACKAGES, setsOf } from '../src/data/sets.ts';
import type { SetId } from '../src/data/types.ts';
import { current, deserialize, serialize, startSession } from '../src/session.ts';
import { WITH_ETERNAL, WITH_IMMORTAL } from './helpers.ts';

it('plays 1,000 random games with Fourth Edition and Eternal', () => playThousand('samael', WITH_ETERNAL), 120_000);
it('plays 1,000 random games with every set', () => playThousand('nemesis-hard', ALL_SETS), 120_000);
it('plays 1,000 random games with Storm of Souls and Immortal Heroes', () => playThousand('nemesis', WITH_IMMORTAL, true), 120_000);

const subsets = <T,>(all: readonly T[]) => Array.from({ length: 2 ** all.length }, (_, bits) => all.filter((_one, index) => bits & (1 << index)));
/** Every choice of packages there is, and the choices of sets a game saved before 0.5 can have. */
const COMBINATIONS: readonly (readonly SetId[])[] = [
  ...subsets(PACKAGES).slice(1).map(setsOf),
  ...subsets(ALL_SETS.slice(1, 4)).map((others): SetId[] => ['fourth-edition', ...others]),
];

it('plays every combination of sets, and saved games end the same', () => {
  expect(COMBINATIONS).toHaveLength(15);
  for (const [index, sets] of COMBINATIONS.entries()) {
    for (let seed = 0; seed < 30; seed++) {
      const eventPile = canHaveEventPile(sets) && seed % 2 === 1;
      const mode = (['samael', 'nemesis', 'nemesis-hard'] as const)[seed % 3]!;
      const { state, actions } = playRandomGame(1000 * index + seed, STYLES[seed % 3]!, (now, action) => {
        const found = problem(now);
        if (found) throw new Error(`${sets.join()}, seed ${seed} (${JSON.stringify(action)}): ${found}`);
      }, mode, 50, sets, eventPile);
      if (seed > 2) continue;
      const session = { ...startSession(1000 * index + seed, mode, 50, sets, eventPile), actions };
      expect(current(deserialize(serialize(session))!)).toEqual(state);
    }
  }
}, 120_000);
