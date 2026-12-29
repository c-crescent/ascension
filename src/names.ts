import type { OpponentMode } from './engine/state.ts';

export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** As used inside a sentence. Use capital() at the start of one. */
export function opponentName(mode: OpponentMode): string {
  return mode === 'samael' ? 'Samael' : 'the Nemesis';
}

export const MODE_LABELS: Readonly<Record<OpponentMode, string>> = {
  samael: 'Samael',
  nemesis: 'Nemesis',
  'nemesis-hard': 'Nemesis, hard mode',
};
