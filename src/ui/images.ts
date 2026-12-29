import type { CardDef } from '../data/types.ts';

/** All remote card scans come from here. Nothing else in the code builds an image address. */
export const IMAGE_BASE = 'https://www.ascensiongamedb.com/static/card_images/';

/** Cards whose file does not follow the usual "10AE/<Name>-10AE.jpg" pattern. */
const EXCEPTIONS: Readonly<Record<string, string>> = {
  'oziah-the-peerless': '10AE/Oziah,-the-Peerless-10AE.jpg',
  'two-fold-askara': '10AE/Twofold-Askara-10AE.jpg',
  // The site has no Fourth Edition Cultist, so this is the one from Eternal.
  cultist: 'ET/Cultist-ET.jpg',
};
/** The only Eternal card without a scan of its own. The Fourth Edition one says the same. */
const NO_ETERNAL_SCAN = 'rocket-courier-x-99';

/** Null if the site has no scan. It has almost none from Return of the Fallen, and none from Storm of Souls. */
export function imageUrl(card: Pick<CardDef, 'id' | 'name' | 'set'>): string | null {
  if (card.set !== 'fourth-edition' && card.set !== 'eternal') return null;
  const code = card.set === 'eternal' && card.id !== NO_ETERNAL_SCAN ? 'ET' : '10AE';
  const path = (code === '10AE' && EXCEPTIONS[card.id]) || `${code}/${card.name.replaceAll(' ', '-')}-${code}.jpg`;
  return IMAGE_BASE + path.split('/').map((part) => encodeURIComponent(part).replaceAll('%2C', ',')).join('/');
}

/** Names of a card's private picture, best first. Another set's picture of the same card will do. */
export const pictureNames = ({ id, set }: Pick<CardDef, 'id' | 'set'>): readonly string[] => (set === 'eternal' ? [`${id}-eternal`, id] : [id]);

/** Building with VITE_SCANS=off leaves the scans out for good, for a public site. */
export const HAS_SCANS = import.meta.env?.VITE_SCANS !== 'off';

const SETTING_KEY = 'ascension-simulator-images';

export function loadImageSetting(): boolean {
  try {
    return localStorage.getItem(SETTING_KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveImageSetting(on: boolean): void {
  try {
    localStorage.setItem(SETTING_KEY, on ? 'on' : 'off');
  } catch {
    // The switch still works until the page is closed.
  }
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface Placement {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Height over width. Events are printed sideways. */
const RATIO = 830 / 590;
export const EVENT_RATIO = 700 / 978;
const MAX_WIDTH = 350;
const MAX_EVENT_WIDTH = 560;
const GAP = 10;

/** Finds the biggest place for the preview that does not cover the card. */
export function placePreview(card: Box, screen: { width: number; height: number }, isEvent = false): Placement {
  const [ratio, maxWidth] = isEvent ? [EVENT_RATIO, MAX_EVENT_WIDTH] : [RATIO, MAX_WIDTH];
  const fit = (roomX: number, roomY: number) =>
    Math.max(0, Math.min(maxWidth, roomX - 2 * GAP, (roomY - 2 * GAP) / ratio));
  const clamp = (value: number, size: number, limit: number) =>
    Math.max(GAP, Math.min(value, limit - GAP - size));
  const heightFor = (width: number) => width * ratio;
  const { width: w, height: h } = screen;

  const beside = (room: number, left: (width: number) => number): Placement => {
    const width = fit(room, h);
    const height = heightFor(width);
    return { width, height, left: left(width), top: clamp((card.top + card.bottom - height) / 2, height, h) };
  };
  const stacked = (room: number, top: (height: number) => number): Placement => {
    const width = fit(w, room);
    const height = heightFor(width);
    return { width, height, top: top(height), left: clamp((card.left + card.right - width) / 2, width, w) };
  };
  const places = [
    beside(w - card.right, () => card.right + GAP),
    beside(card.left, (width) => card.left - GAP - width),
    stacked(h - card.bottom, () => card.bottom + GAP),
    stacked(card.top, (height) => card.top - GAP - height),
  ];
  return places.reduce((best, place) => (place.width > best.width ? place : best));
}
