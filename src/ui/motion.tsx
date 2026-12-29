import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { GameState } from '../engine/state.ts';

/*
 * Animations only show how the table got to where it already is. The game has moved on before
 * they start, so saving, undo and the next move never wait for them.
 */

const CONSUME_TIME = 650;
const CONSUME_STAGGER = 180;
const COUNT_DELAY = 620;
const COUNT_TIME = 600;

/** The device can ask for less motion. */
export const motionOn = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Copies cards that are about to leave. Call the result after the table has been redrawn. */
export function prepareConsume(cards: readonly Element[]): (layer: HTMLElement) => void {
  if (!motionOn()) return () => {};
  const copies = cards.map((card) => {
    const { left, top, width, height } = card.getBoundingClientRect();
    const copy = card.cloneNode(true) as HTMLElement;
    copy.className = `${copy.className.replace(/\b(live|marked)\b/g, '')} consumed`;
    copy.removeAttribute('data-card');
    copy.removeAttribute('data-instance');
    copy.querySelectorAll('.badge').forEach((badge) => badge.remove());
    copy.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
    return copy;
  });
  return (layer) =>
    copies.forEach((copy, index) => {
      layer.append(copy);
      const animation = copy.animate(
        [
          { transform: 'none', filter: 'none', clipPath: 'circle(75%)' },
          { transform: 'scale(1.07)', filter: 'brightness(1.05) sepia(0.7) hue-rotate(-45deg) saturate(2.4)', clipPath: 'circle(75%)', offset: 0.3 },
          { transform: 'scale(0.35) rotate(25deg)', filter: 'brightness(0.25) sepia(1) hue-rotate(-50deg) saturate(4)', clipPath: 'circle(0%)' },
        ],
        { duration: CONSUME_TIME, delay: index * CONSUME_STAGGER, easing: 'ease-in', fill: 'both' },
      );
      animation.onfinish = () => copy.remove();
    });
}

/** A number of the opponent's that counts up when it grows. Any later move finishes it at once. */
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
    const start = performance.now() + COUNT_DELAY;
    let frame = requestAnimationFrame(function tick(now) {
      const done = Math.min(1, Math.max(0, (now - start) / COUNT_TIME));
      setShown(Math.round(from + (value - from) * done));
      if (done < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [state]);
  return <span class={shown < value ? 'count-up counting' : 'count-up'}>{shown}</span>;
}
