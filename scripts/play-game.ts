import { describeLog } from '../src/engine/log.ts';
import { playRandomGame } from './random-player.ts';

const seed = Number(process.argv[2] ?? 1);
if (!Number.isSafeInteger(seed) || seed < 0) throw new Error('The seed must be a whole number');

const { state } = playRandomGame(seed, 'saver');
for (const entry of state.log) {
  console.log((entry.type === 'turn' ? '\n' : '  ') + describeLog(state, entry));
}
