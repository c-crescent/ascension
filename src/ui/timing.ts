import type { CardId, GameState } from '../engine/state.ts';
import type { CardMove, Stage } from './cardMoves.ts';
import { STAGES } from './cardMoves.ts';

/* When everything happens in an animation. The sounds use the same times, so the two stay together. */

/**
 * time: for one card. gap: before the next card of the same stage.
 * lead: how long after its last card starts the next stage begins. New cards wait for longer:
 * until everything before them has finished.
 */
export const TIMING: Record<Stage, { time: number; gap: number; lead: number }> = {
  play: { time: 220, gap: 40, lead: 120 },
  gemLeave: { time: 820, gap: 90, lead: 260 },
  acquire: { time: 320, gap: 60, lead: 120 },
  defeat: { time: 420, gap: 60, lead: 220 },
  banish: { time: 440, gap: 60, lead: 220 },
  discard: { time: 260, gap: 25, lead: 130 },
  reshuffle: { time: 220, gap: 45, lead: 170 },
  draw: { time: 280, gap: 70, lead: 0 },
  gemArrive: { time: 1150, gap: 170, lead: 500 },
  consume: { time: 650, gap: 180, lead: 480 },
  lose: { time: 320, gap: 60, lead: 200 },
  slide: { time: 280, gap: 0, lead: 130 },
  recycle: { time: 220, gap: 45, lead: 170 },
  refill: { time: 320, gap: 90, lead: 0 },
  event: { time: 1900, gap: 0, lead: 0 },
};
/** Everything but the hand carries on while cards are drawn. */
const AFTER_DRAW = 200;
/** A reshuffle shows this many card backs, however many cards there are. */
export const SHUFFLED_BACKS = 4;
export const COUNT_TIME = 600;
/** A Hero's effect goes to the card that copies it. What it does then starts. */
export const COPY_TIME = 800;
/** An Event's effect: its strip lights up, and light flies from it to what it helps. */
export const EFFECT_TIME = 1100;
export const EFFECT_AFTER = 160;
export const EFFECT_GAP = 350;
/** The parts of a Soul Gem's time after which it turns over, and breaks. */
export const GEM_TURNS = 0.45;
export const GEM_BREAKS = 0.34;

/** When each move starts, in milliseconds. The first one starts at `from`. */
export function schedule(moves: readonly CardMove[], from: number): { starts: number[]; opponentAt: number; total: number } {
  const starts: number[] = [];
  let opponentAt = 0;
  let clock = from;
  /** When everything so far has finished. */
  let quiet = from;
  for (const stage of STAGES) {
    const { gap, lead } = TIMING[stage];
    const isShuffle = stage === 'reshuffle' || stage === 'recycle';
    // New cards stay out of sight until the table has settled.
    if (stage === 'draw' || stage === 'gemArrive' || stage === 'refill' || stage === 'event') clock = Math.max(clock, quiet);
    let count = 0;
    moves.forEach((move, index) => {
      if (move.stage !== stage) return;
      starts[index] = clock + gap * (isShuffle ? count % SHUFFLED_BACKS : count);
      quiet = Math.max(quiet, starts[index]! + TIMING[stage].time);
      count++;
    });
    if (count === 0) continue;
    if (stage === 'consume') opponentAt = clock + TIMING.consume.time * 0.8;
    const last = isShuffle ? Math.min(count, SHUFFLED_BACKS) : count;
    clock += stage === 'draw' ? AFTER_DRAW : gap * (last - 1) + lead;
  }
  const total = Math.max(opponentAt + COUNT_TIME, quiet);
  return { starts, opponentAt, total };
}

/** What the current Event did for the player. A Fanatic's effect is the Event's too. Play all can set off several at once. */
export function eventEffects(before: GameState, after: GameState): { event: CardId; from?: CardId; to?: CardId | undefined }[] {
  return after.log.slice(before.log.length).flatMap((entry): { event: CardId; from?: CardId; to?: CardId | undefined }[] => {
    if (entry.type === 'eventEffect') return [{ event: entry.card, to: entry.to }];
    const isFanatic = entry.type === 'trophy' && after.cards[entry.card] === 'fanatic';
    return isFanatic && before.event !== null ? [{ event: before.event, from: entry.card }] : [];
  });
}
