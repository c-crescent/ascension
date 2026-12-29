import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Action } from '../engine/game.ts';
import type { CardId, GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import type { CardMove, Place, Stage } from './cardMoves.ts';
import { cardMoves, STAGES } from './cardMoves.ts';
import { EVENT_RATIO } from './images.ts';

/*
 * Animations only show how the table got to where it already is. The game has moved on before
 * they start, so saving, undo and the next move never wait for them.
 *
 * Cards that stay on the table are moved themselves. Cards that leave it, and card backs, are
 * copies in a layer above the table.
 */

export const SPEEDS = ['Normal', 'Fast', 'Off'] as const;
export type Speed = (typeof SPEEDS)[number];
const SPEED_KEY = 'ascension-simulator-animations';

function loadSpeed(): Speed {
  try {
    const saved = SPEEDS.find((name) => name === localStorage.getItem(SPEED_KEY));
    if (saved) return saved;
  } catch {
    // Fall through to the device's own setting.
  }
  return matchMedia('(prefers-reduced-motion: reduce)').matches ? 'Off' : 'Normal';
}

let speed = loadSpeed();
export const currentSpeed = () => speed;
export const motionOn = () => speed !== 'Off';
export const scaled = (time: number) => (speed === 'Fast' ? time / 2 : time);

export function setSpeed(next: Speed): void {
  speed = next;
  if (next === 'Off') finishMotion();
  try {
    localStorage.setItem(SPEED_KEY, next);
  } catch {
    // The choice then lasts until the page is closed.
  }
}

/**
 * time: for one card. gap: before the next card of the same stage.
 * lead: how long after its last card starts the next stage begins. New cards wait for longer:
 * until everything before them has finished.
 */
const TIMING: Record<Stage, { time: number; gap: number; lead: number }> = {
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
const SHUFFLED_BACKS = 4;
const COUNT_TIME = 600;
/** The Cultist is defeated, and is back at once. */
const SLAIN_TIME = 700;
/** A Hero's effect goes to the card that copies it. What it does then starts. */
const COPY_TIME = 800;
/** When a new Event, shown large, has shrunk into its place. The rest is its light. */
const EVENT_LANDS = 0.74;
/** An Event's effect: its strip lights up, and light flies from it to what it helps. */
const EFFECT_TIME = 1100;
const EFFECT_AFTER = 160;
const EFFECT_GAP = 350;
const SPARKS = 5;
/** A Soul Gem breaks into this many pieces when it leaves. */
const SHARDS = 9;
const SMOOTH = 'cubic-bezier(0.3, 0, 0.25, 1)';

const PURPLE = 'sepia(0.8) hue-rotate(215deg) saturate(3)';
const RED = 'sepia(0.7) hue-rotate(-45deg) saturate(2.4)';
const GLOW = '0 0 34px #ff5a3c';
const COPY_GLOW = '0 0 0 3px #c08bff, 0 0 30px #c08bff';

/** How long the opponent's numbers wait for the cards they come from. */
let countDelay = 0;

/** Ends each thing that is still moving. */
const running = new Set<() => void>();
export const isMoving = () => running.size > 0;
export function finishMotion(): void {
  countDelay = 0;
  for (const end of [...running]) end();
}

function play(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions, atEnd: () => void): void {
  const animation = element.animate(frames, options);
  const end = () => {
    if (!running.delete(end)) return;
    animation.cancel();
    atEnd();
  };
  running.add(end);
  animation.onfinish = end;
}

type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;

/** The transform that makes something at `to` look as if it were at `from`. */
function offset(from: Box, to: Box, size = 1): { x: number; y: number; scale: number } {
  return {
    x: from.left + from.width / 2 - to.left - to.width / 2,
    y: from.top + from.height / 2 - to.top - to.height / 2,
    scale: (from.width / to.width) * size,
  };
}

const at = ({ x, y, scale }: { x: number; y: number; scale: number }, turn = 0) =>
  `perspective(900px) translate(${x}px, ${y}px) scale(${scale}) rotateY(${turn}deg)`;
const HOME = { x: 0, y: 0, scale: 1 };

function place(element: HTMLElement, { left, top, width, height }: Box): HTMLElement {
  element.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
  return element;
}

function copyOf(card: Element, box: Box): HTMLElement {
  const copy = card.cloneNode(true) as HTMLElement;
  copy.className = `${copy.className.replace(/\b(live|marked)\b/g, '')} flying`;
  for (const name of ['data-card', 'data-instance', 'data-choice', 'data-moving']) copy.removeAttribute(name);
  copy.querySelectorAll('.badge').forEach((badge) => badge.remove());
  return place(copy, box);
}

function cardBack(box: Box): HTMLElement {
  const back = document.createElement('div');
  back.className = 'card card-back flying';
  return place(back, box);
}

/** Where a card is seen. One that is scrolled out of its strip counts as being at the strip's edge. */
function seenBox(card: Element): Box {
  const { left, top, width, height } = card.getBoundingClientRect();
  const strip = card.closest('.reel')?.getBoundingClientRect();
  if (!strip) return { left, top, width, height };
  return { left: Math.max(strip.left, Math.min(left, strip.right - width)), top, width, height };
}

/** A card-shaped box over the middle of a pile. */
function pileBox({ left, top, width, height }: Box): Box {
  const wide = Math.min(width, (height * 590) / 830);
  const tall = (wide * 830) / 590;
  return { left: left + (width - wide) / 2, top: top + (height - tall) / 2, width: wide, height: tall };
}

/** An empty box in the layer, in the colour of an Event. */
function eventBox(state: GameState, event: CardId, name: string, box: Box): HTMLElement {
  const { faction, type } = definition(state, event);
  const element = document.createElement('div');
  element.className = `${name} ${faction ?? type}`;
  return place(element, box);
}

/** A whole Event card, in the middle of the screen. */
function largeEvent(state: GameState, event: CardId, strip: Element): HTMLElement {
  const width = Math.min(520, innerWidth * 0.6, (innerHeight * 0.62) / EVENT_RATIO);
  const height = width * EVENT_RATIO;
  const card = eventBox(state, event, 'event-shown', { left: (innerWidth - width) / 2, top: (innerHeight - height) / 2, width, height });
  const { name, text } = definition(state, event);
  for (const [tag, words] of [['small', 'New Event'], ['b', name], ['p', text]] as const) {
    card.append(Object.assign(document.createElement(tag), { textContent: words }));
  }
  const addPicture = () => {
    const picture = strip.querySelector<HTMLImageElement>('.scan');
    if (!picture?.complete || picture.naturalWidth === 0 || card.querySelector('.scan')) return;
    const copy = picture.cloneNode() as HTMLElement;
    copy.classList.add('ready');
    card.append(copy);
  };
  addPicture();
  // Often this Event was never seen before, so its picture arrives on the way.
  strip.addEventListener('load', addPicture, { capture: true, once: true });
  return card;
}

/** When each move starts, in milliseconds. The first one starts at `from`. */
function schedule(moves: readonly CardMove[], from: number): { starts: number[]; opponentAt: number; total: number } {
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

/**
 * Call this before the table is redrawn: it remembers where everything was.
 * Call start once the table shows the new position. It is over after `time` milliseconds.
 */
export function prepareMotion(
  root: HTMLElement,
  layer: HTMLElement,
  before: GameState,
  after: GameState,
  action: Action,
): { start: () => void; time: number } {
  finishMotion();
  if (!motionOn()) return { start: () => {}, time: 0 };
  const moves = cardMoves(before, after, action);
  const news = after.log.slice(before.log.length);
  const copied = news.flatMap((entry) => (entry.type === 'copy' ? [entry.card] : []));
  const { starts, opponentAt, total } = schedule(moves, copied.length > 0 ? COPY_TIME : 0);
  // A Fanatic's effect is the Event's too. Play all can set off several at once.
  const effects = news.flatMap((entry): { event: CardId; from?: CardId; to?: CardId | undefined }[] => {
    if (entry.type === 'eventEffect') return [{ event: entry.card, to: entry.to }];
    const isFanatic = entry.type === 'trophy' && after.cards[entry.card] === 'fanatic';
    return isFanatic && before.event !== null ? [{ event: before.event, from: entry.card }] : [];
  });
  countDelay = scaled(opponentAt);

  const find = (card: CardId) => root.querySelector<HTMLElement>(`[data-instance="${card}"]`);
  const findPile = (name: Place) => root.querySelector(`[data-place="${name}"] :is(.art, .event-art)`)?.getBoundingClientRect();
  const oldFace = root.querySelector('.event-face')?.cloneNode(true) as HTMLElement | undefined;
  const seen = new Map<CardId, { element: HTMLElement; box: Box }>();
  for (const { card } of moves) {
    const element = find(card) ?? root.querySelector<HTMLElement>(`[data-choice="${card}"]`);
    if (element && !seen.has(card)) seen.set(card, { element: element.cloneNode(true) as HTMLElement, box: seenBox(element) });
  }
  // The Cultist is defeated but never leaves, so it has no move.
  const slain = news.flatMap((entry) =>
    entry.type === 'defeat' && !moves.some(({ card }) => card === entry.card) ? [entry.card] : [],
  );

  const start = () => {
    /** Light runs over the Event, a ring leaves it, and sparks fly to what it helps, which lights up. */
    const showEffect = (event: CardId, from: Box, to: Box | null | undefined, begin: number) => {
      const add = (name: string, box: Box, frames: Keyframe[], start: number, time: number, easing = 'ease-out') => {
        const element = eventBox(after, event, name, box);
        layer.append(element);
        play(element, frames, { duration: scaled(time), delay: scaled(begin + start), easing, fill: 'both' }, () => element.remove());
      };
      const ring = [{ opacity: 0, transform: 'none' }, { opacity: 1, transform: 'scale(1.03)', offset: 0.25 }, { opacity: 0, transform: 'scale(1.16, 1.5)' }];
      add('event-light', from, [{ opacity: 0, backgroundPosition: '130% 0' }, { opacity: 1, offset: 0.2 }, { opacity: 1, offset: 0.7 }, { opacity: 0, backgroundPosition: '-30% 0' }], 0, 620);
      add('event-ring', from, ring, 0, 620);
      if (!to) return;
      const size = 16;
      const middle = { left: from.left + from.width / 2 - size / 2, top: from.top + from.height / 2 - size / 2, width: size, height: size };
      const { x, y } = offset(to, middle);
      for (let spark = 0; spark < SPARKS; spark++) {
        // They fan out at first, and meet again at the end.
        const side = spark - (SPARKS - 1) / 2;
        const spread = { x: x * 0.4 + side * 34, y: y * 0.4 - Math.abs(side) * 14 };
        add('event-spark', middle, [
          { opacity: 0, transform: 'scale(0.3)' },
          { opacity: 1, transform: `translate(${spread.x}px, ${spread.y}px) scale(1.2)`, offset: 0.45 },
          { opacity: 1, transform: `translate(${x}px, ${y}px) scale(0.7)`, offset: 0.95 },
          { opacity: 0, transform: `translate(${x}px, ${y}px) scale(0.2)` },
        ], 180 + spark * 45, 460, SMOOTH);
      }
      add('event-ring', to, ring, 600, EFFECT_TIME - 600);
    };

    /** A new Event turns over in the middle of the screen, stays a moment, then shrinks into its strip. */
    const showEvent = (event: CardId, box: Box, start: number) => {
      const { time } = TIMING.event;
      const options = { duration: scaled(time), delay: scaled(start), easing: 'linear', fill: 'both' as const };
      const face = strip!.querySelector<HTMLElement>('.event-face');
      if (face) play(face, [{ opacity: 0 }, { opacity: 0, offset: EVENT_LANDS - 0.02 }, { opacity: 1, offset: EVENT_LANDS }, { opacity: 1 }], options, () => {});
      const card = largeEvent(after, event, strip!);
      const { left, top, width, height } = card.style;
      const shownAt = { left: parseFloat(left), top: parseFloat(top), width: parseFloat(width), height: parseFloat(height) };
      const deck = findPile('centerDeck');
      const first = deck ? offset(pileBox(deck), shownAt) : { x: 0, y: 0, scale: 0.2 };
      const last = offset(box, shownAt);
      // At the end only the band of the card that the strip shows is left.
      const band = Math.max(0, (1 - box.height / (box.width * EVENT_RATIO)) * 50);
      const frames: Keyframe[] = [
        { transform: at(first, 180), opacity: 0, clipPath: 'inset(0% round 12px)', easing: SMOOTH },
        { transform: at({ x: first.x * 0.85, y: first.y * 0.85, scale: first.scale }, 160), opacity: 1, offset: 0.03, easing: SMOOTH },
        { transform: at({ x: 0, y: 0, scale: 1.04 }), opacity: 1, offset: 0.27, easing: 'ease-out' },
        { transform: at(HOME), clipPath: 'inset(0% round 12px)', opacity: 1, offset: 0.6, easing: SMOOTH },
        { transform: at(last), clipPath: `inset(${band}% 0% round 12px)`, opacity: 1, offset: EVENT_LANDS },
        { transform: at(last), clipPath: `inset(${band}% 0% round 12px)`, opacity: 0, offset: EVENT_LANDS + 0.03 },
        { transform: at(last), clipPath: `inset(${band}% 0% round 12px)`, opacity: 0 },
      ];
      // The table dims in the Event's colour, and light bursts from behind the card.
      const glow = eventBox(after, event, 'event-glow', { left: 0, top: 0, width: innerWidth, height: innerHeight });
      const burst = eventBox(after, event, 'event-burst', shownAt);
      layer.append(glow, burst, card);
      play(glow, [{ opacity: 0 }, { opacity: 1, offset: 0.25 }, { opacity: 1, offset: 0.6 }, { opacity: 0, offset: EVENT_LANDS }, { opacity: 0 }], options, () => glow.remove());
      play(burst, [
        { opacity: 0, transform: 'scale(0.4) rotate(0deg)', offset: 0 },
        { opacity: 0, transform: 'scale(0.4) rotate(0deg)', offset: 0.18 },
        { opacity: 1, transform: 'scale(1.35) rotate(12deg)', offset: 0.32 },
        { opacity: 0, transform: 'scale(1.6) rotate(30deg)', offset: 0.62 },
        { opacity: 0 },
      ], options, () => burst.remove());
      play(card, frames, options, () => card.remove());
      showEffect(event, box, null, start + time * EVENT_LANDS - 40);
    };

    /** The old Event stays in its place until the new one lands on it. */
    const pushOut = (event: CardId, box: Box, start: number, to: Place) => {
      const old = eventBox(after, event, 'event-art event-old', box);
      if (oldFace) old.append(oldFace);
      const target = findPile(to);
      const end = target ? offset(pileBox(target), box) : { x: 0, y: 0, scale: 0.2 };
      const { time } = TIMING.event;
      const options = { duration: scaled(time), delay: scaled(start), easing: 'linear', fill: 'both' as const };
      layer.append(old);
      play(old, [
        { transform: at(HOME), opacity: 1, filter: 'none' },
        { transform: at(HOME), opacity: 1, filter: 'none', offset: 0.6, easing: SMOOTH },
        { transform: `${at({ x: end.x, y: end.y, scale: 0.2 })} rotate(200deg)`, opacity: 0, filter: 'brightness(0.6)', offset: 0.85 },
        { transform: `${at({ x: end.x, y: end.y, scale: 0.2 })} rotate(200deg)`, opacity: 0, filter: 'brightness(0.6)' },
      ], options, () => old.remove());
    };

    const shuffled: Partial<Record<Stage, number>> = {};
    const fly = (ghost: HTMLElement, frames: Keyframe[], stage: Stage, start: number, time = TIMING[stage].time) => {
      layer.append(ghost);
      const options = { duration: scaled(time), delay: scaled(start), easing: SMOOTH, fill: 'both' as const };
      play(ghost, frames, options, () => ghost.remove());
    };
    const moveReal = (element: HTMLElement, frames: Keyframe[], stage: Stage, start: number, time = TIMING[stage].time) => {
      element.dataset.moving = '';
      const options = { duration: scaled(time), delay: scaled(start), easing: SMOOTH, fill: 'backwards' as const };
      play(element, frames, options, () => delete element.dataset.moving);
    };

    /** Adds a piece of light in the colour of the Soul Gems for a while. */
    const gemLight = (name: string, box: Box, frames: Keyframe[], start: number, time: number) => {
      const element = document.createElement('div');
      element.className = `${name} gem`;
      layer.append(place(element, box));
      play(element, frames, { duration: scaled(time), delay: scaled(start), easing: 'ease-out', fill: 'both' }, () => element.remove());
    };
    const gemRing = (box: Box, start: number) =>
      gemLight('gem-ring', box, [{ opacity: 0, transform: 'none' }, { opacity: 1, transform: 'scale(1.04)', offset: 0.2 }, { opacity: 0, transform: 'scale(1.35)' }], start, 520);
    const gemSparks = (box: Box, start: number, count: number) => {
      const size = 13;
      const middle = { left: box.left + box.width / 2 - size / 2, top: box.top + box.height / 2 - size / 2, width: size, height: size };
      for (let spark = 0; spark < count; spark++) {
        const angle = (spark / count) * 2 * Math.PI + 0.3;
        const far = box.width * (0.75 + 0.3 * (spark % 3));
        const [x, y] = [Math.cos(angle) * far, Math.sin(angle) * far];
        gemLight('gem-spark', middle, [
          { opacity: 1, transform: 'scale(0.4)' },
          { opacity: 1, transform: `translate(${x * 0.8}px, ${y * 0.8}px) scale(1.2) rotate(90deg)`, offset: 0.55 },
          { opacity: 0, transform: `translate(${x}px, ${y + 24}px) scale(0.2) rotate(200deg)` },
        ], start, 560);
      }
    };
    /** A Soul Gem rises from its pile face down, turns over in a burst of light, and settles beside the hand. */
    const gemArrives = (card: CardId, start: number) => {
      const element = find(card);
      const pile = findPile('gemPile');
      if (!element || !pile) return;
      const { time } = TIMING.gemArrive;
      const box = seenBox(element);
      const first = offset(pileBox(pile), box);
      const high = { x: 0, y: -box.height * 0.45, scale: 1.18 };
      const lifted = { ...box, left: box.left - box.width * 0.4, top: box.top + high.y + box.height / 2 - box.width * 0.9, width: box.width * 1.8, height: box.width * 1.8 };
      gemLight('gem-burst', lifted, [
        { opacity: 0, transform: 'scale(0.3)' },
        { opacity: 1, transform: 'scale(1.1) rotate(20deg)', offset: 0.3 },
        { opacity: 0, transform: 'scale(1.35) rotate(50deg)' },
      ], start + time * 0.4, time * 0.55);
      fly(cardBack(box), [
        { transform: at(first), opacity: 0 },
        { transform: at(first), opacity: 1, offset: 0.02 },
        { transform: at(high, -90), opacity: 1, offset: 0.45 },
        { transform: at(high, -90), opacity: 0, offset: 0.45 },
        { transform: at(high, -90), opacity: 0 },
      ], 'gemArrive', start);
      // Its own place is still empty then, so a copy above the table does the turn.
      fly(copyOf(element, box), [
        { transform: at(high, 90), opacity: 0 },
        { transform: at(high, 90), opacity: 0, offset: 0.45 },
        { transform: at(high, 90), opacity: 1, filter: 'brightness(2.2)', offset: 0.45 },
        { transform: at({ ...high, scale: 1.26 }), opacity: 1, filter: 'brightness(1.4)', offset: 0.6 },
        { transform: at(high), opacity: 1, filter: 'none', offset: 0.75 },
        { transform: at(HOME), opacity: 1, filter: 'none' },
      ], 'gemArrive', start);
      moveReal(element, [{ opacity: 0 }, { opacity: 0 }], 'gemArrive', start);
      gemSparks({ ...box, top: box.top + high.y }, start + time * 0.45, 10);
      gemRing(box, start + time * 0.93);
    };
    /** Used or not, a Soul Gem lights up and breaks into pieces that drift away. */
    const gemLeaves = (card: CardId, start: number) => {
      const old = seen.get(card);
      if (!old) return;
      const { time } = TIMING.gemLeave;
      const { box } = old;
      const breaks = 0.34;
      const up = 'translateY(-16px) scale(1.07)';
      fly(copyOf(old.element, box), [
        { transform: 'none', filter: 'none', opacity: 1 },
        { transform: up, filter: 'brightness(2.4) saturate(1.4)', opacity: 1, offset: breaks },
        { transform: up, opacity: 0, offset: breaks },
        { transform: up, opacity: 0 },
      ], 'gemLeave', start);
      // Slices around the middle, each cut from its own copy of the card.
      const corner = (turn: number) => `${50 + 110 * Math.cos(turn)}% ${50 + 110 * Math.sin(turn)}%`;
      for (let shard = 0; shard < SHARDS; shard++) {
        const [from, to] = [shard, shard + 1].map((step) => (step / SHARDS) * 2 * Math.PI) as [number, number];
        const middle = (from + to) / 2;
        const far = box.width * (0.45 + 0.2 * (shard % 3));
        const piece = copyOf(old.element, box);
        piece.style.clipPath = `polygon(50% 50%, ${corner(from)}, ${corner(to)})`;
        fly(piece, [
          { transform: up, opacity: 0 },
          { transform: up, opacity: 0, offset: breaks },
          { transform: up, opacity: 1, filter: 'brightness(2.2)', offset: breaks },
          { transform: `translate(${Math.cos(middle) * far}px, ${Math.sin(middle) * far - 40}px) rotate(${shard % 2 ? 50 : -50}deg) scale(0.45)`, opacity: 0, filter: 'brightness(1.4)' },
        ], 'gemLeave', start);
      }
      gemRing(box, start + time * (breaks - 0.05));
      gemSparks(box, start + time * breaks, 8);
    };

    // Measured before anything moves. The first Event brings a new strip.
    const strip = root.querySelector<HTMLElement>('.event-strip');
    const stripBox = strip?.getBoundingClientRect();
    const helped = effects.map((effect) => {
      const target = effect.to !== undefined ? find(effect.to) : root.querySelector('[data-total=player]');
      return target ? seenBox(target) : null;
    });

    if (stripBox) effects.forEach((effect, index) => {
      const source = effect.from === undefined ? undefined : seen.get(effect.from)?.box;
      showEffect(effect.event, source ?? stripBox, source ? stripBox : helped[index], EFFECT_AFTER + index * EFFECT_GAP);
    });

    moves.forEach((move, index) => {
      const { card, stage, from, to } = move;
      const start = starts[index]!;
      if (stage === 'event') {
        if (stripBox) (to === 'event' ? showEvent : pushOut)(card, stripBox, start, to);
        return;
      }
      if (stage === 'gemArrive' || stage === 'gemLeave') return (stage === 'gemArrive' ? gemArrives : gemLeaves)(card, start);
      const landsAt = start + TIMING[stage].time * 0.9;
      // A discard pile shows its newest card only once that card has landed.
      const top = root.querySelector<HTMLElement>(`[data-place="${to}"] [data-top="${card}"]`);
      if (top) play(top, [{ opacity: 0 }, { opacity: 0 }], { duration: scaled(landsAt) }, () => {});
      const whirl = root.querySelector<HTMLElement>(`[data-place="${to}"] .whirl`);
      if (whirl) {
        const swell = [{ transform: 'none' }, { transform: 'scale(1.22)', filter: 'brightness(1.6)' }, { transform: 'none' }];
        play(whirl, swell, { duration: scaled(360), delay: scaled(landsAt - 120) }, () => {});
      }
      const old = from === 'deck' || from === 'centerDeck' ? undefined : seen.get(card);
      const fromPile = findPile(from);
      const source = old?.box ?? (fromPile && pileBox(fromPile));
      if (!source) return;

      if (stage === 'reshuffle' || stage === 'recycle') {
        const count = (shuffled[stage] = (shuffled[stage] ?? 0) + 1);
        const target = findPile(to);
        if (count > SHUFFLED_BACKS || !target || !fromPile) return;
        const back = cardBack(pileBox(fromPile));
        const end = offset(pileBox(target), pileBox(fromPile));
        const hop = { x: end.x / 2, y: end.y / 2 - 46, scale: 1 };
        fly(back, [{ transform: at(HOME), opacity: 0 }, { transform: at(hop), opacity: 1 }, { transform: at(end), opacity: 0 }], stage, start);
        return;
      }

      const isOnTable = to === 'hand' || to === 'played' || to === 'constructs' || to === 'trophies' || to === 'row';
      if (isOnTable) {
        const element = find(card);
        if (!element) return; // The hand gives way to the result when the game ends.
        const box = seenBox(element);
        const first = offset(source, box);
        // A strip would cut off a card flying into it, so a copy flies and the card waits unseen.
        const arrive = (frames: Keyframe[]) => {
          if (!element.closest('.reel')) return moveReal(element, frames, stage, start);
          fly(copyOf(element, box), frames, stage, start);
          moveReal(element, [{ opacity: 0 }, { opacity: 0 }], stage, start);
        };
        if (old) {
          arrive( [{ transform: at(first), zIndex: 3 }, { transform: at(HOME), zIndex: 3 }]);
          return;
        }
        // Face down for the first half of the way, face up for the second.
        const half = { x: first.x / 2, y: first.y / 2, scale: (first.scale + 1) / 2 };
        arrive([
          { transform: at(half, 90), opacity: 0 },
          { transform: at(half, 90), opacity: 0, offset: 0.5 },
          { transform: at(half, 90), opacity: 1, offset: 0.5 },
          { transform: at(HOME), opacity: 1 },
        ]);
        fly(cardBack(box), [
          { transform: at(first), opacity: 0 },
          { transform: at(first), opacity: 1, offset: 0.02 },
          { transform: at(half, -90), opacity: 1, offset: 0.5 },
          { transform: at(half, -90), opacity: 0, offset: 0.5 },
          { transform: at(half, -90), opacity: 0 },
        ], stage, start);
        return;
      }

      const ghost = old ? copyOf(old.element, source) : cardBack(source);
      // A copy of a card waits where the card was. A card back only appears when it is its turn.
      const appear: Keyframe[] = old ? [] : [{ opacity: 0 }];
      const first = old ? {} : { offset: 0.02 };
      if (stage === 'consume' && to !== 'opponentDiscard') {
        ghost.classList.add('consumed');
        fly(ghost, [
          ...appear,
          { transform: 'none', filter: 'none', clipPath: 'circle(75%)', opacity: 1, ...first },
          { transform: 'scale(1.07)', filter: `brightness(1.05) ${RED}`, clipPath: 'circle(75%)', boxShadow: GLOW, opacity: 1, offset: 0.3 },
          { transform: 'scale(0.35) rotate(25deg)', filter: `brightness(0.25) ${RED}`, clipPath: 'circle(0%)', boxShadow: GLOW, opacity: 1 },
        ], stage, start);
        return;
      }
      const owner = to === 'under' && Object.entries(after.under).find(([, cards]) => cards.includes(card))?.[0];
      const pile = (owner && find(Number(owner))?.getBoundingClientRect()) || findPile(to) || root.querySelector(`.piles [data-card="${after.cards[card]}"]`)?.getBoundingClientRect();
      // A banished starting card leaves the game, so it shrinks away on the spot.
      const end = pile ? offset(pileBox(pile), source) : { x: 0, y: 0, scale: 0.2 };
      // The Void pulls cards in, turning.
      const turn = (degrees: number) => ` rotate(${to === 'void' ? degrees : 0}deg)`;
      if (to === 'void') end.scale *= 0.4;
      const tint = stage === 'defeat' ? RED : stage === 'banish' ? PURPLE : null;
      fly(ghost, [
        ...appear,
        { transform: at(HOME) + turn(0), opacity: 1, filter: 'none', ...first },
        ...(tint ? [{ transform: at({ x: 0, y: 0, scale: 1.05 }) + turn(0), filter: tint, opacity: 1, offset: 0.35 }] : []),
        { transform: at({ x: end.x * 0.85, y: end.y * 0.85, scale: 1 + (end.scale - 1) * 0.85 }) + turn(150), opacity: 1, filter: tint ?? 'none', offset: 0.85 },
        { transform: at(end) + turn(240), opacity: 0, filter: tint ?? 'none' },
      ], stage, start);
    });

    for (const card of slain) {
      const element = find(card);
      if (!element) continue;
      fly(copyOf(element, seenBox(element)), [
        { transform: 'none', filter: 'none', clipPath: 'circle(140%)' },
        { transform: 'scale(1.6) rotate(-4deg)', filter: `brightness(1.5) ${RED}`, clipPath: 'circle(140%)', boxShadow: GLOW, offset: 0.25 },
        { transform: 'scale(1.5) rotate(4deg)', filter: `brightness(1) ${RED}`, clipPath: 'circle(140%)', boxShadow: GLOW, offset: 0.45 },
        { transform: 'scale(0.6) rotate(25deg)', filter: `brightness(0.25) ${RED}`, clipPath: 'circle(0%)', offset: 0.85 },
        { transform: 'scale(0.6)', clipPath: 'circle(0%)' },
      ], 'defeat', 0, SLAIN_TIME);
      moveReal(element, [{ opacity: 0 }, { opacity: 0, transform: 'scale(0.8)', offset: 0.7 }, { opacity: 1, transform: 'none' }], 'defeat', 0, SLAIN_TIME);
    }

    for (const card of copied) {
      const element = find(card);
      const played = after.log.slice(0, after.log.findLastIndex((entry) => entry.type === 'copy' && entry.card === card));
      const copier = played.findLast((entry) => entry.type === 'play');
      const target = copier?.type === 'play' ? find(copier.card) : null;
      if (!element || !target) continue;
      const [from, to] = [seenBox(element), seenBox(target)];
      const end = offset(to, from);
      fly(copyOf(element, from), [
        { transform: at(HOME), opacity: 1 },
        { transform: at({ x: 0, y: -10, scale: 1.4 }), boxShadow: COPY_GLOW, opacity: 1, offset: 0.35 },
        { transform: at({ ...end, scale: 1.2 }), boxShadow: COPY_GLOW, opacity: 1, offset: 0.8 },
        { transform: at(end), opacity: 0 },
      ], 'play', 0, COPY_TIME);
    }
  };
  const effectsEnd = effects.length > 0 ? EFFECT_AFTER + (effects.length - 1) * EFFECT_GAP + EFFECT_TIME : 0;
  return { start, time: scaled(Math.max(total, effectsEnd)) };
}

/** The moving card that can be seen at this point, if any. */
function movingCardAt({ clientX: x, clientY: y }: MouseEvent): HTMLElement | null {
  for (const card of document.querySelectorAll<HTMLElement>('[data-moving]')) {
    const { left, right, top, bottom } = card.getBoundingClientRect();
    if (x >= left && x <= right && y >= top && y <= bottom && getComputedStyle(card).opacity !== '0') return card;
  }
  return null;
}

/** A press that moves further than this, in pixels, is not a click. */
const CLICK_SLACK = 10;

/**
 * Lets a click or key end the motion at once. The click still counts: for the moving card that was
 * seen under the pointer, or else for the button that belongs there once everything has landed.
 */
export function listenToFinish(): () => void {
  let meant: { button: HTMLElement; x: number; y: number } | null = null;
  const onPointerDown = (event: PointerEvent) => {
    meant = null;
    if (!isMoving() || event.button !== 0) return;
    const { clientX: x, clientY: y } = event;
    const card = movingCardAt(event);
    finishMotion();
    if ((event.target as Element).closest('.show')) return; // The opponent's turn has its own way to skip.
    const button = card ?? document.elementFromPoint(x, y)?.closest<HTMLElement>('button');
    if (button) meant = { button, x, y };
  };
  const onClick = (event: MouseEvent) => {
    const target = meant;
    meant = null;
    if (!target || !event.isTrusted || target.button.contains(event.target as Node)) return;
    event.stopPropagation();
    event.preventDefault();
    if (Math.hypot(event.clientX - target.x, event.clientY - target.y) <= CLICK_SLACK) target.button.click();
  };
  window.addEventListener('pointerdown', onPointerDown, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('keydown', finishMotion, true);
  return () => {
    window.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('keydown', finishMotion, true);
    finishMotion();
  };
}

/** A number of the opponent's that counts up when it grows. */
export function Count({ value, state }: { value: number; state: GameState }) {
  const [shown, setShown] = useState(value);
  const last = useRef(value);
  useLayoutEffect(() => {
    const from = last.current;
    last.current = value;
    if (value <= from || !motionOn()) {
      setShown(value);
      return;
    }
    const start = performance.now() + countDelay;
    let frame = requestAnimationFrame(function tick(now) {
      const done = Math.min(1, Math.max(0, (now - start) / scaled(COUNT_TIME)));
      setShown(Math.round(from + (value - from) * done));
      if (done < 1) frame = requestAnimationFrame(tick);
      else running.delete(end);
    });
    const stop = () => {
      cancelAnimationFrame(frame);
      running.delete(end);
    };
    const end = () => {
      stop();
      setShown(value);
    };
    running.add(end);
    return stop;
  }, [state]);
  return <span class={shown < value ? 'count-up counting' : 'count-up'}>{shown}</span>;
}

/** A number that lights up for a moment when it changes. */
export function Pulse({ value }: { value: number }) {
  const element = useRef<HTMLSpanElement>(null);
  const last = useRef(value);
  useLayoutEffect(() => {
    if (value !== last.current && motionOn()) {
      element.current!.animate(
        [{ transform: 'scale(1.35)', color: '#ffd97a' }, { transform: 'none' }],
        { duration: scaled(380), easing: 'ease-out' },
      );
    }
    last.current = value;
  }, [value]);
  return <span class="count-up" ref={element}>{value}</span>;
}
