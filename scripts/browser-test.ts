/**
 * Plays whole games in a real browser, using only the page.
 * Needs Chromium: npx playwright-core install chromium
 * Screenshots go to the folder given as the first argument, if any.
 */
import assert from 'node:assert/strict';
import type { Browser, Page } from 'playwright-core';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { score } from '../src/engine/game.ts';
import type { Session } from '../src/session.ts';
import { current, deserialize } from '../src/session.ts';

const shots = process.argv[2];
const MAX_STEPS = 1500;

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

/** The page must show what the engine says, and must not scroll sideways. */
async function check(page: Page): Promise<void> {
  const state = current(await saved(page));
  const shown = async (selector: string) => Number(await page.locator(selector).first().innerText());
  assert.equal(await shown('[data-total=player]'), score(state, 'player'));
  assert.equal(await shown('[data-total=opponent]'), score(state, 'opponent'));
  assert.equal(await shown('[data-pool]'), state.honorPool);
  assert.equal(await page.locator('.hand .card').count(), state.hand.length);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert(overflow <= 0, `the page is ${overflow}px too wide`);
}

async function open(browser: Browser, url: string, seed: number, width: number, height: number) {
  const page = await browser.newPage({ viewport: { width, height } });
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.on('request', (request) => {
    if (!/^(data:|blob:)/.test(request.url()) && !request.url().startsWith(url)) problems.push(`Outside request: ${request.url()}`);
  });
  page.setDefaultTimeout(5000);
  await page.goto(url);
  await page.getByLabel('Seed').fill(String(seed));
  await page.getByRole('button', { name: 'Start game' }).click();
  return { page, problems };
}

/** Clicks through a game: choices, then the hand, Constructs, then the priciest card. */
async function playByMouse(browser: Browser, url: string, name: string, seed: number, width: number, height: number) {
  const { page, problems } = await open(browser, url, seed, width, height);
  await shoot(page, `${name}-start`);
  if (width > 1000) {
    const hidden = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    assert(hidden <= 0, `the opening screen fits a laptop, but ${hidden}px is hidden`);
  }
  let choices = 0;
  for (let step = 0; !(await isOver(page)); step++) {
    assert(step < MAX_STEPS, 'the game ends');
    if (await page.locator('.banner').isVisible()) {
      if (choices++ === 0) await shoot(page, `${name}-choice`);
      await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
      const top = (await page.locator('.banner').boundingBox())!.y;
      assert(top >= 0 && top < height, 'the prompt stays on screen when scrolling');
      const options = page.locator('.card.live');
      const skip = page.locator('[data-skip]');
      if ((await skip.isVisible()) && choices % 3 === 0) await skip.click();
      else await options.nth(choices % (await options.count())).click();
    } else if (await page.locator('[data-play-all]').isEnabled()) {
      if (step % 2) await page.locator('.hand .card.live').first().click();
      else await page.locator('[data-play-all]').click();
    } else if (await page.locator('.ability.live').count()) {
      await page.locator('.ability.live').first().click();
    } else if (await page.locator('.center .card.live').count()) {
      const cards = page.locator('.center .card.live');
      const costs = await cards.locator('.cost').allInnerTexts();
      const amounts = costs.map((cost) => parseInt(cost, 10));
      await cards.nth(amounts.indexOf(Math.max(...amounts))).click();
    } else {
      await page.locator('.end-turn').click();
      await check(page);
      const { turn } = current(await saved(page));
      if (turn === 8) await shoot(page, `${name}-turn-8`);
      if (turn === 5) {
        const before = await page.locator('main').innerText();
        await page.reload();
        assert.equal(await page.locator('main').innerText(), before, 'a reload restores the game');
      }
    }
  }
  await check(page);
  await shoot(page, `${name}-end`);
  assert(choices > 0, 'the game had choices');

  // Undo everything, one move at a time.
  const moves = (await saved(page)).actions.length;
  for (let left = moves; left > 0; left--) await page.locator('[data-undo]').click();
  assert(await page.locator('[data-undo]').isDisabled());
  assert.equal((await saved(page)).actions.length, 0);
  assert.deepEqual(problems, []);
  await page.close();
  return `${name}: ${moves} moves, ${choices} choices, then undone to the start`;
}

/** Plays with Tab and Enter only. After every move, focus must land somewhere useful. */
async function playByKeyboard(browser: Browser, url: string, seed: number) {
  const { page, problems } = await open(browser, url, seed, 1366, 768);
  const focused = () =>
    page.evaluate(() => {
      const element = document.activeElement!;
      return {
        lost: element === document.body,
        useful: element.matches('.live, .end-turn:enabled, [data-skip]'),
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
  }
  await check(page);
  assert.deepEqual(problems, []);
  await page.close();
  return 'keyboard: played a full game';
}

/** The reminder before ending a turn early, replacing a game, and a damaged save. */
async function smallThings(browser: Browser, url: string) {
  const { page, problems } = await open(browser, url, 7, 1366, 768);
  await page.locator('.end-turn').click();
  await page.getByText('You can still play cards').waitFor();
  assert.equal((await saved(page)).actions.length, 0);
  await page.getByRole('button', { name: 'Keep playing' }).click();
  await page.locator('.end-turn').click();
  await page.getByRole('button', { name: 'End anyway' }).click();
  assert.equal(current(await saved(page)).turn, 2);
  await page.locator('.summary').waitFor();

  await page.getByRole('button', { name: 'New game' }).click();
  await page.getByLabel('Seed').fill('oops');
  assert(await page.getByRole('button', { name: 'Start game' }).isDisabled());
  await page.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(current(await saved(page)).turn, 2);

  await page.evaluate(() => localStorage.setItem('ascension-simulator', '{'));
  await page.reload();
  await page.getByText('could not be loaded').waitFor();
  await page.getByRole('button', { name: 'Start game' }).click();
  await check(page);
  assert.deepEqual(problems, []);
  await page.close();
  return 'small things: reminder, cancel, bad seed, damaged save';
}

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch();
try {
  const url = server.resolvedUrls!.local[0]!;
  const results = await Promise.all([
    playByMouse(browser, url, 'laptop', 11, 1366, 768),
    playByMouse(browser, url, 'phone', 12, 390, 844),
    playByKeyboard(browser, url, 13),
    smallThings(browser, url),
  ]);
  console.log(results.join('\n'));
} finally {
  await browser.close();
  await server.close();
}
