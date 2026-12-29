import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Action } from '../engine/game.ts';
import type { CardId, GameState } from '../engine/state.ts';
import type { CardMove, Place, Stage } from './cardMoves.ts';
import { cardMoves, STAGES } from './cardMoves.ts';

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
  acquire: { time: 320, gap: 60, lead: 120 },
  defeat: { time: 420, gap: 60, lead: 220 },
  banish: { time: 440, gap: 60, lead: 220 },
  discard: { time: 260, gap: 25, lead: 130 },
  reshuffle: { time: 220, gap: 45, lead: 170 },
  draw: { time: 280, gap: 70, lead: 0 },
  consume: { time: 650, gap: 180, lead: 480 },
  lose: { time: 320, gap: 60, lead: 200 },
  slide: { time: 280, gap: 0, lead: 130 },
  recycle: { time: 220, gap: 45, lead: 170 },
  refill: { time: 320, gap: 90, lead: 0 },
};
/** Everything but the hand carries on while cards are drawn. */
const AFTER_DRAW = 200;
/** A reshuffle shows this many card backs, however many cards there are. */
const SHUFFLED_BACKS = 4;
const COUNT_TIME = 600;
const SMOOTH = 'cubic-bezier(0.3, 0, 0.25, 1)';

const PURPLE = 'sepia(0.8) hue-rotate(215deg) saturate(3)';
const RED = 'sepia(0.7) hue-rotate(-45deg) saturate(2.4)';
const GLOW = '0 0 34px #ff5a3c';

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

const PILE_SIZE = 0.6;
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

/** A card-shaped box over the middle of a pile. */
function pileBox({ left, top, width, height }: Box): Box {
  const tall = (width * PILE_SIZE * 830) / 590;
  return { left: left + (width * (1 - PILE_SIZE)) / 2, top: top + (height - tall) / 2, width: width * PILE_SIZE, height: tall };
}

/** When each move starts, in milliseconds. */
function schedule(moves: readonly CardMove[]): { starts: number[]; opponentAt: number; total: number } {
  const starts: number[] = [];
  let opponentAt = 0;
  let clock = 0;
  /** When everything so far has finished. */
  let quiet = 0;
  for (const stage of STAGES) {
    const { gap, lead } = TIMING[stage];
    const isShuffle = stage === 'reshuffle' || stage === 'recycle';
    // New cards stay out of sight until the table has settled.
    if (stage === 'draw' || stage === 'refill') clock = Math.max(clock, quiet);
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
  const { starts, opponentAt, total } = schedule(moves);
  countDelay = scaled(opponentAt);

  const find = (card: CardId) => root.querySelector<HTMLElement>(`[data-instance="${card}"]`);
  const findPile = (name: Place) => root.querySelector(`[data-place="${name}"]`)?.getBoundingClientRect();
  const seen = new Map<CardId, { element: HTMLElement; box: Box }>();
  for (const { card } of moves) {
    const element = find(card) ?? root.querySelector<HTMLElement>(`[data-choice="${card}"]`);
    if (element && !seen.has(card)) seen.set(card, { element: element.cloneNode(true) as HTMLElement, box: element.getBoundingClientRect() });
  }
  // The Cultist is defeated but never leaves, so it has no move.
  const struck = after.log
    .slice(before.log.length)
    .flatMap((entry) => (entry.type === 'defeat' && !moves.some(({ card }) => card === entry.card) ? [entry.card] : []));

  const start = () => {
    const shuffled: Partial<Record<Stage, number>> = {};
    const fly = (ghost: HTMLElement, frames: Keyframe[], stage: Stage, start: number) => {
      layer.append(ghost);
      const options = { duration: scaled(TIMING[stage].time), delay: scaled(start), easing: SMOOTH, fill: 'both' as const };
      play(ghost, frames, options, () => ghost.remove());
    };
    const moveReal = (element: HTMLElement, frames: Keyframe[], stage: Stage, start: number) => {
      element.dataset.moving = '';
      const options = { duration: scaled(TIMING[stage].time), delay: scaled(start), easing: SMOOTH, fill: 'backwards' as const };
      play(element, frames, options, () => delete element.dataset.moving);
    };

    moves.forEach((move, index) => {
      const { card, stage, from, to } = move;
      const start = starts[index]!;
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

      const isOnTable = to === 'hand' || to === 'played' || to === 'constructs' || to === 'row';
      if (isOnTable) {
        const element = find(card);
        if (!element) return; // The hand gives way to the result when the game ends.
        const box = element.getBoundingClientRect();
        const first = offset(source, box);
        if (old) {
          moveReal(element, [{ transform: at(first), zIndex: 3 }, { transform: at(HOME), zIndex: 3 }], stage, start);
          return;
        }
        // Face down for the first half of the way, face up for the second.
        const half = { x: first.x / 2, y: first.y / 2, scale: (first.scale + 1) / 2 };
        moveReal(element, [
          { transform: at(half, 90), opacity: 0 },
          { transform: at(half, 90), opacity: 0, offset: 0.5 },
          { transform: at(half, 90), opacity: 1, offset: 0.5 },
          { transform: at(HOME), opacity: 1 },
        ], stage, start);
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
      const pile = findPile(to) ?? root.querySelector(`.piles [data-card="${after.cards[card]}"]`)?.getBoundingClientRect();
      // A banished starting card leaves the game, so it shrinks away on the spot.
      const end = pile ? offset(pileBox(pile), source) : { x: 0, y: 0, scale: 0.2 };
      const tint = stage === 'defeat' ? RED : stage === 'banish' ? PURPLE : null;
      fly(ghost, [
        ...appear,
        { transform: at(HOME), opacity: 1, filter: 'none', ...first },
        ...(tint ? [{ transform: at({ x: 0, y: 0, scale: 1.05 }), filter: tint, opacity: 1, offset: 0.35 }] : []),
        { transform: at({ x: end.x * 0.85, y: end.y * 0.85, scale: 1 + (end.scale - 1) * 0.85 }), opacity: 1, filter: tint ?? 'none', offset: 0.85 },
        { transform: at(end), opacity: 0, filter: tint ?? 'none' },
      ], stage, start);
    });

    for (const card of struck) {
      const element = find(card);
      if (element) moveReal(element, [{ filter: 'none' }, { filter: RED, transform: 'scale(0.94)' }, { filter: 'none' }], 'defeat', 0);
    }
  };
  return { start, time: scaled(total) };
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
