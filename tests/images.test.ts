import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/data/cards.generated.ts';
import { EVENT_RATIO, imageUrl, pictureNames, placePreview } from '../src/ui/images.ts';

const BASE = 'https://www.ascensiongamedb.com/static/card_images/';
const url = (id: string) => imageUrl(CARDS.find((card) => card.id === id)!);

describe('image links', () => {
  it.each([
    ['mephit', '10AE/Mephit-10AE.jpg'],
    ['kor-the-ferromancer', '10AE/Kor,-the-Ferromancer-10AE.jpg'],
    ['tablet-of-times-dawn', "10AE/Tablet-of-Time's-Dawn-10AE.jpg"],
    ['rocket-courier-x-99', '10AE/Rocket-Courier-X-99-10AE.jpg'],
    ['oziah-the-peerless', '10AE/Oziah,-the-Peerless-10AE.jpg'],
    ['two-fold-askara', '10AE/Twofold-Askara-10AE.jpg'],
    ['cultist', 'ET/Cultist-ET.jpg'],
  ])('%s', (id, path) => {
    expect(url(id)).toBe(BASE + path);
  });

  it('gives every Fourth Edition and Eternal card a valid link, and the expansions none', () => {
    const urls = CARDS.map(imageUrl).filter((link) => link !== null);
    // Eternal's Rocket Courier X-99 has no scan of its own, and the Cultist only has Eternal's.
    expect(new Set(urls).size).toBe(95);
    expect(CARDS.filter((card) => card.set === 'fourth-edition' && !imageUrl(card))).toEqual([]);
    expect(CARDS.filter((card) => card.set === 'eternal' && !imageUrl(card))).toEqual([]);
    expect(url('lunar-stag')).toBeNull();
    expect(url('arha-rising')).toBeNull();
    for (const link of urls) {
      expect(new URL(link).href).toBe(link);
      expect(link).toMatch(/\/(10AE|ET)\/[\w,'-]+-(10AE|ET)\.jpg$/);
    }
  });
});

it('looks for a picture of the printing first, then of the same card', () => {
  expect(pictureNames({ id: 'shadow-star', set: 'fourth-edition' })).toEqual(['shadow-star']);
  expect(pictureNames({ id: 'shadow-star', set: 'eternal' })).toEqual(['shadow-star-eternal', 'shadow-star']);
});

describe('preview placement', () => {
  it('shows Events sideways, and larger', () => {
    const strip = { left: 640, top: 60, right: 835, bottom: 108 };
    const place = placePreview(strip, { width: 1366, height: 768 }, true);
    expect(place.height / place.width).toBeCloseTo(EVENT_RATIO);
    expect(place.width).toBeGreaterThan(450);
    expect(place.left + place.width).toBeLessThanOrEqual(1366);
    expect(place.top + place.height).toBeLessThanOrEqual(768);
  });

  it.each([
    ['laptop', 1366, 768, 140, 190],
    ['large screen', 1920, 1080, 200, 330],
    ['phone', 390, 844, 115, 220],
  ])('stays on a %s screen and never covers the card', (_name, width, height, cardWidth, cardHeight) => {
    for (let left = 0; left + cardWidth <= width; left += 25) {
      for (let top = 0; top + cardHeight <= height; top += 25) {
        const card = { left, top, right: left + cardWidth, bottom: top + cardHeight };
        const place = placePreview(card, { width, height });
        expect(place.width).toBeGreaterThan(150);
        expect(place.left).toBeGreaterThanOrEqual(0);
        expect(place.top).toBeGreaterThanOrEqual(0);
        expect(place.left + place.width).toBeLessThanOrEqual(width);
        expect(place.top + place.height).toBeLessThanOrEqual(height);
        const apart =
          place.left >= card.right ||
          place.left + place.width <= card.left ||
          place.top >= card.bottom ||
          place.top + place.height <= card.top;
        expect(apart).toBe(true);
      }
    }
  });
});
