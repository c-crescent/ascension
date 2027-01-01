/**
 * Plays whole games in a real browser, using only the page. Card images are replaced by a
 * stand-in, so this never contacts the real image site.
 * Needs Chromium: npx playwright-core install chromium
 * Screenshots go to the folder given as the first argument, if any. A second argument picks tests by name.
 */
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Browser, Page } from 'playwright-core';
import { chromium } from 'playwright-core';
import { build, createServer, preview } from 'vite';
import { CARDS } from '../src/data/cards.generated.ts';
import { ALL_SETS, BASE_SETS, PACKAGES, packagesOf, setNames, setsOf, SUGGESTED_SETS } from '../src/data/sets.ts';
import type { SetId } from '../src/data/types.ts';
import type { Action } from '../src/engine/game.ts';
import { legalActions } from '../src/engine/game.ts';
import { score } from '../src/engine/score.ts';
import { definition } from '../src/engine/state.ts';
import type { OpponentMode } from '../src/engine/state.ts';
import type { Session } from '../src/session.ts';
import { current, deserialize, perform, serialize, startSession } from '../src/session.ts';
import { imageUrl, pictureNames } from '../src/ui/images.ts';
import { playRandomGame } from './random-player.ts';

const shots = process.argv[2];
/** Runs only the tests whose call has this text in it, such as "nemesisTurn". */
const only = process.argv[3] ?? '';
const MAX_STEPS = 1500;
type Images = 'working' | 'blocked' | 'off';
const IMAGE_URLS = new Set(CARDS.map(imageUrl).filter((link) => link !== null));
const STAND_IN =
  '<svg xmlns="http://www.w3.org/2000/svg" width="590" height="830"><rect width="590" height="830" fill="#476"/><circle cx="295" cy="280" r="180" fill="#fc6"/></svg>';

/** Whole games and positions: Fourth Edition alone, unless a test asks for every set. */
type Sets = readonly SetId[];
const WITH_FALLEN: Sets = ['fourth-edition', 'return-of-the-fallen'];

const saved = async (page: Page): Promise<Session> => {
  const text = await page.evaluate(() => localStorage.getItem('ascension-simulator'));
  const session = deserialize(text ?? '');
  assert(session, 'the page saved a game that loads');
  return session;
};
const isOver = (page: Page) => page.locator('.end').isVisible();
const shoot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

/** The Settings menu, opened for one change. */
const inSettings = async (page: Page, change: (menu: ReturnType<Page['getByRole']>) => Promise<unknown>) => {
  await page.getByRole('button', { name: 'Settings' }).click();
  await change(page.getByRole('dialog', { name: 'Settings' }));
  if (await page.locator('dialog.settings').isVisible()) await page.keyboard.press('Escape');
};
const setAnimations = (page: Page, speed: string) => inSettings(page, (menu) => menu.getByLabel('Animations', { exact: true }).selectOption(speed));

/** The page must show what the engine says, and must not scroll sideways. */
async function check(page: Page): Promise<void> {
  const state = current(await saved(page));
  const shown = async (selector: string) => Number(await page.locator(selector).first().innerText());
  assert.equal(await shown('[data-total=player]'), score(state, 'player'));
  assert.equal(await shown('[data-total=opponent]'), score(state, 'opponent'));
  assert.equal(await shown('[data-resource="Honor Pool"]'), state.honorPool);
  assert.equal(await shown('[data-resource=Runes]'), state.runes);
  assert.equal(await shown('[data-resource=Power]'), state.power);
  assert.equal(await page.locator('.hand .card:not(.gem)').count(), state.result ? 0 : state.hand.length);
  // Every whole card keeps the shape of a scan (590 x 830).
  const shapes = await page.locator('.row .card:not(.empty), .hand .card').evaluateAll((cards) =>
    cards.map((card) => card.clientHeight / card.clientWidth),
  );
  for (const shape of shapes) assert(Math.abs(shape - 830 / 590) < 0.02, `a card is misshapen: ${shape}`);
  // Animations need to find every physical card and pile on the table, each exactly once.
  const onTable = [
    ...Object.values(state.piles).flatMap((pile) => pile.slice(-1)),
    ...state.row.filter((card) => card !== null),
    ...state.constructs,
    ...state.trophies,
    ...state.played,
    ...state.traders.filter((card) => !state.played.includes(card)),
    ...(state.result ? [] : state.hand),
    ...state.gems,
  ];
  const marks = (attribute: string) =>
    page.locator(`[data-${attribute}]`).evaluateAll((all, name) => all.map((element) => element.getAttribute(`data-${name}`)!), attribute);
  assert.deepEqual((await marks('instance')).map(Number), onTable);
  const places = [...(state.sets.includes('storm-of-souls') ? ['event'] : []), ...(state.sets.includes('immortal-heroes') ? ['gemPile'] : []), 'centerDeck', 'opponentCards', ...(state.mode === 'samael' ? [] : ['opponentDiscard']), 'void', 'deck', 'discard'];
  assert.deepEqual(await marks('place'), places);
  // The discard pile shows its newest card, and decks never show one.
  const top = page.locator('[data-place=discard] [data-top]').last();
  if (state.discard.length > 0) assert.equal(await top.getAttribute('data-top'), String(state.discard.at(-1)));
  else assert.equal(await top.count(), 0);
  assert.equal(await page.locator('[data-place=deck] [data-top], [data-place=centerDeck] [data-top]').count(), 0);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(overflow <= 0, `the page is ${overflow}px too wide`);
  if (state.sets.includes('storm-of-souls') && page.viewportSize()!.height > 500) {
    const off = await page.evaluate(() =>
      ['.event-strip', '.resource.runes'].map((name) => {
        const { left, right } = document.querySelector(name)!.getBoundingClientRect();
        return Math.abs(left + right - document.documentElement.clientWidth) / 2;
      }));
    assert(Math.max(...off) <= 4, `the Event and the Runes are ${off}px off the middle`);
  }
  await fits(page);
}

/** The whole table is visible without scrolling. */
async function fits(page: Page): Promise<void> {
  const hidden = await page.evaluate(() =>
    innerHeight >= 650 || innerHeight < 500 ? document.documentElement.scrollHeight - innerHeight : 0,
  );
  if (hidden > 0) await shoot(page, 'does-not-fit');
  assert(hidden <= 0, `${hidden}px of the table is hidden`);
}

/** Every animation except the whirls, which never stop. Runs in the page. */
declare const moving: () => Animation[];

async function open(browser: Browser, url: string, seed: number, width: number, height: number, images: Images = 'working', mode: OpponentMode = 'samael', motion = false, sets: Sets = BASE_SETS) {
  const phone = height < 500;
  const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone, reducedMotion: motion ? 'no-preference' : 'reduce' });
  const problems: string[] = [];
  // Everything outside the test server is answered here, so nothing reaches the internet.
  await page.route(
    (address) => !address.href.startsWith(url),
    (route) => {
      const address = route.request().url();
      if (images === 'off' || !IMAGE_URLS.has(address)) problems.push(`Outside request: ${address}`);
      return images === 'working'
        ? route.fulfill({ contentType: 'image/svg+xml', body: STAND_IN })
        : route.abort();
    },
  );
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (images === 'blocked' && message.text().includes('net::ERR_FAILED')) return;
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.setDefaultTimeout(5000);
  if (images === 'off') {
    await page.addInitScript(() => localStorage.setItem('ascension-simulator-images', 'off'));
  }
  await page.addInitScript("window.moving = () => document.getAnimations().filter((animation) => !animation.effect.target?.closest('.vortex'))");
  await page.goto(url);
  await page.getByLabel('Seed').fill(String(seed));
  if (mode !== 'samael') await page.getByLabel('Nemesis').check();
  if (mode === 'nemesis-hard') await page.getByLabel('Hard mode').check();
  // A mix of sets that is not a choice any more is loaded as a saved game.
  const isChoice = setsOf(packagesOf(sets)).length === sets.length;
  for (const one of PACKAGES) {
    const box = page.getByRole('checkbox', { name: setNames(one.sets) });
    assert.equal(await box.isChecked(), one.suggested ?? false, `${setNames(one.sets)} for a first game`);
    if (isChoice) await box.setChecked(packagesOf(sets).includes(one));
  }
  if (mode !== 'samael' && height > 500) await shoot(page, 'new-game');
  await page.getByRole('button', { name: 'Start game' }).click();
  if (!isChoice) {
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(startSession(seed, mode, 50, sets)));
    await page.reload();
  }
  assert.equal((await saved(page)).mode, mode);
  assert.deepEqual((await saved(page)).sets, sets);
  return { page, problems };
}

/** Clicks through a game: choices, then the hand, Constructs, then the priciest card. */
async function playByMouse(browser: Browser, url: string, name: string, seed: number, width: number, height: number, images: Images, mode?: OpponentMode, sets?: Sets) {
  const { page, problems } = await open(browser, url, seed, width, height, images, mode, false, sets);
  await shoot(page, `${name}-start`);
  let choices = 0;
  for (let step = 0; !(await isOver(page)); step++) {
    assert(step < MAX_STEPS, 'the game ends');
    await fits(page);
    if (await page.locator('.banner').isVisible()) {
      if (choices++ === 0) await shoot(page, `${name}-choice`);
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const top = (await page.locator('.banner').boundingBox())!.y;
      assert(top >= 0 && top < (await page.evaluate(() => innerHeight)), 'the prompt stays on screen when scrolling');
      const options = page.locator('.card.live, [data-pick]');
      const skip = page.locator('[data-skip]');
      if ((await skip.isVisible()) && choices % 3 === 0) await skip.click();
      else await options.nth(choices % (await options.count())).click();
    } else if (await page.locator('[data-play-all]').isEnabled()) {
      if (step % 2) await page.locator('.hand .card.live').first().click();
      else await page.locator('[data-play-all]').click();
    } else if (await page.locator('.strip .card.live, .hand .gem.live').count()) {
      await page.locator('.strip .card.live, .hand .gem.live').first().click();
    } else if (await page.locator('.supply .card.live, .row .card.live').count()) {
      const cards = page.locator('.supply .card.live, .row .card.live');
      const costs = await cards.locator('.cost').allTextContents();
      const amounts = costs.map((cost) => parseInt(cost, 10));
      await cards.nth(amounts.indexOf(Math.max(...amounts))).click();
    } else {
      await page.locator('.end-turn').click();
      await check(page);
      const { turn } = current(await saved(page));
      if (turn === 8) {
        await shoot(page, `${name}-turn-8`);
        // A phone has no room for this button in the top bar.
        if (height < 500) await inSettings(page, (menu) => menu.getByRole('button', { name: 'Log', exact: true }).click());
        else await page.getByRole('button', { name: 'Log', exact: true }).click();
        assert((await page.locator('.log .count').count()) > 0, 'the log counts repeats');
        await shoot(page, `${name}-log`);
        await page.getByRole('button', { name: 'Close log' }).click();
      }
      if (turn === 5) {
        const before = await page.locator('main').innerText();
        await page.reload();
        assert.equal(await page.locator('main').innerText(), before, 'a reload restores the game');
      }
    }
  }
  await check(page);
  assert((await page.locator('.end').innerText()).includes(setNames(sets ?? BASE_SETS)), 'the end names the sets');
  await shoot(page, `${name}-end`);
  assert(choices > 0, 'the game had choices');

  // Undo everything, one move at a time.
  const moves = (await saved(page)).actions.length;
  for (let left = moves; left > 0; left--) await page.locator('[data-undo]').click();
  assert(await page.locator('[data-undo]').isDisabled());
  assert.equal((await saved(page)).actions.length, 0);
  assert.deepEqual(problems, []);
  await page.close();
  return `${name}, images ${images}: ${moves} moves, ${choices} choices, then undone to the start`;
}

/** Waits until nothing moves. Nothing may be left behind. */
async function still(page: Page): Promise<void> {
  await page.waitForFunction(() => moving().length === 0 && !document.querySelector('.motion > *, [data-moving], .counting, .show'), undefined, { timeout: 12_000 });
}

/** Plays with Tab and Enter only. After every move, focus must land somewhere useful. */
async function playByKeyboard(browser: Browser, url: string, seed: number, mode: OpponentMode = 'samael', motion = false, sets: Sets = BASE_SETS) {
  const { page, problems } = await open(browser, url, seed, 1366, 768, 'working', mode, motion, sets);
  const focused = () =>
    page.evaluate(() => {
      const element = document.activeElement!;
      return {
        lost: element === document.body,
        useful: element.matches('.live, .end-turn:enabled, [data-skip], [data-pick]'),
      };
    });
  await page.keyboard.press('Tab');
  let first = true;
  for (let step = 0; !(await isOver(page)); step++) {
    assert(step < MAX_STEPS, 'the game ends');
    for (let tabs = 0; !(await focused()).useful; tabs++) {
      assert(tabs < 60, 'Tab reaches a usable control');
      await page.keyboard.press('Tab');
    }
    await page.keyboard.press('Enter');
    if (!first && !(await isOver(page))) assert(!(await focused()).lost, 'focus is not lost');
    first = false;
    // With animations on, most moves are cut short by the next key. Let some of them finish.
    if (motion && step % 12 === 0) {
      await still(page);
      await check(page);
    }
  }
  if (motion) await still(page);
  await check(page);
  assert.deepEqual(problems, []);
  await page.close();
  return `keyboard: played a full game against ${mode}, animations ${motion ? 'on' : 'off'}`;
}

/** The opponent's cards, the Void, the Deck and the Discard Pile open as carousels that scroll by button, key and wheel. */
async function carousels(browser: Browser, url: string) {
  for (const mode of ['samael', 'nemesis'] as const) {
    const session = findPosition(mode, (session) => {
      const { opponentCards, void: banished, pending, discard, deck, cards } = current(session);
      return opponentCards.length >= 8 && banished.length >= 7 && pending !== null &&
        discard.length >= 6 && new Set(deck.map((card) => cards[card])).size >= 6 && new Set(deck.map((card) => cards[card])).size < deck.length;
    });
    const { page, problems } = await open(browser, url, 1, 1366, 768, 'working', mode);
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
    await fits(page);
    const tops = await page.locator('.pile .label').evaluateAll((all) => all.map((pile) => pile.clientHeight));
    assert(Math.max(...tops) < 20, `pile labels stay on one line: ${tops}`);
    const state = current(session);
    const piles = [['opponentCards', state.opponentCards], ['void', state.void], ['discard', state.discard], ['deck', state.deck]] as const;
    for (const [name, cards] of piles) {
      const button = page.locator(`[data-place=${name}]`);
      await button.click();
      const dialog = page.getByRole('dialog');
      const shown = await dialog.locator('.card').evaluateAll((all) => all.map((card) => card.getAttribute('data-card')));
      if (name === 'deck') {
        // By name, with copies as one card with a number: nothing may show the draw order.
        const names = [...new Set(cards.map((card) => definition(state, card).name))].sort((a, b) => a.localeCompare(b));
        assert.deepEqual(shown.map((id) => CARDS.find((card) => card.id === id)!.name), names, 'each card once, by name');
        const copies = await dialog.locator('.card').evaluateAll((all) => all.map((card) => Number(card.querySelector('.badge')?.textContent.slice(1) ?? 1)));
        assert.deepEqual(copies, shown.map((id) => cards.filter((card) => state.cards[card] === id).length), 'how many of each');
      } else assert.deepEqual(shown, cards.toReversed().map((card) => state.cards[card]), 'every card, newest first');
      const left = () => dialog.locator('.track').evaluate((track) => track.scrollLeft);
      const [back, next] = [dialog.getByLabel('Previous cards'), dialog.getByLabel('Next cards')];
      await page.waitForFunction(() => document.querySelectorAll('.carousel .scan.ready').length > 0);
      await shoot(page, `carousel-${mode}-${name}`);
      assert(await back.isDisabled());
      await page.keyboard.press('ArrowRight');
      const step = await left();
      assert(step > 200 && step < 300, `an arrow key moves one card, not ${step}px`);
      await page.keyboard.press('ArrowLeft');
      assert.equal(await left(), 0);
      while (await next.isEnabled()) {
        const before = await left();
        await next.click();
        assert((await left()) > before);
        await page.waitForTimeout(50);
      }
      assert(await back.isEnabled());
      await dialog.locator('.track').hover();
      const end = await left();
      await page.mouse.wheel(0, -400);
      await page.waitForFunction((end) => document.querySelector('.carousel .track')!.scrollLeft < end, end);
      await page.keyboard.press('r'); // Shortcuts pause.
      await page.keyboard.press('Escape');
      assert.equal(await dialog.count(), 0);
      assert(await button.evaluate((element) => element === document.activeElement), 'focus returns');
    }
    assert.equal((await saved(page)).actions.length, session.actions.length);
    assert.deepEqual(problems, []);
    await page.close();
  }
  return "carousels: opponent's cards, Void, Deck and Discard Pile, against both opponents";
}

/** Scrolls a carousel the way people do: wheel notches, dragging, quick presses and swipes. */
async function carouselScrolling(browser: Browser, url: string) {
  const session = findPosition('samael', (session) => current(session).opponentCards.length >= 12);
  for (const [width, height] of [[1366, 768], [844, 390]] as const) {
    const { page, problems } = await open(browser, url, 1, width, height, 'blocked', 'samael', true);
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
    await page.locator('[data-place=opponentCards]').click();
    const track = page.locator('.track');
    const left = () => track.evaluate((element) => Math.round(element.scrollLeft));
    /** Waits long enough for the row to spring back, if it were going to. */
    const settled = async () => {
      await page.waitForTimeout(600);
      return left();
    };
    if (height > 500) {
      const step = await track.evaluate(({ children: [a, b] }) => (b as HTMLElement).offsetLeft - (a as HTMLElement).offsetLeft);
      await track.hover();
      await page.mouse.wheel(0, 100);
      assert.equal(await settled(), 100, 'one wheel notch stays where it is');
      await page.mouse.wheel(40, 0);
      assert.equal(await settled(), 140, 'a sideways wheel works too');
      const { x, y } = (await track.boundingBox())!;
      await page.mouse.move(x + 700, y + 100);
      await page.mouse.down();
      await page.mouse.move(x + 400, y + 100, { steps: 6 });
      await page.mouse.up();
      assert.equal(await settled(), 440, 'dragging follows the mouse');
      await page.mouse.move(x + 100, y + 100);
      assert.equal(await left(), 440, 'letting go ends the drag');
      await page.mouse.wheel(0, -2000);
      assert.equal(await settled(), 0);
      for (let press = 0; press < 3; press++) await page.keyboard.press('ArrowRight');
      assert.equal(await settled(), 3 * step, 'quick presses add up');
    } else {
      const touch = await page.context().newCDPSession(page);
      const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
        touch.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y: 180 }] });
      await send('touchStart', 600);
      for (let x = 570; x >= 300; x -= 30) await send('touchMove', x);
      await send('touchEnd');
      assert((await settled()) > 200, 'swiping scrolls');
    }
    assert(await page.getByRole('dialog').isVisible());
    assert.deepEqual(problems, []);
    await page.close();
  }
  return 'carousel scrolling: wheel, drag, quick keys and swipe';
}

/** New cards must stay hidden until everything that started before them has finished. */
async function newCardsWait(browser: Browser, url: string) {
  let checked = 0;
  for (const mode of ['samael', 'nemesis'] as const) {
    const { page, problems } = await open(browser, url, 1, 1366, 768, 'blocked', mode, true);
    // Discards, a reshuffle, draws, cards taken, a slide and new cards, all in one go.
    const session = findPosition(mode, (session) => {
      const state = current(session);
      return !state.pending && !state.result && state.deck.length === 2 && state.hand.length + state.played.length > 3 && state.extraTurns === 0;
    });
    const buying = findPosition(mode, (session) => legalActions(current(session)).some((action) => action.type === 'acquire' && current(session).row.includes(action.card)));
    for (const start of [session, buying]) {
      const { row, hand } = current(start);
      await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(start));
      await page.reload();
      // Animations are held from the moment they are made, so none can finish unseen.
      await page.evaluate(() => {
        const animate = Element.prototype.animate;
        Element.prototype.animate = function (...options) {
          const animation = animate.apply(this, options);
          animation.pause();
          return animation;
        };
      });
      if (start === session) {
        await page.locator('.end-turn').click();
        if (await page.locator('.end-turn.confirming').isVisible()) await page.locator('.end-turn').click();
      } else {
        await page.locator('.row .card.live').first().click();
      }
      const results = await page.evaluate(({ row, hand }) => {
        const all = moving().flatMap((animation) => {
          const element = (animation.effect as KeyframeEffect).target as HTMLElement;
          if (!element.closest('.card')) return []; // Numbers lighting up.
          const { delay, endTime } = animation.effect!.getComputedTiming();
          return [{ animation, element, start: delay!, end: Number(endTime) }];
        });
        return [
          all.filter(({ element }) => element.closest('.row') && !row.includes(Number(element.dataset.instance))),
          all.filter(({ element }) => element.closest('.hand') && !hand.includes(Number(element.dataset.instance))),
        ].filter((group) => group.length > 0).map((group) => {
          const first = Math.min(...group.map(({ start }) => start));
          const before = all.filter(({ start }) => start < first);
          all.forEach(({ animation }) => (animation.currentTime = first - 1));
          return {
            first,
            lastBefore: Math.max(0, ...before.map(({ end }) => end)),
            hidden: group.every(({ element }) => getComputedStyle(element).opacity === '0'),
          };
        });
      }, { row, hand });
      assert.equal(results.length, start === session ? 2 : 1);
      for (const { first, lastBefore, hidden } of results) {
        assert(hidden && first > 0 && lastBefore > 0 && lastBefore <= first + 0.01, `${mode}: ${lastBefore} ends before ${first}, hidden: ${hidden}`);
        checked++;
      }
    }
    assert.deepEqual(problems, []);
    await page.close();
  }
  return `new cards: hidden until the table settles, ${checked} times`;
}

/** Many Constructs and played cards: they scroll, and stay usable. Also the copy and Cultist animations. */
async function strips(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 1, 1366, 768, 'blocked', 'samael', true);
  const load = async (session: Session) => {
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
  };
  const freeze = (time: number) =>
    page.evaluate((time) => moving().forEach((animation) => {
      animation.pause();
      animation.currentTime = time;
    }), time);
  const thaw = () => page.evaluate(() => moving().forEach((animation) => animation.play()));

  const copying = findPosition('samael', (session) => {
    const { pending, played } = current(session);
    return pending?.step.do === 'copyHero' && pending.options.length >= 5 && played.length >= 11;
  }, 200);
  await load(copying);
  const reel = page.locator('.played .reel');
  const left = () => reel.evaluate((element) => Math.round(element.scrollLeft));
  const before = page.locator('.played .nudge.before');
  const last = await left();
  assert(last > 0, 'the newest card is in view');
  assert.equal(await page.locator('.played .nudge.after').count(), 0);
  await shoot(page, 'copying');
  const count = async () => (await saved(page)).actions.length;
  const moves = await count();

  // By arrow, wheel and drag. Dragging does not choose the card it started on.
  await before.click();
  await page.waitForTimeout(600);
  assert(await left() < last);
  await reel.hover();
  await page.mouse.wheel(0, 5000);
  await page.waitForTimeout(100);
  assert.equal(await left(), last);
  const box = (await reel.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 30);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + 30, { steps: 4 });
  await page.mouse.up();
  assert.equal(await left(), last - 40, 'dragging follows the mouse');
  assert.equal(await count(), moves, 'dragging chooses nothing');

  // Choosing a card shows its effect going to the card that copies it.
  await reel.locator('.live').last().click();
  assert.equal(await count(), moves + 1);
  assert.equal(await page.locator('.motion .flying').count() > 0, true);
  await freeze(300);
  await shoot(page, 'copied');
  await thaw();
  await still(page);
  await check(page);

  // The Cultist is slain, and is back afterwards.
  const cultist = findPosition('samael', (session) =>
    legalActions(current(session)).some((action) => action.type === 'defeat' && current(session).cards[action.card] === 'cultist'));
  await load(cultist);
  await page.locator('.piles [data-card=cultist]').click();
  assert.equal(await page.locator('.motion .flying').count(), 1);
  await freeze(250);
  assert.equal(await page.locator('.piles [data-card=cultist]').evaluate((card) => getComputedStyle(card).opacity), '0');
  await shoot(page, 'cultist-slain');
  await thaw();
  await still(page);
  assert.equal(await page.locator('.piles [data-card=cultist]').evaluate((card) => getComputedStyle(card).opacity), '1');
  await check(page);
  assert.deepEqual(problems, []);
  await page.close();
  return 'strips: scrolled and dragged, a Hero copied, and the Cultist slain';
}

/** Clicking during an animation, the speed setting, and Undo. */
async function movement(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 1, 1366, 768, 'blocked', 'samael', true);
  // The player can buy a card on the right, and then the one that slides into its place.
  const session = findPosition('samael', (session) => {
    const state = current(session);
    const buy = (card: number | null) => ({ type: 'acquire', card: card! }) as const;
    const canBuy = (from: Session, card: number | null) =>
      legalActions(current(from)).some((action) => action.type === 'acquire' && action.card === card);
    return !state.pending && canBuy(session, state.row[4]!) && canBuy(perform(session, buy(state.row[4]!)), state.row[2]!);
  });
  const load = async () => {
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
  };
  const row = current(session).row as number[];
  const middle = async (card: number) => {
    const { x, y, width, height } = (await page.locator(`[data-instance="${card}"]`).boundingBox())!;
    return { x: x + width / 2, y: y + height / 2 };
  };
  /** Holds every animation at one moment, so the test does not depend on speed. */
  const freeze = (time: number) =>
    page.evaluate((time) => moving().forEach((animation) => {
      animation.pause();
      animation.currentTime = time;
    }), time);

  await load();
  const spot = await middle(row[4]!);
  const spotTwo = await middle(row[2]!);
  await page.mouse.click(spot.x, spot.y);
  await freeze(150); // The bought card is away, and the others have just started to slide.
  assert(await page.locator('.motion .flying').count() > 0);
  await shoot(page, 'buying');
  const top = page.locator('[data-place=discard] [data-top]').last();
  const opacity = () => top.evaluate((card) => getComputedStyle(card).opacity);
  assert.equal(await top.getAttribute('data-top'), String(row[4]));
  assert.equal(await opacity(), '0', 'the discard pile waits for the card to land');
  assert(Math.abs((await middle(row[2]!)).x - spotTwo.x) < 40, 'the card is still near its old place');
  await page.mouse.click(spotTwo.x, spotTwo.y);
  await page.evaluate(() => moving().forEach((animation) => animation.play()));
  const actions = (await saved(page)).actions.slice(session.actions.length);
  assert.deepEqual(actions.map((action) => 'card' in action && action.card), [row[4], row[2]], 'a click counts for the card seen there');
  await still(page);
  await check(page);

  // Undo is instant, even in the middle of a move.
  await load();
  await page.mouse.click(spot.x, spot.y);
  await page.locator('[data-undo]').click({ force: true });
  assert.equal(await page.locator('.motion > *, [data-moving]').count(), 0);
  assert.equal((await saved(page)).actions.length, session.actions.length);
  await check(page);

  // The setting is remembered, and Off means nothing moves.
  const speeds = page.getByLabel('Animations', { exact: true });
  assert.equal(await speeds.inputValue(), 'Normal');
  const lengths: number[] = [];
  for (const speed of ['Normal', 'Fast', 'Off']) {
    await setAnimations(page, speed);
    await load();
    assert.equal(await speeds.inputValue(), speed);
    lengths.push(await page.evaluate((card) => {
      document.querySelector<HTMLElement>(`[data-instance="${card}"]`)!.click();
      return new Promise<number>((done) => setTimeout(() => done(Math.max(0, ...moving().map((animation) => Number(animation.effect!.getComputedTiming().endTime)))), 60));
    }, row[4]!));
    await still(page);
    await check(page);
  }
  assert(Math.abs(lengths[0]! - 2 * lengths[1]!) < 2, `Fast takes half the time: ${lengths}`);
  assert.equal(lengths[2], 0);
  // The whirls stop with the setting too.
  const whirls = () => page.evaluate(() => document.getAnimations().length);
  assert.equal(await whirls(), 0);
  await setAnimations(page, 'Normal');
  assert.equal(await whirls(), 4, 'two whirls, with two layers each');
  assert.deepEqual(problems, []);
  await page.close();
  return 'movement: clicks on moving cards, instant undo, and speeds';
}

/** The Nemesis's turn stops at its trigger card. Skip, Undo and Replay work at any point. */
async function nemesisTurn(browser: Browser, url: string) {
  // It takes something from the table and costs the player Constructs.
  const session = findPosition('nemesis', (session) => {
    const before = current(session);
    if (before.pending || before.result || before.constructs.length < 2) return false;
    const after = current(perform(session, { type: 'endTurn' }));
    return !after.pending && !after.result && after.constructs.length === 0 && before.hand.length > 0;
  });
  const { page, problems } = await open(browser, url, 1, 1366, 768, 'working', 'nemesis', true);
  const load = async () => {
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
  };
  const count = async () => (await saved(page)).actions.length - session.actions.length;
  const endTurn = async () => {
    await page.keyboard.press('e');
    if (await page.locator('.end-turn.confirming').isVisible()) await page.keyboard.press('e');
    await page.locator('.show').waitFor();
    assert.equal(await count(), 1, 'the game is saved before the turn is shown');
  };
  const reveal = page.locator('.reveal');

  // Left alone, it plays to the end.
  await load();
  await endTurn();
  await reveal.waitFor();
  assert((await page.locator('.constructs .targeted').count()) >= 2, 'the Constructs about to go are marked');
  assert.equal(await page.locator('.supply .live, .row .live, .hand .live').count(), 0, 'nothing looks usable yet');
  await page.waitForTimeout(250);
  await shoot(page, 'nemesis-trigger');
  const box = await reveal.boundingBox();
  assert(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= 1366 && box.y + box.height <= 768, 'it fits');
  await still(page);
  await check(page);

  // Replay shows it again and changes nothing.
  await page.locator('[data-replay]').click();
  assert.equal(await page.locator('.constructs .card').count(), current(session).constructs.length);
  await reveal.waitFor();
  await reveal.click({ force: true });
  assert.equal(await page.locator('.show').count(), 0);
  assert.equal(await count(), 1);
  await still(page);
  await check(page);

  // A click or key anywhere skips, and does nothing else.
  await load();
  await endTurn();
  await page.mouse.click(683, 700); // On the hand.
  assert.equal(await page.locator('.show').count(), 0);
  assert.equal(await count(), 1);
  await still(page);
  await check(page);
  for (const key of ['1', 'e', 'Enter', ' ']) {
    await load();
    await endTurn();
    await page.keyboard.press(key);
    assert.equal(await page.locator('.show').count(), 0);
    assert.equal(await count(), 1, `${key} only skips`);
  }
  await still(page);
  await check(page);

  // Undo goes back to before the turn ended.
  await load();
  await endTurn();
  await reveal.waitFor();
  await page.keyboard.down('r');
  await page.waitForTimeout(1200);
  await page.keyboard.up('r');
  const back = current(await saved(page));
  assert.equal(back.turn, current(session).turn, 'holding undoes the turn that just ended');
  assert.equal(back.log.at(-1)!.turn, back.turn);
  assert.equal(back.played.length, 0);
  await load();
  await endTurn();
  await reveal.waitFor();
  await page.keyboard.press('r');
  assert.equal(await page.locator('.show').count(), 0);
  assert.equal(await count(), 0);
  await still(page);
  await check(page);

  // Reloading in the middle is safe, and with animations off there is nothing to skip or replay.
  await endTurn();
  await page.reload();
  await check(page);
  assert.equal(await count(), 1);
  await setAnimations(page, 'Off');
  assert.equal(await page.locator('[data-replay]').count(), 0);
  assert.deepEqual(problems, []);
  await page.close();

  // The panel also fits a sideways phone.
  const phone = await open(browser, url, 1, 844, 390, 'blocked', 'nemesis', true);
  await phone.page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
  await phone.page.reload();
  await phone.page.locator('.end-turn').click();
  if (await phone.page.locator('.end-turn.confirming').isVisible()) await phone.page.locator('.end-turn').click();
  await phone.page.locator('.reveal').waitFor();
  await phone.page.waitForTimeout(250);
  await shoot(phone.page, 'nemesis-trigger-phone');
  await phone.page.locator('.show').click();
  await still(phone.page);
  await check(phone.page);
  assert.deepEqual(phone.problems, []);
  await phone.page.close();
  return "Nemesis's turn: shown, skipped, replayed, undone and reloaded";
}

/** Samael's cards are consumed and his numbers count up, without holding up the game. */
async function motion(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 11, 1366, 768, 'working', 'samael', true);
  const total = page.locator('[data-total=opponent]');
  const ghosts = page.locator('.motion .consumed');
  await page.locator('[data-play-all]').click();
  await page.keyboard.press('e');
  if ((await page.locator('.end-turn').innerText()) !== 'End turn') await page.keyboard.press('e');
  assert.equal(await total.innerText(), '0', 'the number waits for the cards');
  assert.equal(await ghosts.count(), 2);
  const after = current(await saved(page));
  assert.equal(after.turn, 2, 'the game itself does not wait');
  await page.waitForTimeout(330);
  await shoot(page, 'samael-consumes');
  await page.waitForFunction((value) => document.querySelector('[data-total=opponent]')!.textContent === value, String(score(after, 'opponent')));
  assert.equal(await ghosts.count(), 0);
  await check(page);

  // The next move finishes everything at once.
  await page.keyboard.press('e');
  await page.keyboard.press('e');
  assert(await ghosts.count() > 0);
  await page.keyboard.press('1');
  assert.equal(await ghosts.count(), 0);
  await check(page);
  // Undo shows the old numbers without counting.
  for (let left = (await saved(page)).actions.length; left > 0; left--) await page.keyboard.press('r');
  await check(page);
  assert.deepEqual(problems, []);
  await page.close();
  return "motion: Samael's turn, interrupted and undone";
}

/** Plays a whole game with shortcuts only, buying with the mouse, then checks each key's limits. */
async function shortcuts(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 18, 1366, 768, 'working', 'samael', true);
  const press = (key: string) => page.keyboard.press(key);
  const count = async () => (await saved(page)).actions.length;
  const endButton = page.locator('.end-turn');

  await press('1');
  assert.equal((await saved(page)).actions.at(-1)!.type, 'playCard');
  await press('Shift+Digit1'); // How digits are typed on a French keyboard.
  assert.equal(await count(), 2);
  await press('Control+z');
  await press('Control+a');
  assert.equal(await count(), 2, 'browser shortcuts are left alone');
  await press('r');
  await press('r');
  assert.equal(await count(), 0);
  await press('r'); // Nothing left to undo.

  // Holding the key or the button for a second goes back a whole turn.
  await press('a');
  await press('e');
  if ((await count()) === 5) await press('e');
  assert.equal(await count(), 6);
  await press('1');
  await press('2');
  await press('3');
  await page.keyboard.down('r');
  assert.equal(await count(), 8, 'one move at once');
  await page.waitForTimeout(600);
  assert.equal(await count(), 8, 'not yet');
  await shoot(page, 'holding-undo');
  await page.waitForTimeout(600);
  assert.equal(await count(), 6, 'back to the start of this turn');
  await page.keyboard.up('r');
  await press('1');
  await press('2');
  const undoButton = (await page.locator('[data-undo]').boundingBox())!;
  await page.mouse.move(undoButton.x + 20, undoButton.y + 10);
  const hold = async (time: number) => {
    await page.mouse.down();
    await page.waitForTimeout(time);
    await page.mouse.up();
    return count();
  };
  assert.equal(await hold(500), 7, 'a shorter press undoes one move');
  await press('1');
  assert.equal(await hold(1200), 6, 'and letting go after a hold undoes nothing more');
  await page.mouse.down();
  await page.mouse.move(20, 300); // Sliding off calls it off.
  await page.waitForTimeout(1200);
  await page.mouse.up();
  assert.equal(await count(), 6);
  await page.mouse.move(undoButton.x + 20, undoButton.y + 10);
  assert.equal(await hold(1200), 0, 'from the start of a turn, back to the start of the one before');
  await check(page);
  await press('9'); // No ninth card.
  await press('s'); // Nothing to skip.
  assert.equal(await count(), 0);

  await press('e');
  assert.equal(await endButton.innerText(), 'End anyway?');
  await page.locator('.center-deck').click();
  assert.equal(await endButton.innerText(), 'End turn', 'clicking elsewhere calls it off');

  // Space ends the turn too, and does not press what was clicked last.
  await press('1');
  await press('1');
  await page.locator('[data-undo]').click();
  assert.equal(await count(), 1);
  await page.keyboard.down(' ');
  await page.keyboard.down(' '); // Held down, so it repeats.
  await page.keyboard.up(' ');
  assert.equal(await endButton.innerText(), 'End anyway?', 'one press only asks');
  assert.equal(await count(), 1, 'nothing was undone');
  await press(' ');
  assert.equal((await saved(page)).actions.at(-1)!.type, 'endTurn');
  assert.equal(await count(), 2);
  await press('r');
  // After Tab, it presses the button that has the focus.
  await press('Tab');
  await page.locator('[data-undo]').focus();
  await press(' ');
  assert.equal(await count(), 0);
  await page.locator('.center-deck').click();

  await press('l');
  assert(await page.locator('.log').isVisible());
  await press('Escape');
  assert.equal(await page.locator('.log').count(), 0);
  await press('?');
  await page.getByRole('dialog', { name: 'Keyboard shortcuts' }).waitFor();
  await shoot(page, 'shortcuts');
  await press('a'); // Shortcuts pause while a list is open.
  assert.equal(await count(), 0);
  await press('Escape');

  let skips = 0;
  for (let step = 0; !(await isOver(page)); step++) {
    assert(step < MAX_STEPS, 'the game ends');
    const state = current(await saved(page));
    const forSale = page.locator('.supply .card.live, .row .card.live');
    if (state.pending) {
      const before = await count();
      const inHand = state.hand.slice(0, 9).findIndex((card) => state.pending!.options.includes(card));
      if (state.pending.optional && skips++ % 2 === 0) await press('s');
      else if (inHand !== -1) await press(String(inHand + 1));
      else await page.locator('.card.live').last().click();
      assert.equal(await count(), before + 1);
    } else if (state.hand.length > 0) {
      await press(step % 2 ? 'a' : '1');
    } else if (await forSale.count()) {
      await forSale.last().click();
    } else {
      await press('e');
      if (current(await saved(page)).turn === state.turn && !(await isOver(page))) await press('e');
    }
  }
  assert(skips > 0, 'S was used');
  const total = await count();
  await press('e');
  assert.equal(await count(), total, 'E does nothing after the game');
  await press('r');
  assert.equal(await count(), total - 1);
  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Seed').pressSequentially('1r');
  assert.equal(await count(), total - 1, 'typing a seed is not a shortcut');
  assert.deepEqual(problems, []);
  await page.close();
  return 'shortcuts: played a full game';
}

/** The reminder before ending a turn early, replacing a game, and a damaged save. */
async function smallThings(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 7, 1366, 768);
  await page.locator('.end-turn').click();
  await page.getByRole('button', { name: 'End anyway?', exact: true }).waitFor();
  assert.equal((await saved(page)).actions.length, 0);
  await shoot(page, 'end-anyway');
  // Doing something else calls it off.
  await page.locator('.hand .card').first().click();
  await page.getByRole('button', { name: 'End turn' }).click();
  await page.getByRole('button', { name: 'End anyway?' }).click();
  assert.equal(current(await saved(page)).turn, 2);
  await page.locator('.summary').waitFor();

  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Seed').fill('oops');
  assert(await page.getByRole('button', { name: 'Start game' }).isDisabled());
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(current(await saved(page)).turn, 2);

  // The Honor Pool can be chosen, is kept after a reload, and is suggested for the next game.
  await page.getByRole('button', { name: 'New game' }).click();
  assert(await page.getByLabel('50', { exact: true }).isChecked());
  await page.locator('.sizes').getByText('150').click();
  await shoot(page, 'new-game-pool');
  await page.getByRole('button', { name: 'Start game' }).click();
  await page.reload();
  assert.equal(current(await saved(page)).honorPool, 150);
  await check(page);
  await page.getByRole('button', { name: 'New game' }).click();
  assert(await page.getByLabel('150').isChecked());
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.evaluate(() => localStorage.setItem('ascension-simulator', '{'));
  await page.reload();
  await page.getByText('could not be loaded').waitFor();
  await page.getByRole('button', { name: 'Start game' }).click();
  await check(page);
  assert.deepEqual(problems, []);
  await page.close();
  return 'small things: reminder, cancel, bad seed, damaged save';
}

/** Scans, their fallback, the switch, and the preview by mouse, keyboard and long press. */
async function cardImages(browser: Browser, url: string) {
  const working = await open(browser, url, 21, 1366, 768);
  const blocked = await open(browser, url, 21, 1366, 768, 'blocked');
  const { page } = working;
  const row = page.locator('.row .card');
  const preview = page.locator('.preview');
  await page.waitForFunction(() => document.querySelectorAll('.card .scan.ready').length === 14);
  await blocked.page.waitForFunction(() => document.querySelectorAll('.scan').length === 0);

  // Cards take the same space with and without their scan, so nothing jumps.
  const boxes = (target: Page) =>
    target.locator('.card').evaluateAll((cards) => cards.map((card) => JSON.stringify(card.getBoundingClientRect())));
  assert.deepEqual(await boxes(page), await boxes(blocked.page));
  // The rules text stays in the page for screen readers, under the scan.
  const first = current(await saved(page)).row[0]!;
  const id = current(await saved(page)).cards[first]!;
  const { text } = CARDS.find((card) => card.id === id)!;
  assert((await row.first().textContent())!.includes(text));

  const previewIsClear = async (card: typeof row) => {
    await page.locator(`[data-preview=${await card.getAttribute('data-card')}]`).waitFor();
    const [a, b] = [(await card.boundingBox())!, (await preview.boundingBox())!];
    const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    assert(apart, 'the preview does not cover its card');
    assert(b.width > 200, 'the preview is large');
  };
  const previewIsVisible = async (target: Page, card: typeof row) =>
    target.locator(`[data-preview=${await card.getAttribute('data-card')}]`).waitFor();
  for (const index of [0, 5]) {
    await row.nth(index).hover();
    await previewIsClear(row.nth(index));
  }
  await page.mouse.move(2, 2);
  await preview.waitFor({ state: 'detached' });
  await page.locator('.piles .card').first().hover();
  await preview.waitFor();
  await page.mouse.move(2, 2);

  await page.keyboard.press('Tab');
  for (let tabs = 0; !(await row.first().evaluate((card) => card === document.activeElement)); tabs++) {
    assert(tabs < 20, 'Tab reaches the center row');
    await page.keyboard.press('Tab');
  }
  await previewIsClear(row.first());

  // Blocked images: the preview shows the text instead.
  await blocked.page.locator('.row .card').first().hover();
  assert((await blocked.page.locator('.preview').textContent())!.includes(text));

  // The switch stops the images at once and is remembered.
  await inSettings(page, (menu) => menu.getByLabel('Card images').click());
  assert.equal(await page.locator('.scan').count(), 0);
  await row.first().hover();
  await preview.waitFor();
  assert((await preview.textContent())!.includes(text), 'the preview shows the text');
  await page.reload();
  assert.equal(await page.getByLabel('Card images').isChecked(), false);
  assert.equal(await page.locator('.scan').count(), 0);

  // Press and hold on a phone shows the preview without playing the card. A tap plays it.
  const phone = await open(browser, url, 21, 844, 390);
  const card = phone.page.locator('.hand .card').first();
  await card.scrollIntoViewIfNeeded();
  await phone.page.mouse.move(1, 1); // A phone has no pointer resting on another card.
  await phone.page.locator('.preview').waitFor({ state: 'detached' });
  const touch = (type: string) =>
    card.evaluate((element, event) => {
      const { x, y } = element.getBoundingClientRect();
      element.dispatchEvent(new PointerEvent(event, { bubbles: true, pointerType: 'touch', clientX: x + 5, clientY: y + 5 }));
      if (event === 'pointerup') element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    }, type);
  await touch('pointerdown');
  await phone.page.waitForTimeout(600);
  await previewIsVisible(phone.page, card);
  await shoot(phone.page, 'phone-preview');
  await touch('pointerup');
  assert.equal(await phone.page.locator('.preview').count(), 0);
  assert.equal((await saved(phone.page)).actions.length, 0, 'looking at a card does not play it');
  await touch('pointerdown');
  await touch('pointerup');
  assert.equal((await saved(phone.page)).actions.length, 1, 'a tap plays the card');

  for (const { page: open, problems } of [working, blocked, phone]) {
    assert.deepEqual(problems, []);
    await open.close();
  }
  return 'card images: scans, fallback, switch, and preview by mouse, keyboard and long press';
}

/** The first position in an automatic game that passes the test. */
function findPosition(mode: OpponentMode, matches: (session: Session) => boolean, honorPool = 50, sets: Sets = BASE_SETS, eventPile = false): Session {
  for (let seed = 0; seed < 500; seed++) {
    let session = startSession(seed, mode, honorPool, sets, eventPile);
    for (const action of playRandomGame(seed, 'saver', undefined, mode, honorPool, sets, eventPile).actions) {
      session = perform(session, action);
      if (matches(session)) return session;
    }
  }
  throw new Error('No such position found');
}

/** Choosing from the discard pile opens it as a row of cards that can all be reached. */
async function discardChoice(browser: Browser, url: string) {
  const session = findPosition('samael', (session) => {
    const { pending, discard, hand } = current(session);
    return pending !== null && hand.length > 0 && pending.options.filter((card) => discard.includes(card)).length >= 5;
  });
  for (const [width, height] of [[1366, 768], [844, 390]] as const) {
    const { page, problems } = await open(browser, url, 1, width, height);
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
    await page.locator('.from-discard').waitFor();
    await fits(page);
    await shoot(page, `discard-choice-${width}`);
    const { pending } = current(session);
    assert.equal(await page.locator('.card.live').count(), pending!.options.length);
    await page.locator('.from-discard .card').last().click();
    const action = (await saved(page)).actions.at(-1)!;
    assert(action.type === 'choose' && current(session).discard.includes(action.card!));
    assert.deepEqual(problems, []);
    await page.close();
  }
  return 'discard pile: shown and chosen from, on a laptop and a phone';
}

/** A Construct with a paid effect is highlighted only when it can be used, and clicked to use it. */
async function paidConstruct(browser: Browser, url: string) {
  const usable = (session: Session) =>
    legalActions(current(session)).filter((action) => action.type === 'useConstruct').length;
  for (const id of ['yggdrasil-staff', 'tablet-of-times-dawn']) {
    const session = findPosition('samael', (session) => {
      const { constructs, cards } = current(session);
      return usable(session) === 1 && constructs.length >= 2 && constructs.some((card) => cards[card] === id);
    });
    const { page, problems } = await open(browser, url, 1, 1366, 768);
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
    const live = page.locator('.constructs .card.live');
    assert.equal(await live.count(), 1);
    assert.equal(await live.getAttribute('data-card'), id);
    await shoot(page, `paid-${id}`);
    await live.click();
    const after = await saved(page);
    assert.equal(after.actions.at(-1)!.type, 'useConstruct');
    assert.equal(await live.count(), usable(after));
    assert.deepEqual(problems, []);
    await page.close();
  }
  return 'paid Constructs: highlighted, and clicked to use';
}

/** Loads a real game where the Nemesis needs a tie broken, and answers. */
async function nemesisTie(browser: Browser, url: string) {
  const session = findPosition('nemesis', (session) => current(session).pending?.step.do === 'breakTie');
  const { page, problems } = await open(browser, url, 1, 1366, 768, 'working', 'nemesis');
  await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
  await page.reload();
  await page.getByText('These cards are tied').waitFor();
  await shoot(page, 'nemesis-tie');
  const { pending, turn } = current(session);
  assert.equal(await page.locator('.card.live').count(), pending!.options.length);
  assert.equal(await page.locator('[data-skip]').count(), 0);
  assert.equal(await page.locator('.card.marked').count(), 0);
  await page.locator('.card.live').first().click();
  assert.equal(current(await saved(page)).turn, turn + 1);
  await page.locator('.summary').waitFor();
  await check(page);
  await page.locator('[data-undo]').click();
  await page.getByText('These cards are tied').waitFor();
  assert.deepEqual(problems, []);
  await page.close();
  return 'nemesis tie: asked, answered and undone';
}

/** The expansion's own choices: labelled buttons, cards in the Void and the deck, Fates and Samael the Fallen. */
async function expansionChoices(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 1, 1366, 768, 'off', 'samael', true, WITH_FALLEN);
  const load = async (session: Session) => {
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
    await fits(page);
  };
  const find = (matches: (session: Session) => boolean, pool = 50) => findPosition('samael', matches, pool, WITH_FALLEN);
  const step = (session: Session) => current(session).pending?.step;
  const last = async () => (await saved(page)).actions.at(-1)!;

  // Lunar Stag: two buttons, or their number keys.
  await load(find((session) => step(session)?.do === 'chooseOne' && step(session)!.fateOf === undefined));
  assert.equal(await page.locator('[data-pick]').count(), 2);
  await shoot(page, 'choose-one');
  await page.keyboard.press('2');
  assert.deepEqual(await last(), { type: 'pick', option: 1 });
  await still(page);
  await check(page);

  // A Fate that asks something: its card is marked.
  const asking = find((session) => step(session)?.fateOf !== undefined && current(session).row.includes(step(session)!.fateOf!));
  await load(asking);
  assert.equal(await page.locator('.row .card.fate').getAttribute('data-instance'), String(step(asking)!.fateOf));
  assert.match(await page.locator('.banner').innerText(), /^Fate of /);
  await shoot(page, 'fate-asks');

  // Cards in the Void and in the deck open in a row above the hand.
  for (const [name, kind, title] of [['void', 'buyFromVoid', 'In the Void'], ['deck', 'nameCard', 'In your Deck']] as const) {
    const session = find((session) => step(session)?.do === kind && current(session).pending!.options.length >= 2);
    await load(session);
    const group = page.getByRole('group', { name: title });
    assert.equal(await group.locator('.card.live').count(), current(session).pending!.options.length);
    await shoot(page, `choice-${name}`);
    await group.locator('.card.live').first().click();
    assert.equal((await last()).type, 'choose');
    await still(page);
    await check(page);
  }

  // Ravenous Gorph's Fate stops for a moment on the card, in the player's turn and the opponent's.
  const gorph = (session: Session, action: Action) => {
    const before = current(session);
    if (before.result) return false;
    const events = current(perform(session, action)).log.slice(before.log.length);
    return events.some((entry) => entry.type === 'banish' && entry.by !== undefined);
  };
  const buying = (session: Session) => legalActions(current(session)).find((action) => action.type === 'acquire' && current(session).row.includes(action.card) && gorph(session, action));
  const mine = find((session) => buying(session) !== undefined);
  await load(mine);
  await page.locator(`[data-instance="${(buying(mine) as { card: number }).card}"]`).click();
  await page.locator('.card.fate').waitFor();
  assert.equal(await page.locator('.card.fate').getAttribute('data-card'), 'ravenous-gorph');
  await page.waitForTimeout(100);
  await shoot(page, 'fate-gorph');
  await still(page);
  await check(page);
  const theirs = find((session) => !current(session).pending && gorph(session, { type: 'endTurn' }));
  await load(theirs);
  await page.keyboard.press('e');
  if (await page.locator('.end-turn.confirming').isVisible()) await page.keyboard.press('e');
  await page.locator('.card.fate').waitFor();
  await still(page);
  await check(page);
  if (await page.locator('[data-replay]').count()) {
    await page.locator('[data-replay]').click();
    await page.locator('.card.fate').waitFor();
    await page.keyboard.press('x'); // Any key skips.
    await still(page);
    await check(page);
  }

  // Samael the Fallen stays on the table, and Monsters can be in the hand.
  const his = find((session) => {
    const { trophies, hand, cards } = current(session);
    return trophies.length > 0 && !current(session).pending && hand.some((card) => CARDS.find(({ id }) => id === cards[card])!.type === 'monster');
  }, 200);
  await load(his);
  assert.equal(await page.locator('.trophies [data-card=samael-the-fallen]').count(), 1);
  await shoot(page, 'samael-the-fallen');
  await check(page);
  assert.deepEqual(problems, []);
  await page.close();
  return 'expansion: buttons, Fates, the Void, the deck and Samael the Fallen';
}

/** The current Event, Trophies and the choices that Storm of Souls and Eternal add. */
async function eventsAndTrophies(browser: Browser, url: string) {
  const sets: Sets = ['fourth-edition', 'storm-of-souls', 'eternal'];
  const { page, problems } = await open(browser, url, 1, 1366, 768, 'off', 'nemesis', true, sets);
  const load = async (session: Session) => {
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
    await fits(page);
  };
  const find = (matches: (session: Session) => boolean) => findPosition('nemesis', matches, 100, sets);
  const step = (session: Session) => current(session).pending?.step;
  const named = (session: Session, card: number | null) => card !== null && current(session).cards[card];
  const last = async () => (await saved(page)).actions.at(-1)!;

  // Before the first Event there is only its place. A new one arrives there by itself.
  const newEvent = (session: Session) => {
    const before = current(session);
    return !before.result && !before.pending && before.event === null && current(perform(session, { type: 'endTurn' })).event !== null;
  };
  await load(find(newEvent));
  assert.equal(await page.locator('.event-strip.none').count(), 1);
  await page.keyboard.press('e');
  if (await page.locator('.end-turn.confirming').isVisible()) await page.keyboard.press('e');
  await still(page);
  await check(page);
  assert.equal(await page.locator('[data-event]').count(), 1);

  // The whole Event shows on hover, and after a click until the next one.
  const trophy = find((session) => {
    const { event, trophies, pending, result } = current(session);
    return !pending && !result && named(session, event) === 'arha-rising' && trophies.some((card) => named(session, card) === 'fanatic');
  });
  await load(trophy);
  const strip = page.locator('.event-strip');
  const preview = page.locator('.preview[data-preview=arha-rising]');
  await strip.hover();
  await preview.waitFor();
  const box = (await preview.boundingBox())!;
  assert(box.width > 450 && Math.abs(box.height / box.width - 700 / 978) < 0.02, `the Event is shown sideways: ${box.width} x ${box.height}`);
  await shoot(page, 'event-preview');
  await page.mouse.move(5, 300);
  await preview.waitFor({ state: 'detached' });

  // Using a Trophy: the Fanatic draws a card and goes back to its pile.
  const before = current(trophy);
  await page.locator('.trophies [data-card=fanatic]').click();
  assert.equal((await last()).type, 'useCard');
  await still(page);
  await check(page);
  const after = current(await saved(page));
  assert.deepEqual([after.hand.length, after.piles.fanatic!.length], [before.hand.length + 1, before.piles.fanatic!.length + 1]);

  // Animations made for Events. Each is held at some moments, and must leave nothing behind.
  const freeze = (time: number) =>
    page.evaluate((time) => moving().forEach((animation) => {
      const end = Number(animation.effect!.getComputedTiming().endTime);
      if (time >= end) return animation.finish();
      animation.pause();
      animation.currentTime = time;
    }), time);
  const carryOn = () => page.evaluate(() => moving().forEach((animation) => animation.play()));
  type Entries = ReturnType<typeof current>['log'];
  const leadsTo = (matches: (news: Entries, session: Session) => boolean) => {
    let found: Action | undefined;
    const session = find((session) => {
      const before = current(session);
      if (before.pending || before.result) return false;
      found = legalActions(before).find((action) => {
        if (action.type !== 'playCard' && action.type !== 'defeat') return false;
        const after = current(perform(session, action));
        return !after.pending && matches(after.log.slice(before.log.length), session);
      });
      return found !== undefined;
    });
    return { session, card: (found as { card: number }).card };
  };
  const press = (card: number) => page.locator(`[data-instance="${card}"]`).click();

  const arrival = leadsTo((news, session) => current(session).event !== null && news.some((entry) => entry.type === 'event'));
  await load(arrival.session);
  await press(arrival.card);
  await freeze(1700);
  assert.equal(await page.locator('.motion .event-shown').count(), 1, 'the new Event is shown large');
  assert.equal(await page.locator('.motion .event-old').count(), 1, 'the old one waits in its place');
  assert.equal(await page.locator('.event-face').first().evaluate((face) => getComputedStyle(face).opacity), '0');
  await shoot(page, 'event-arrives');
  await carryOn();
  await still(page);
  await check(page);

  for (const id of ['void-rising', 'rise-of-the-cult', 'ogo-rising', 'hedron-rising']) {
    const effect = leadsTo((news, session) =>
      !news.some((entry) => entry.type === 'event') && news.some((entry) => entry.type === 'eventEffect' && named(session, entry.card) === id));
    await load(effect.session);
    await press(effect.card);
    await freeze(600);
    assert.equal(await page.locator('.motion .event-spark').count(), 5, `${id} sends out light`);
    await shoot(page, `event-effect-${id}`);
    await carryOn();
    await still(page);
    await check(page);
  }
  await setAnimations(page, 'Off');
  await load(arrival.session);
  await press(arrival.card);
  assert.equal(await page.locator('.motion > *').count(), 0, 'Off means off for Events too');
  await setAnimations(page, 'Normal');

  // Every new kind of question can be read and answered.
  const kinds = [
    'returnDiscarded', 'destroy', 'pickUp', 'heroToDeck', 'putUnder', 'returnPrime', 'takeRevealed', 'trophyFromVoid', 'copyFromRow',
  ] as const;
  for (const kind of kinds) {
    const session = find((session) => step(session)?.do === kind);
    await load(session);
    assert.equal(await page.locator('.card.live').count(), current(session).pending!.options.length, kind);
    await shoot(page, `ask-${kind}`);
    await page.locator('.card.live').first().click();
    assert.equal((await last()).type, 'choose');
    await still(page);
    await check(page);
  }
  for (const about of ['peek', 'spend'] as const) {
    const session = find((session) => {
      const asked = step(session);
      return asked?.do === 'chooseOne' && asked.about === about;
    });
    await load(session);
    if (about === 'peek') assert.equal(await page.getByRole('group', { name: 'On top of your Deck' }).locator('.card').count(), 1);
    await shoot(page, `ask-${about}`);
    await page.keyboard.press('1');
    assert.deepEqual(await last(), { type: 'pick', option: 0 });
    await still(page);
    await check(page);
  }
  assert.deepEqual(problems, []);
  await page.close();

  // On a phone, a tap shows the Event and the next tap anywhere hides it.
  const phone = await open(browser, url, 1, 844, 390, 'blocked', 'samael', false, sets);
  await phone.page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(trophy));
  await phone.page.reload();
  await phone.page.locator('.event-strip').tap();
  await phone.page.locator('.preview[data-preview=arha-rising]').waitFor();
  await shoot(phone.page, 'event-preview-phone');
  await phone.page.touchscreen.tap(500, 250);
  await phone.page.locator('.preview').waitFor({ state: 'detached' });
  assert.deepEqual(phone.problems, []);
  await phone.page.close();
  return 'events and trophies: shown, previewed, used, and every new question answered';
}

/** Soul Gems, Ongoing Trophies, the Event pile, and what the cards of Immortal Heroes ask. */
async function soulGems(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 1, 1366, 768, 'off', 'nemesis', true, ALL_SETS);
  const load = async (session: Session) => {
    await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
    await page.reload();
    await check(page);
  };
  const find = (matches: (session: Session) => boolean) => findPosition('nemesis', matches, 100, ALL_SETS, true);
  const last = async () => (await saved(page)).actions.at(-1)!;
  const calm = (session: Session) => !current(session).pending && !current(session).result;

  // One flies in from its pile, and is gone once it is used.
  let play: Action | undefined;
  const gains = find((session) => {
    if (!calm(session)) return false;
    play = legalActions(current(session)).find((action) => action.type === 'playCard' && current(perform(session, action)).gems.length > current(session).gems.length);
    return play !== undefined;
  });
  await load(gains);
  await page.locator(`[data-instance="${(play as { card: number }).card}"]`).click();
  assert.equal(await page.locator('.motion .gem-burst').count(), current(await saved(page)).gems.length - current(gains).gems.length, 'light bursts for each new Soul Gem');
  await still(page);
  await check(page);
  const held = find((session) => calm(session) && current(session).gems.length > 1);
  await load(held);
  await shoot(page, 'soul-gems');
  await page.locator('.hand .gem').first().click();
  assert.deepEqual(await last(), { type: 'useCard', card: current(held).gems[0] });
  assert(await page.locator('.motion .card.gem').count() > 1, 'it breaks into pieces');
  await still(page);
  assert.equal(await page.locator('.motion > *').count(), 0);
  await check(page);

  // Its number key comes after the cards in the hand. Play all leaves it alone. The end of the turn takes it.
  const reachable = find((session) => calm(session) && current(session).gems.length === 1 && current(session).hand.length > 0 && current(session).hand.length < 9);
  await load(reachable);
  await page.keyboard.press(String(current(reachable).hand.length + 1));
  assert.deepEqual(await last(), { type: 'useCard', card: current(reachable).gems[0] });
  await load(reachable);
  await page.keyboard.press('a');
  const played = (await saved(page)).actions.slice(reachable.actions.length);
  assert(played.length > 0 && played.every(({ type }) => type === 'playCard'));
  await load(reachable);
  await page.keyboard.press('e');
  assert.equal(await page.locator('.end-turn.confirming').count(), 1, 'it warns that a Soul Gem is left');
  await page.keyboard.press('e');
  assert(await page.locator('.motion .gem-ring').count() > 0, 'an unused one leaves in the same way');
  await still(page);
  await check(page);

  // What is asked can be read and answered.
  const asks: Record<string, (step: NonNullable<ReturnType<typeof current>['pending']>['step']) => boolean> = {
    wish: (step) => step.do === 'chooseOne' && step.about === 'wish',
    'soulshaper': (step) => step.do === 'banish' && step.orPlayed !== undefined,
    'name-a-hero': (step) => step.do === 'nameLifebound',
    'into-play': (step) => step.do === 'moveAcquired' && step.to === 'play',
  };
  for (const [name, matches] of Object.entries(asks)) {
    const session = find((session) => current(session).pending !== null && matches(current(session).pending!.step));
    await load(session);
    const { options } = current(session).pending!;
    assert.equal(await page.locator(name === 'wish' ? '[data-pick]' : '.card.live').count(), name === 'wish' ? 2 : options.length, name);
    await shoot(page, `ask-${name}`);
    await page.locator(name === 'wish' ? '[data-pick]' : '.card.live').first().click();
    assert.equal((await last()).type, name === 'wish' ? 'pick' : 'choose');
    await still(page);
    await check(page);
  }

  // A new Event replaces another one, which goes back under its own pile.
  const turns = find((session) => {
    const before = current(session);
    if (!calm(session) || before.event === null) return false;
    return current(perform(session, { type: 'endTurn' })).event !== before.event;
  });
  await load(turns);
  await page.keyboard.press('e');
  if (await page.locator('.end-turn.confirming').isVisible()) await page.keyboard.press('e');
  await still(page);
  await check(page);
  for (const [width, height] of [[1280, 720], [1366, 650], [1920, 950]] as const) {
    await page.setViewportSize({ width, height });
    await check(page);
  }
  assert.deepEqual(problems, []);
  await page.close();
  return 'Soul Gems: gained, used, and every new question answered';
}

/** A choice of sets from before 0.4 is replaced once. After that the player's own choice is kept. */
async function setChoice(browser: Browser, url: string) {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await page.route((address) => !address.href.startsWith(url), (route) => route.abort());
  await page.goto(url);
  const chosen = async () => {
    const all = [];
    for (const one of PACKAGES) if (await page.getByRole('checkbox', { name: setNames(one.sets) }).isChecked()) all.push(one);
    return setsOf(all);
  };
  await page.evaluate(() => localStorage.setItem('ascension-simulator-sets', '["fourth-edition","return-of-the-fallen"]'));
  await page.reload();
  assert.deepEqual(await chosen(), SUGGESTED_SETS);
  // A choice made in 0.4 turns on the whole package.
  await page.evaluate(() => localStorage.setItem('ascension-simulator-sets-2', '["fourth-edition","storm-of-souls"]'));
  await page.reload();
  assert.deepEqual(await chosen(), ALL_SETS.filter((id) => id !== 'eternal'));

  // At least one is needed. The Event pile belongs to the second package.
  const start = page.getByRole('button', { name: 'Start game' });
  const second = page.getByRole('checkbox', { name: 'Storm of Souls' });
  const pile = page.getByRole('switch', { name: 'Event pile' });
  assert.equal(await pile.isChecked(), false);
  await page.getByRole('checkbox', { name: 'Fourth Edition' }).uncheck();
  await second.uncheck();
  assert.equal(await pile.count(), 0);
  assert.equal(await start.isDisabled(), true);
  await page.getByText('Choose at least one.').waitFor();
  await second.check();
  await pile.check();
  await start.click();
  const { sets, eventPile } = await saved(page);
  assert.deepEqual([sets, eventPile], [['storm-of-souls', 'immortal-heroes'], true]);
  assert.match(await page.locator('.event-strip .badge').innerText(), /^\d+ left$/);
  await page.reload();
  await page.getByRole('button', { name: 'New game' }).click();
  assert.deepEqual([await chosen(), await pile.isChecked()], [sets, true]);
  await page.close();
  return 'card sets: older choices carried over, one needed, then remembered';
}

/** Signing in to the private pictures. A stand-in answers for Supabase. */
async function privatePictures(browser: Browser, url: string) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  const asked: string[] = [];
  let online = true as boolean;
  await page.route((address) => !address.href.startsWith(url) && address.protocol !== 'blob:', (route) => {
    const { pathname, host } = new URL(route.request().url());
    if (host !== 'wzmzhcrxffcbsctagooj.supabase.co') return route.abort(); // The public scans do not load here.
    if (!online) return route.abort();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers });
    asked.push(pathname);
    if (pathname.endsWith('/token')) {
      const isRight = route.request().postDataJSON().password === 'test-password';
      return isRight
        ? route.fulfill({ headers, json: { access_token: 'access', refresh_token: 'refresh', expires_in: 3600 } })
        : route.fulfill({ headers, status: 400, json: { error_code: 'invalid_credentials' } });
    }
    if (pathname.includes('/list/')) return route.fulfill({ headers, json: CARDS.map((card) => ({ name: `${pictureNames(card)[0]}.png`, updated_at: '1' })) });
    if (pathname.includes('/authenticated/')) return route.fulfill({ headers, contentType: 'image/svg+xml', body: STAND_IN });
    return route.fulfill({ headers, json: {} });
  });
  await page.goto(url);
  await page.getByRole('button', { name: 'Start game' }).click();
  assert.equal(asked.length, 0, 'nothing is asked before signing in');
  const dialog = page.getByRole('dialog', { name: 'Private pictures and sounds' });
  const openDialog = () => inSettings(page, (menu) => menu.getByRole('button', { name: 'Open private' }).click());
  const signIn = async (password: string) => {
    await dialog.getByLabel('Email').fill('someone@example.com');
    await dialog.getByLabel('Password').fill(password);
    await dialog.getByRole('button', { name: 'Sign in' }).click();
  };
  await openDialog();
  await shoot(page, 'pictures-sign-in');
  await page.keyboard.press('Shift+E'); // Shortcuts pause.
  await signIn('wrong');
  await dialog.getByText('Wrong email or password.').waitFor();
  await signIn('test-password');
  await dialog.getByText(`${CARDS.length} pictures found`).waitFor();
  await shoot(page, 'pictures-signed-in');
  await page.keyboard.press('Escape');
  const allShown = () => page.waitForFunction(() =>
    [...document.querySelectorAll('.row .card, .hand .card, .piles .card')].every((card) => card.querySelector('img.ready[src^="blob:"]')));
  await allShown();
  await shoot(page, 'pictures');
  const downloads = (): string[] => asked.filter((path) => path.includes('/authenticated/'));
  assert(downloads().length < 30, 'only pictures of cards that were seen are downloaded');
  assert.equal(new Set(downloads()).size, downloads().length, 'each once');

  // Still signed in after a reload, without downloading again, and even without a connection.
  const before = downloads().length;
  await page.reload();
  await allShown();
  assert.equal(downloads().length, before);
  online = false;
  await page.reload();
  await allShown();
  await openDialog();
  await dialog.getByText('cannot be reached').waitFor();
  await dialog.getByRole('button', { name: 'Sign out' }).click();
  await dialog.getByLabel('Email').waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('img[src^="blob:"]').count(), 0, 'signing out removes the pictures');
  assert.equal(await page.evaluate(async () => (await caches.keys()).length), 0);
  await check(page);
  await page.close();
  return 'private pictures: signed in, kept, shown offline and removed on signing out';
}

/** A tone that lasts this long, as the bytes of a sound file. */
function tone(seconds: number): Buffer {
  const rate = 8000;
  const samples = Math.round(seconds * rate);
  const file = Buffer.alloc(44 + 2 * samples);
  file.write('RIFF');
  file.writeUInt32LE(36 + 2 * samples, 4);
  file.write('WAVEfmt ', 8);
  [16, 1 | (1 << 16), rate, 2 * rate, 2 | (16 << 16)].forEach((value, index) => file.writeUInt32LE(value, 16 + 4 * index));
  file.write('data', 36);
  file.writeUInt32LE(2 * samples, 40);
  for (let sample = 0; sample < samples; sample++) file.writeInt16LE(Math.round(3000 * Math.sin(sample / 3)), 44 + 2 * sample);
  return file;
}

/** The Settings menu, and sounds from the private storage. Each stand-in is known by its length. */
async function soundsAndSettings(browser: Browser, url: string) {
  const LENGTHS = { 'play-card': 0.2, 'end-turn': 1.4, discard: 0.3, draw: 0.4, 'opponent-takes': 0.5, 'row-card': 0.6, runes: 0.7, power: 0.8 };
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
  page.setDefaultTimeout(5000);
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => message.text().includes('AudioContext') && problems.push(message.text()));
  const asked: string[] = [];
  await page.route((address) => !address.href.startsWith(url) && address.protocol !== 'blob:', (route) => {
    const { pathname, host } = new URL(route.request().url());
    if (host !== 'wzmzhcrxffcbsctagooj.supabase.co') return route.abort();
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
    if (route.request().method() === 'OPTIONS') return route.fulfill({ headers });
    asked.push(pathname);
    if (pathname.endsWith('/token')) return route.fulfill({ headers, json: { access_token: 'access', refresh_token: 'refresh', expires_in: 3600 } });
    if (pathname.includes('/list/')) {
      const isSounds = route.request().postDataJSON().prefix === 'sounds';
      return route.fulfill({ headers, json: isSounds ? Object.keys(LENGTHS).map((name) => ({ name: `${name}.mp3`, updated_at: '1' })) : [{ name: 'sounds', id: null }] });
    }
    const name = /sounds\/([a-z-]+)\.mp3$/.exec(pathname)?.[1];
    if (name) return route.fulfill({ headers, contentType: 'audio/mpeg', body: tone(LENGTHS[name as keyof typeof LENGTHS]) });
    return route.fulfill({ headers, json: {} });
  });
  await page.addInitScript("window.moving = () => document.getAnimations().filter((animation) => !animation.effect.target?.closest('.vortex'))");
  await page.addInitScript(() => {
    const heard: number[] = [];
    Object.assign(window, { heard });
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...when) {
      heard.push(this.buffer!.duration);
      start.apply(this, when);
    };
  });
  const heard = async () => {
    await page.waitForTimeout(150);
    const lengths = await page.evaluate(() => (window as unknown as { heard: number[] }).heard.splice(0));
    return lengths.map((length) => Object.entries(LENGTHS).find(([, one]) => Math.abs(one - length) < 0.02)?.[0] ?? `unknown: ${length}`);
  };
  const button = page.getByRole('button', { name: 'Settings' });
  const menu = page.getByRole('dialog', { name: 'Settings' });
  const sound = menu.getByLabel('Sound', { exact: true });

  // The start screen has the menu too, without Sound for a visitor.
  await page.goto(url);
  await button.click();
  await shoot(page, 'settings-start');
  assert.equal(await sound.count(), 0, 'no Sound setting without sounds');
  assert.equal(await menu.getByText('Keyboard shortcuts').count(), 0);
  await page.keyboard.press('Escape');
  await page.getByLabel('Seed').fill('5');
  await page.getByRole('button', { name: 'Start game' }).click();
  await still(page);
  await page.locator('.hand .live').first().click();
  await page.keyboard.press('m');
  assert.deepEqual([await heard(), asked.length], [[], 0], 'a visitor hears nothing, and nothing is asked');
  await still(page);

  await button.click();
  await menu.getByRole('button', { name: 'Open private' }).click();
  const dialog = page.getByRole('dialog', { name: 'Private pictures and sounds' });
  await dialog.getByLabel('Email').fill('someone@example.com');
  await dialog.getByLabel('Password').fill('test-password');
  await dialog.getByRole('button', { name: 'Sign in' }).click();
  await dialog.getByText('8 sounds found').waitFor();
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  assert.equal(asked.filter((path) => path.endsWith('.mp3')).length, 8, 'each sound is downloaded once');

  await page.locator('.hand .live').first().click();
  assert((await heard()).includes('play-card'), 'a card is heard');
  await still(page);

  // Everything of a turn is planned at once. Undo stops it.
  const endTurn = async () => {
    await page.locator('.end-turn').click();
    if (await page.locator('.end-turn.confirming').isVisible()) await page.locator('.end-turn').click();
  };
  await endTurn();
  const turn = await heard();
  for (const name of ['end-turn', 'discard', 'draw', 'opponent-takes', 'row-card']) assert(turn.includes(name), `${name} in ${turn}`);
  await page.locator('[data-undo]').click({ force: true });
  assert.deepEqual(await heard(), [], 'Undo is silent');

  // The menu: M works in it, a click outside only closes it.
  const before = (await saved(page)).actions.length;
  await button.click();
  await shoot(page, 'settings');
  assert.equal(await sound.inputValue(), 'Normal');
  await page.keyboard.press('m');
  assert.equal(await sound.inputValue(), 'Off');
  await page.keyboard.press('e');
  await page.locator('.hand .card').first().click({ force: true });
  assert.equal(await menu.isVisible(), false);
  assert.equal((await saved(page)).actions.length, before, 'the click only closes the menu');
  await page.locator('.hand .live').first().click();
  assert.deepEqual(await heard(), [], 'Off is silent');
  await still(page);
  await page.keyboard.press('m');
  await button.click();
  assert.equal(await sound.inputValue(), 'Normal', 'M goes back to the volume from before');
  await heard();
  await sound.selectOption('Quiet');
  assert.deepEqual(await heard(), ['play-card'], 'a new volume is heard at once');

  // With Animations Off there is no sound, and the menu says so.
  await menu.getByLabel('Animations', { exact: true }).selectOption('Off');
  await shoot(page, 'settings-animations-off');
  assert(await sound.isDisabled());
  assert.equal(await sound.locator('option').textContent(), 'Off with animations');
  await page.keyboard.press('Escape');
  await page.locator('[data-undo]').click();
  await page.locator('.hand .live').first().click();
  assert.deepEqual(await heard(), [], 'silent without animations');
  await setAnimations(page, 'Fast');

  // Kept on this device, with the volume. Nothing plays by itself.
  const downloads = () => asked.filter((path) => path.endsWith('.mp3')).length;
  await page.reload();
  await page.locator('.hand').waitFor();
  assert.deepEqual([await heard(), downloads()], [[], 8]);
  await button.click();
  assert.equal(await sound.inputValue(), 'Quiet');
  await page.keyboard.press('Escape');
  await endTurn();
  assert((await heard()).includes('end-turn'), 'heard after a reload');
  await still(page);

  await inSettings(page, (one) => one.getByRole('button', { name: 'Open private' }).click());
  await dialog.getByRole('button', { name: 'Sign out' }).click();
  await dialog.getByLabel('Email').waitFor();
  await page.keyboard.press('Escape');
  await heard();
  await endTurn();
  assert.deepEqual(await heard(), [], 'signing out removes the sounds');
  assert.equal(await page.evaluate(async () => (await caches.keys()).length), 0);
  assert.deepEqual(problems, []);
  await page.close();
  return 'settings and sounds: menu, volume, M, Undo, Animations Off, reload and signing out';
}

/** Every text card must fit its card, from the smallest hand card to the preview. */
async function textCards(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 1, 1366, 768, 'off');
  for (const [width, cropped] of [[80, false], [112, false], [140, false], [181, false], [247, false], [110, true]] as const) {
    await page.evaluate(
      async ([path, width, cropped]) => (await import(path)).showCardSheet(width, cropped),
      ['/scripts/card-sheet.tsx', width, cropped] as const,
    );
    const faces = page.locator('.cards .face');
    await page.waitForFunction((count) => document.querySelectorAll('.cards .face').length === count, CARDS.length);
    if (shots) await page.screenshot({ path: `${shots}/sheet-${width}.png`, fullPage: true });
    const bad = await faces.evaluateAll((all, cropped) =>
      all.flatMap((face) => {
        const name = face.querySelector('.name')!;
        const wide = face.scrollWidth > face.clientWidth || name.scrollWidth > name.clientWidth;
        return wide || (!cropped && face.scrollHeight > face.clientHeight) ? [name.textContent] : [];
      }), cropped);
    assert.deepEqual(bad, [], `text fits on cards ${width}px wide`);
    const words = await faces.locator('.text').allTextContents();
    assert.deepEqual(words, CARDS.map((card) => card.text), 'screen readers get the full words');
  }
  assert.deepEqual(problems, []);
  await page.close();
  return `text cards: all ${CARDS.length} fit at six sizes`;
}

/** A phone held sideways: nothing overlaps or is cut off, and buttons are big enough to tap. Upright, it asks to be turned. */
async function phoneTable(browser: Browser, url: string) {
  const positions = [
    findPosition('nemesis', (session) => {
      const { constructs, trophies, hand, pending, event } = current(session);
      return pending === null && event !== null && constructs.length >= 3 && trophies.length >= 1 && hand.length >= 5;
    }, 100, ALL_SETS),
    findPosition('nemesis', (session) => current(session).pending?.step.do === 'chooseOne', 100, ALL_SETS),
    findPosition('samael', (session) => current(session).result !== null, 50, ALL_SETS),
  ];
  for (const [width, height] of [[844, 390], [750, 342], [667, 331]] as const) {
    const { page, problems } = await open(browser, url, 1, width, height, 'off', 'nemesis', false, ALL_SETS);
    await page.addInitScript('window.__name = (one) => one'); // tsx names the functions below with it.
    for (const [index, session] of positions.entries()) {
      await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
      await page.reload();
      await page.locator('.game').waitFor();
      await shoot(page, `phone-table-${width}-${index}`);
      await check(page);
      const wrong = await page.evaluate(() => {
        const box = (element: Element) => element.getBoundingClientRect();
        const seen = (selector: string) => [...document.querySelectorAll(selector)].filter((element) => element.checkVisibility({ visibilityProperty: true }));
        const buttons = seen('.actions button, .settings-button, .banner button:not(.card), .piles .card, .band .card, .end button');
        const parts = seen('.piles .card, .row .card, .hand .card, .actions button, .settings-button, .side .pile');
        const top = seen(document.querySelector('.banner') ? '.nothing' : '.top > .totals, .event-strip, .resource b, .decks .pile');
        const overlaps = (all: Element[]) => all.flatMap((a, at) => all.slice(at + 1).flatMap((b) => {
          const [one, two] = [box(a), box(b)];
          const across = Math.min(one.right, two.right) - Math.max(one.left, two.left);
          const down = Math.min(one.bottom, two.bottom) - Math.max(one.top, two.top);
          return across > 1 && down > 1 ? [`${a.className} is over ${b.className}`] : [];
        }));
        return [
          ...buttons.filter((button) => box(button).height < 40 || box(button).width < 40).map((button) => `too small: ${button.className} ${button.textContent}`),
          ...parts.filter((part) => box(part).bottom > innerHeight + 1 || box(part).right > innerWidth + 1).map((part) => `cut off: ${part.className}`),
          ...(document.querySelector('.end') ? [] : overlaps(parts)),
          ...overlaps(top),
        ];
      });
      assert.deepEqual(wrong, [], `${width}x${height}, position ${index}`);
    }
    await page.setViewportSize({ width: height, height: width });
    assert(await page.locator('.turn-phone').isVisible(), 'upright, it asks to be turned');
    assert.deepEqual(problems, []);
    await page.close();
  }
  return 'phone table: fits at three sizes, with buttons that can be tapped';
}

/** A real position with many Constructs, made busier still, at several sizes. */
async function crowded(browser: Browser, url: string) {
  const session = findPosition('samael', (session) => {
    const { constructs, pending, played } = current(session);
    return constructs.length >= 8 && pending === null && played.length >= 2;
  });
  const { page, problems } = await open(browser, url, 1, 1366, 768);
  await page.evaluate((text) => localStorage.setItem('ascension-simulator', text), serialize(session));
  await page.reload();
  await check(page);
  await page.evaluate(() => {
    const hand = document.querySelector('.hand')!;
    while (hand.children.length < 8) hand.append(hand.children[0]!.cloneNode(true));
  });
  for (const [width, height] of [[1366, 768], [1280, 720], [1366, 650], [1920, 950], [2560, 1300]] as const) {
    await page.setViewportSize({ width, height });
    await fits(page);
    const outside = await page.evaluate(() =>
      [...document.querySelectorAll('.card, .strip, .actions button')].filter((element) => {
        if (element.closest('.reel')) return false; // These scroll. Their strip is checked instead.
        const box = element.getBoundingClientRect();
        return box.left < 0 || box.right > innerWidth || box.top < 0 || box.bottom > innerHeight;
      }).length,
    );
    assert.equal(outside, 0, `everything is on screen at ${width} x ${height}`);
    const shapes = await page.locator('.reel .card').evaluateAll((all) => all.map((card) => Math.round(card.clientWidth)));
    assert(new Set(shapes).size === 1 && shapes[0]! > 80, `cards in the strips keep their size: ${shapes}`);
    await shoot(page, `crowded-${width}x${height}`);
  }
  assert.deepEqual(problems, []);
  await page.close();
  return 'crowded table: fits at five sizes';
}

/** The Android app shows the built site. It must start without a connection, and show a new version at once. */
async function androidApp(browser: Browser) {
  const outDir = await mkdtemp(join(tmpdir(), 'ascension-'));
  const publish = (title: string) =>
    build({ logLevel: 'error', build: { outDir, emptyOutDir: true }, plugins: [{ name: 'title', transformIndexHtml: (html) => html.replace(/<title>.*<\/title>/, `<title>${title}</title>`) }] });
  await publish('first');
  const start = (port: number) => preview({ logLevel: 'error', build: { outDir }, preview: { port, host: '127.0.0.1' } });
  let site = await start(0);
  const url = site.resolvedUrls!.local[0]!;
  const context = await browser.newContext({ userAgent: 'AscensionApp/1.0' });
  const page = await context.newPage();
  const shows = async (title: string) => {
    await page.goto(url);
    await page.getByRole('button', { name: 'Start game' }).waitFor();
    assert.equal(await page.title(), title);
  };
  await page.addInitScript(() => navigator.serviceWorker.addEventListener('controllerchange', () => document.documentElement.classList.add('updated')));
  try {
    await shows('first');
    await page.evaluate(async () => void await navigator.serviceWorker.ready);
    await site.close();
    await shows('first');
    await publish('second');
    site = await start(Number(new URL(url).port));
    await shows('second');
    await page.locator('html.updated').waitFor();
    await site.close();
    await shows('second');
  } finally {
    await context.close();
    await site.close().catch(() => undefined);
    await rm(outDir, { recursive: true });
  }
  return 'android app: starts without a connection, and updates itself';
}

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM }); // Another Chromium, if set.
try {
  const url = server.resolvedUrls!.local[0]!;
  const tests = [
    () => playByMouse(browser, url, 'laptop', 11, 1366, 768, 'working'),
    () => playByMouse(browser, url, 'laptop-no-images', 17, 1366, 768, 'off'),
    () => playByMouse(browser, url, 'phone', 12, 844, 390, 'blocked'),
    () => playByMouse(browser, url, 'nemesis', 15, 1366, 768, 'working', 'nemesis'),
    () => playByMouse(browser, url, 'nemesis-hard-phone', 16, 844, 390, 'blocked', 'nemesis-hard'),
    () => nemesisTie(browser, url),
    () => crowded(browser, url),
    () => phoneTable(browser, url),
    () => textCards(browser, url),
    () => discardChoice(browser, url),
    () => paidConstruct(browser, url),
    () => playByKeyboard(browser, url, 13),
    () => playByKeyboard(browser, url, 21, 'samael', true),
    () => playByKeyboard(browser, url, 22, 'nemesis', true),
    () => playByKeyboard(browser, url, 23, 'nemesis-hard', true),
    () => shortcuts(browser, url),
    () => motion(browser, url),
    () => movement(browser, url),
    () => newCardsWait(browser, url),
    () => strips(browser, url),
    () => nemesisTurn(browser, url),
    () => carousels(browser, url),
    () => carouselScrolling(browser, url),
    () => smallThings(browser, url),
    () => cardImages(browser, url),
    () => playByMouse(browser, url, 'expansion', 31, 1366, 768, 'off', 'samael', WITH_FALLEN),
    () => playByMouse(browser, url, 'expansion-nemesis', 32, 1366, 768, 'working', 'nemesis', WITH_FALLEN),
    () => playByMouse(browser, url, 'expansion-phone', 33, 844, 390, 'blocked', 'nemesis-hard', ALL_SETS),
    () => playByKeyboard(browser, url, 34, 'nemesis', true, ALL_SETS),
    () => expansionChoices(browser, url),
    () => playByMouse(browser, url, 'all-sets', 41, 1366, 768, 'off', 'samael', ALL_SETS),
    () => playByMouse(browser, url, 'all-sets-nemesis', 42, 1366, 768, 'working', 'nemesis-hard', ALL_SETS),
    () => playByMouse(browser, url, 'all-sets-phone', 43, 844, 390, 'blocked', 'nemesis', ALL_SETS),
    () => playByMouse(browser, url, 'eternal', 44, 1366, 768, 'working', 'nemesis', SUGGESTED_SETS),
    () => playByKeyboard(browser, url, 45, 'nemesis', true, ALL_SETS),
    () => eventsAndTrophies(browser, url),
    () => soulGems(browser, url),
    () => playByKeyboard(browser, url, 51, 'samael', true, setsOf([PACKAGES[1]!])),
    () => playByMouse(browser, url, 'eternal-alone', 52, 1280, 720, 'off', 'nemesis', setsOf([PACKAGES[2]!])),
    () => setChoice(browser, url),
    () => privatePictures(browser, url),
    () => soundsAndSettings(browser, url),
    () => androidApp(browser),
  ].filter((test) => String(test).includes(only));
  assert(tests.length > 0, 'no test has that name');
  // A few at a time: with all of them at once, a small computer is too slow for the time limits.
  const work = async () => {
    for (let test = tests.shift(); test; test = tests.shift()) {
      try {
        console.log(await test());
      } catch (error) {
        console.error(String(test), error);
        process.exitCode = 1;
      }
    }
  };
  await Promise.all(Array.from({ length: 2 * availableParallelism() }, work));
} finally {
  await browser.close();
  await server.close();
}
