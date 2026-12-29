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

/** Null if the site has no scan. It has almost none from Return of the Fallen. */
export function imageUrl(card: Pick<CardDef, 'id' | 'name' | 'set'>): string | null {
  if (card.set !== 'fourth-edition') return null;
  const path = EXCEPTIONS[card.id] ?? `10AE/${card.name.replaceAll(' ', '-')}-10AE.jpg`;
  return IMAGE_BASE + path.split('/').map((part) => encodeURIComponent(part).replaceAll('%2C', ',')).join('/');
}

/** Building with VITE_SCANS=off leaves the scans out for good, for a public site. */
export const HAS_SCANS = import.meta.env?.VITE_SCANS !== 'off';

const SETTING_KEY = 'ascension-simulator-images';

export function loadImageSetting(): boolean {
  if (!HAS_SCANS) return false;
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

const RATIO = 830 / 590;
const MAX_WIDTH = 350;
const GAP = 10;

/** Finds the biggest place for the preview that does not cover the card. */
export function placePreview(card: Box, screen: { width: number; height: number }): Placement {
  const fit = (roomX: number, roomY: number) =>
    Math.max(0, Math.min(MAX_WIDTH, roomX - 2 * GAP, (roomY - 2 * GAP) / RATIO));
  const clamp = (value: number, size: number, limit: number) =>
    Math.max(GAP, Math.min(value, limit - GAP - size));
  const heightFor = (width: number) => width * RATIO;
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
