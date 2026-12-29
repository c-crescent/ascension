import { createContext } from 'preact';
import { useContext, useMemo, useRef, useState } from 'preact/hooks';
import type { CardDef } from '../data/types.ts';
import type { Placement } from './images.ts';
import { placePreview } from './images.ts';
import { Scan } from './Scan.tsx';
import { typeLine } from './text.ts';

const HOVER_DELAY = 120;
const PRESS_DELAY = 450;
/** Below this width a scan is hard to read, so the preview uses text. */
const READABLE_WIDTH = 240;

interface Shown {
  card: CardDef;
  note: string | null;
  place: Placement;
}

interface PreviewControls {
  show: (card: CardDef, note: string | null, element: Element, delay: number) => void;
  hide: () => void;
}

/** Null when card images are off. */
export const PreviewContext = createContext<PreviewControls | null>(null);

export function usePreviewState(): { shown: Shown | null; controls: PreviewControls } {
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const controls = useMemo<PreviewControls>(
    () => ({
      show(card, note, element, delay) {
        clearTimeout(timer.current);
        const open = () => {
          if (!element.isConnected) return;
          const place = placePreview(element.getBoundingClientRect(), { width: innerWidth, height: innerHeight });
          setShown({ card, note, place });
        };
        if (delay === 0) open();
        else timer.current = window.setTimeout(open, delay);
      },
      hide() {
        clearTimeout(timer.current);
        setShown(null);
      },
    }),
    [],
  );
  return { shown, controls };
}

/** Event handlers that open the preview by mouse, keyboard focus, or press and hold. */
export function usePreview(card: CardDef, note: string | null) {
  const controls = useContext(PreviewContext);
  const press = useRef<{ x: number; y: number; at: number } | null>(null);
  const held = useRef(false);
  if (controls === null) return {};
  const { show, hide } = controls;
  const endPress = () => {
    if (press.current === null) return;
    held.current = performance.now() - press.current.at >= PRESS_DELAY;
    press.current = null;
    hide();
  };
  return {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') show(card, note, event.currentTarget as Element, HOVER_DELAY);
    },
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') hide();
    },
    onFocusIn: (event: FocusEvent) => {
      if ((event.target as Element).matches(':focus-visible')) show(card, note, event.currentTarget as Element, 0);
    },
    onFocusOut: hide,
    onPointerDown: (event: PointerEvent) => {
      held.current = false;
      if (event.pointerType === 'mouse') return;
      press.current = { x: event.clientX, y: event.clientY, at: performance.now() };
      show(card, note, event.currentTarget as Element, PRESS_DELAY);
    },
    onPointerMove: (event: PointerEvent) => {
      if (press.current === null) return;
      if (Math.hypot(event.clientX - press.current.x, event.clientY - press.current.y) > 10) {
        press.current = null;
        hide();
      }
    },
    onPointerUp: endPress,
    onPointerCancel: endPress,
    // A long press opens the phone's own menu, which would cover the preview.
    onContextMenu: (event: MouseEvent) => {
      if (press.current !== null) event.preventDefault();
    },
    // Letting go after looking at a card must not also play it.
    onClickCapture: (event: MouseEvent) => {
      if (!held.current) return;
      held.current = false;
      event.stopPropagation();
      event.preventDefault();
    },
  };
}

export function Preview({ shown }: { shown: Shown | null }) {
  if (shown === null) return null;
  const { card, note, place } = shown;
  const { left, top, width, height } = place;
  const style = `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
  return (
    <div class="preview" data-preview={card.id} aria-hidden="true" style={style}>
      <div class={`preview-face ${card.faction ?? card.type}`}>
        <b>{card.name}</b>
        <span class="kind">{typeLine(card)}</span>
        <span>{card.text}</span>
        {card.honor > 0 && <span class="worth">Worth {card.honor}</span>}
        {place.width >= READABLE_WIDTH && <Scan key={card.id} card={card} />}
      </div>
      <p>{note}</p>
    </div>
  );
}
