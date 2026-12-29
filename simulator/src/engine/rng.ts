/** Mulberry32. The whole generator state is one 32-bit number, so it saves with the game. */
export interface RngHolder {
  rng: number;
}

/** Returns a whole number from 0 to limit - 1 and advances the generator. */
export function randomInt(holder: RngHolder, limit: number): number {
  holder.rng = (holder.rng + 0x6d2b79f5) >>> 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return Math.floor((((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * limit);
}

export function shuffle(holder: RngHolder, items: number[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = randomInt(holder, i + 1);
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
}
