import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { motionOn } from './motion.tsx';

/** A mouse that moves less than this, in pixels, is clicking, not dragging. */
const DRAG_START = 6;

const STILL = { start: true, end: true, liveBefore: false, liveAfter: false };

/** Sideways scrolling for a row of cards: by wheel, dragging, whole cards, or swiping. */
export function useScroller() {
  const track = useRef<HTMLDivElement>(null);
  /** Where a smooth scroll is heading, or null when still. */
  const goal = useRef<number | null>(null);
  const drag = useRef<{ x: number; left: number; moving: boolean } | null>(null);
  /** Letting go after dragging also counts as a click, which must not use a card. */
  const dragged = useRef(false);
  /** Whether it is scrolled to each end, and whether usable cards are out of sight there. */
  const [ends, setEnds] = useState(STILL);

  const updateEnds = () => {
    const { scrollLeft, scrollWidth, clientWidth } = track.current!;
    const box = track.current!.getBoundingClientRect();
    const live = [...track.current!.querySelectorAll('.live')].map((card) => {
      const { left, right } = card.getBoundingClientRect();
      return (left + right) / 2;
    });
    const next = {
      start: scrollLeft <= 1,
      end: scrollLeft + clientWidth >= scrollWidth - 1,
      liveBefore: live.some((middle) => middle < box.left),
      liveAfter: live.some((middle) => middle > box.right),
    };
    setEnds((last) => (Object.entries(next).every(([key, value]) => last[key as keyof typeof next] === value) ? last : next));
  };
  useLayoutEffect(() => {
    const watcher = new ResizeObserver(updateEnds);
    watcher.observe(track.current!);
    const settle = () => (goal.current = null);
    track.current!.addEventListener('scrollend', settle);
    return () => watcher.disconnect();
  }, []);
  useLayoutEffect(updateEnds); // The cards may have changed.

  const cardStep = () => {
    const [first, second] = track.current!.children as unknown as HTMLElement[];
    return first && second ? second.offsetLeft - first.offsetLeft : 0;
  };
  /** Moves by whole cards. Quick presses add up, even while the last one is still scrolling. */
  const move = (count: number) => {
    const step = cardStep();
    if (step === 0) return;
    const { scrollLeft, scrollWidth, clientWidth } = track.current!;
    const target = Math.round((goal.current ?? scrollLeft) / step + count) * step;
    goal.current = Math.max(0, Math.min(target, scrollWidth - clientWidth));
    track.current!.scrollTo({ left: goal.current, behavior: motionOn() ? 'smooth' : 'instant' });
  };
  const page = (direction: 1 | -1) =>
    move(direction * Math.max(1, Math.floor(track.current!.clientWidth / (cardStep() || 1))));
  /** Follows the hand or wheel exactly, and drops any scrolling under way. */
  const jumpTo = (left: number) => {
    goal.current = null;
    track.current!.scrollTo({ left, behavior: 'instant' });
  };

  const onWheel = (event: WheelEvent) => {
    if (ends.start && ends.end) return;
    // An ordinary mouse wheel scrolls sideways too. Some browsers count in lines, not pixels.
    const distance = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
    event.preventDefault();
    jumpTo(track.current!.scrollLeft + distance * (event.deltaMode === 1 ? 40 : 1));
  };
  const trackProps = {
    ref: track,
    onScroll: updateEnds,
    onPointerDown: (event: PointerEvent) => {
      dragged.current = false;
      // Touch screens already scroll by swiping.
      if (event.pointerType !== 'mouse' || event.button !== 0) return;
      drag.current = { x: event.clientX, left: track.current!.scrollLeft, moving: false };
    },
    onPointerMove: (event: PointerEvent) => {
      if (event.buttons === 0) drag.current = null;
      const start = drag.current;
      if (!start) return;
      if (!start.moving) {
        if (Math.abs(event.clientX - start.x) < DRAG_START || (ends.start && ends.end)) return;
        start.moving = true;
        dragged.current = true;
        track.current!.setPointerCapture(event.pointerId);
      }
      jumpTo(start.left + start.x - event.clientX);
    },
    onLostPointerCapture: () => (drag.current = null),
    onClickCapture: (event: MouseEvent) => {
      if (!dragged.current) return;
      dragged.current = false;
      event.stopPropagation();
      event.preventDefault();
    },
    onDragStart: (event: DragEvent) => event.preventDefault(),
  };
  return { track, trackProps, ends, move, page, jumpTo, onWheel };
}
