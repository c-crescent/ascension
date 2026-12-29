import { it } from 'vitest';
import { ALL_SETS } from '../src/data/sets.ts';
import type { OpponentMode } from '../src/engine/state.ts';
import { playThousand } from './random-checks.ts';

it.each<OpponentMode>(['samael', 'nemesis', 'nemesis-hard'])('plays 1,000 random games with Return of the Fallen against %s', (mode) => {
  playThousand(mode, ALL_SETS);
}, 60_000);
