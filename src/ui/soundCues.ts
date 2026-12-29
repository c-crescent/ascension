import type { Action } from '../engine/game.ts';
import type { CardId, GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import type { CardMove } from './cardMoves.ts';
import { EFFECT_AFTER, EFFECT_GAP, eventEffects, GEM_BREAKS, GEM_TURNS, TIMING } from './timing.ts';

/** One sound to play. */
export interface Cue {
  /** The name of its file, without a number or what comes after the dot. */
  name: string;
  /** Milliseconds from the start of the animation. */
  at: number;
  /** Still heard if the player skips the animation. */
  keep?: boolean;
}

/** Below this many milliseconds apart, two of the same sound are one loud noise. */
const APART = 70;
/** The most times a move plays the same sound. */
const REPEATS = 5;
/** When a card played as a Construct lands. */
const LANDS = 0.9;
/** After the sound of the card that gives them. */
const GAINS = 150;
/** When a new Event has begun to turn over. */
const EVENT_TURNS = 200;

const eventKind = (state: GameState, event: CardId) => definition(state, event).faction ?? 'monster';

/**
 * What a move sounds like, in the order to play it. `pace` stretches or shortens the times, as it
 * does for the animation. The engine knows nothing about this.
 */
export function soundCues(
  before: GameState,
  after: GameState,
  action: Action,
  { moves, starts, total }: { moves: readonly CardMove[]; starts: readonly number[]; total: number },
  pace = 1,
): Cue[] {
  const news = after.log.slice(before.log.length);
  const cues: Cue[] = [];
  const add = (name: string, at: number, keep = false) => cues.push({ name, at: at * pace, ...(keep && { keep }) });
  const cardsOf = (type: string) => news.flatMap((entry) => (entry.type === type && 'card' in entry ? [entry.card] : []));
  const [used, trophies] = [cardsOf('useGem'), cardsOf('trophy')];
  const defeated = news.flatMap((entry) => (entry.type === 'defeat' && entry.side === 'player' ? [entry.card] : []));
  const startOf = (card: CardId, stage?: CardMove['stage']) => {
    const index = moves.findIndex((move) => move.card === card && (!stage || move.stage === stage));
    return index === -1 ? null : starts[index]!;
  };

  if (action.type === 'endTurn') add('end-turn', 0);
  const once = new Set<string>();
  moves.forEach(({ card, stage, to }, index) => {
    const start = starts[index]!;
    const addOnce = (name: string) => {
      if (!once.has(stage)) add(name, start);
      once.add(stage);
    };
    // A defeated card may go to the Void, stay as a Trophy, or be kept. It sounds the same.
    if (defeated.includes(card) && ['defeat', 'acquire', 'banish'].includes(stage)) return;
    switch (stage) {
      case 'play':
        return to === 'constructs' ? add('play-construct', start + TIMING.play.time * LANDS) : add('play-card', start);
      case 'gemLeave':
        return add(used.includes(card) ? 'gem-breaks' : 'gem-fades', start + TIMING.gemLeave.time * GEM_BREAKS);
      case 'acquire':
        return add(definition(after, card).type === 'construct' ? 'acquire-construct' : 'acquire', start);
      case 'defeat':
      case 'banish':
        return add(trophies.includes(card) ? 'trophy' : 'banish', start);
      case 'discard':
        return addOnce('discard');
      case 'reshuffle':
      case 'recycle':
        return addOnce('shuffle');
      case 'draw':
        return add('draw', start);
      case 'gemArrive':
        return add('gem-arrives', start + TIMING.gemArrive.time * GEM_TURNS);
      case 'consume':
        return add('opponent-takes', start);
      case 'lose':
        return add('lose-card', start);
      case 'refill':
        return add('row-card', start);
      case 'event':
        if (to === 'event') add(`event-${eventKind(after, card)}`, start + EVENT_TURNS);
        return;
      case 'slide':
        return;
    }
  });
  // The Cultist is defeated but has no move, because it is back at once.
  for (const card of defeated) add(`defeat-${definition(after, card).id}`, startOf(card) ?? 0);
  for (const _ of cardsOf('copy')) add('copy', 0);
  eventEffects(before, after).forEach(({ event }, index) => add(`event-helps-${eventKind(after, event)}`, EFFECT_AFTER + index * EFFECT_GAP));
  for (const card of cardsOf('fate')) {
    const start = startOf(card, 'refill');
    add('fate', start === null ? 0 : start + TIMING.refill.time * LANDS);
  }

  const isGain = news.some((entry) => (entry.type === 'honor' || entry.type === 'steal') && entry.side === 'player' && entry.amount > 0);
  if (isGain) add('honor', 0);
  if (news.some((entry) => entry.type === 'steal' && entry.side === 'opponent' && entry.amount > 0)) add('lose-card', 0);
  if (after.runes + after.mechanaRunes > before.runes + before.mechanaRunes) add('runes', GAINS);
  if (after.power > before.power) add('power', GAINS);
  if (news.some(({ type }) => type === 'extraTurn')) add('extra-turn', total);
  if (after.result && !before.result) add(after.result.winner === 'player' ? 'win' : 'lose', total, true);
  return thin(cues);
}

/** Leaves out sounds that come too soon after, or too often. */
function thin(cues: readonly Cue[]): Cue[] {
  const last = new Map<string, { at: number; count: number }>();
  return cues.toSorted((a, b) => a.at - b.at).filter(({ name, at }) => {
    const heard = last.get(name) ?? { at: -Infinity, count: 0 };
    if (at - heard.at < APART || heard.count === REPEATS) return false;
    last.set(name, { at, count: heard.count + 1 });
    return true;
  });
}
