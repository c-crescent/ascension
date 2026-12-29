import { createContext } from 'preact';
import { useContext, useState } from 'preact/hooks';
import type { CardDef } from '../data/types.ts';
import { imageUrl } from './images.ts';

/** False when the player has turned card images off. */
export const ImagesOn = createContext(true);

/** Results from earlier on this page, so a card that moves does not flicker or try again. */
const results = new Map<string, 'ready' | 'failed'>();

/** Covers its parent with the card's scan once loaded. Until then the parent's text shows. */
export function Scan({ card }: { card: CardDef }) {
  const imagesOn = useContext(ImagesOn);
  const url = imageUrl(card);
  const [result, setResult] = useState(results.get(url));
  if (!imagesOn || result === 'failed') return null;
  const finish = (outcome: 'ready' | 'failed') => {
    results.set(url, outcome);
    setResult(outcome);
  };
  return (
    <img
      class={result === 'ready' ? 'scan ready' : 'scan'}
      src={url}
      alt=""
      loading="lazy"
      draggable={false}
      onLoad={() => finish('ready')}
      onError={() => finish('failed')}
    />
  );
}
