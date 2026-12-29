import { ALL_SETS, BASE_SETS } from '../src/data/sets.ts';
import { describeLog } from '../src/engine/log.ts';
import { OPPONENTS } from '../src/engine/opponents.ts';
import type { OpponentMode } from '../src/engine/state.ts';
import { playRandomGame } from './random-player.ts';

const isMode = (text: string): text is OpponentMode => Object.hasOwn(OPPONENTS, text);

const seed = Number(process.argv[2] ?? 1);
if (!Number.isSafeInteger(seed) || seed < 0) throw new Error('The seed must be a whole number');

const mode = process.argv[3] ?? 'samael';
if (!isMode(mode)) throw new Error(`The opponent must be one of: ${Object.keys(OPPONENTS).join(', ')}`);

const sets = process.argv[4] === 'base' ? BASE_SETS : ALL_SETS;
const { state } = playRandomGame(seed, 'saver', undefined, mode, undefined, sets);
for (const entry of state.log) {
  console.log((entry.type === 'turn' ? '\n' : '  ') + describeLog(state, entry));
}
