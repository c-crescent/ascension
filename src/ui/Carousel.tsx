import { useLayoutEffect, useRef } from 'preact/hooks';
import type { CardDef } from '../data/types.ts';
import type { CardId, GameState } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import { Card } from './Card.tsx';
import { PreviewContext } from './preview.tsx';
import { useScroller } from './scroller.ts';

/** The cards here are already large, and a preview would open behind the dialog. */
const NO_PREVIEW = { show: () => {}, hide: () => {} };

/** Each different card once, by name, with how many there are. This gives away nothing about their order. */
function groupByName(state: GameState, cards: readonly CardId[]) {
  const groups = new Map<string, { card: CardDef; count: number }>();
  for (const id of cards) {
    const card = definition(state, id);
    const group = groups.get(card.id);
    if (group) group.count++;
    else groups.set(card.id, { card, count: 1 });
  }
  return [...groups.values()].sort((a, b) => a.card.name.localeCompare(b.card.name));
}

/** A dialog with a row of whole cards to scroll through, newest first or by name. */
export function Carousel({ title, state, cards, byName = false, onClose }: {
  title: string;
  state: GameState;
  cards: readonly CardId[];
  /** Hides the order of the cards, and shows copies as one card with a number. */
  byName?: boolean;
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
        {title} ({cards.length}){byName && <small> by name, not in draw order</small>}
      </h2>
      <div class="frame">
        <button type="button" aria-label="Previous cards" disabled={ends.start} onClick={() => page(-1)}>
          ‹
        </button>
        <div
          class="track"
          {...trackProps}
          role="group"
          aria-label={`${title}, ${byName ? 'by name' : 'newest first'}`}
          tabIndex={0}
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            event.preventDefault();
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }}
        >
          <PreviewContext.Provider value={NO_PREVIEW}>
            {cards.length === 0 && <p class="hint">No cards here yet</p>}
            {byName
              ? groupByName(state, cards).map(({ card, count }) => (
                  <Card key={card.id} card={card} badge={count > 1 ? `×${count}` : null} onClick={null} tabIndex={-1} />
                ))
              : cards.toReversed().map((card) => (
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
