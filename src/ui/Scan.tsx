import { createContext } from 'preact';
import { useContext, useState } from 'preact/hooks';
import type { CardDef } from '../data/types.ts';
import { HAS_SCANS, imageUrl } from './images.ts';
import { usePicture } from './Pictures.tsx';

/** False when the player has turned card images off. */
export const ImagesOn = createContext(true);

/** Results from earlier on this page, so a card that moves does not flicker or try again. */
const results = new Map<string, 'ready' | 'failed'>();

/**
 * Covers its parent with the card's picture once loaded: the private one, or else the public scan.
 * Until then the parent's text shows.
 */
export function Scan({ card }: { card: CardDef }) {
  const imagesOn = useContext(ImagesOn);
  const picture = usePicture(card.id);
  const [, redraw] = useState(0);
  const url = [picture, HAS_SCANS ? imageUrl(card) : null].find((source) => source && results.get(source) !== 'failed');
  if (!imagesOn || !url) return null;
  const finish = (outcome: 'ready' | 'failed') => {
    results.set(url, outcome);
    redraw((count) => count + 1);
  };
  return (
    <img
      key={url}
      class={results.get(url) === 'ready' ? 'scan ready' : 'scan'}
      src={url}
      alt=""
      loading="lazy"
      draggable={false}
      onLoad={() => finish('ready')}
      onError={() => finish('failed')}
    />
  );
}
