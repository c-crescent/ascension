import { it } from 'vitest';
import type { OpponentMode } from '../src/engine/state.ts';
import { playThousand } from './random-checks.ts';
import { WITH_FALLEN } from './helpers.ts';

it.each<OpponentMode>(['samael', 'nemesis', 'nemesis-hard'])('plays 1,000 random games with Return of the Fallen against %s', (mode) => {
  playThousand(mode, WITH_FALLEN);
}, 60_000);
