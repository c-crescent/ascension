import type { ComponentChildren } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import { useScroller } from './scroller.ts';

/** Cards are never squeezed below this many in view, when both strips are full. */
const ALWAYS_IN_VIEW = 3;

/** The player's Constructs or played cards. They keep their size, and scroll when there are many. */
export function Strip({ name, label, count, children }: {
  name: string;
  label: string;
  count: number;
  children: ComponentChildren;
}) {
  const { track, trackProps, ends, page, jumpTo, onWheel } = useScroller();
  // The newest card is on the right. This runs before cards fly in, so they know where to land.
  useLayoutEffect(() => jumpTo(track.current!.scrollWidth), [count]);
  const arrow = (direction: 1 | -1, hidden: boolean, hasLive: boolean) =>
    !hidden && (
      <button
        type="button"
        class={`nudge ${direction < 0 ? 'before' : 'after'}${hasLive ? ' has-live' : ''}`}
        aria-label={`${label}: ${direction < 0 ? 'earlier' : 'later'} cards`}
        tabIndex={-1}
        onClick={() => page(direction)}
      >
        {direction < 0 ? '‹' : '›'}
      </button>
    );
  return (
    <section class={`strip ${name}`} style={{ '--least': Math.min(count, ALWAYS_IN_VIEW) }} aria-label={label} onWheel={onWheel}>
      <div class="reel" {...trackProps}>
        {children}
      </div>
      {arrow(-1, ends.start, ends.liveBefore)}
      {arrow(1, ends.end, ends.liveAfter)}
    </section>
  );
}
