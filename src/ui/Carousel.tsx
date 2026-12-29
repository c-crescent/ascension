import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CardId, GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import { Card } from './Card.tsx';
import { motionOn } from './motion.tsx';
import { PreviewContext } from './preview.tsx';

/** The cards here are already large, and a preview would open behind the dialog. */
const NO_PREVIEW = { show: () => {}, hide: () => {} };

/** A dialog with a row of whole cards to scroll through, newest first. */
export function Carousel({ title, state, cards, onClose }: {
  title: string;
  state: GameState;
  cards: readonly CardId[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLDivElement>(null);
  /** Where a smooth scroll is heading, or null when still. */
  const goal = useRef<number | null>(null);
  const drag = useRef<{ x: number; left: number } | null>(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  const updateEnds = () => {
    const { scrollLeft, scrollWidth, clientWidth } = track.current!;
    setEnds({ start: scrollLeft <= 1, end: scrollLeft + clientWidth >= scrollWidth - 1 });
  };
  useLayoutEffect(() => {
    dialog.current!.showModal();
    track.current!.focus();
    updateEnds();
    const watcher = new ResizeObserver(updateEnds);
    watcher.observe(track.current!);
    const settle = () => (goal.current = null);
    track.current!.addEventListener('scrollend', settle);
    return () => watcher.disconnect();
  }, []);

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

  return (
    <dialog
      ref={dialog}
      class="carousel"
      aria-label={title}
      onClose={onClose}
      onWheel={(event) => {
        // An ordinary mouse wheel scrolls sideways too. Some browsers count in lines, not pixels.
        const distance = Math.abs(event.deltaY) > Math.abs(event.deltaX) ? event.deltaY : event.deltaX;
        event.preventDefault();
        jumpTo(track.current!.scrollLeft + distance * (event.deltaMode === 1 ? 40 : 1));
      }}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      <h2>
        {title} ({cards.length})
      </h2>
      <div class="frame">
        <button type="button" aria-label="Previous cards" disabled={ends.start} onClick={() => page(-1)}>
          ‹
        </button>
        <div
          class="track"
          ref={track}
          role="group"
          aria-label={`${title}, newest first`}
          tabIndex={0}
          onScroll={updateEnds}
          onPointerDown={(event) => {
            // Touch screens already scroll by swiping.
            if (event.pointerType !== 'mouse' || event.button !== 0) return;
            drag.current = { x: event.clientX, left: track.current!.scrollLeft };
            track.current!.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            if (drag.current) jumpTo(drag.current.left + drag.current.x - event.clientX);
          }}
          onLostPointerCapture={() => (drag.current = null)}
          onDragStart={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }}
        >
          <PreviewContext.Provider value={NO_PREVIEW}>
            {cards.length === 0 && <p class="hint">No cards here yet</p>}
            {cards.toReversed().map((card) => (
              <Card key={card} card={definition(state, card)} onClick={null} tabIndex={-1} />
            ))}
          </PreviewContext.Provider>
        </div>
        <button type="button" aria-label="Next cards" disabled={ends.end} onClick={() => page(1)}>
          ›
        </button>
      </div>
      <form method="dialog">
        <button type="submit">Close</button>
      </form>
    </dialog>
  );
}
