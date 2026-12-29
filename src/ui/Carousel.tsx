import { useLayoutEffect, useRef } from 'preact/hooks';
import type { CardId, GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import { Card } from './Card.tsx';
import { PreviewContext } from './preview.tsx';
import { useScroller } from './scroller.ts';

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
  const { track, trackProps, ends, move, page, onWheel } = useScroller();
  useLayoutEffect(() => {
    dialog.current!.showModal();
    track.current!.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      class="carousel"
      aria-label={title}
      onClose={onClose}
      onWheel={onWheel}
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
          {...trackProps}
          role="group"
          aria-label={`${title}, newest first`}
          tabIndex={0}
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
