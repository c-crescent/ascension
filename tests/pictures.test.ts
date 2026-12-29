import { describe, expect, it } from 'vitest';
import type { FileCache } from '../src/ui/account.ts';
import type { Surroundings } from '../src/ui/pictureStore.ts';
import { cardOfFile, PictureStore } from '../src/ui/pictureStore.ts';

/** A stand-in for Supabase and the browser. Nothing here reaches the internet. */
function pretend() {
  const kept = new Map<string, string>();
  const pictures = new Map<string, Blob>();
  const world = {
    kept,
    pictures,
    requests: [] as string[],
    files: [
      { name: 'mephit.png', updated_at: '1' },
      { name: 'lunar-stag.PNG', updated_at: '1' },
      { name: 'notes.txt', updated_at: '1' },
      { name: '.emptyFolderPlaceholder', updated_at: '1' },
    ],
    online: true,
    revoked: false,
    time: 0,
  };
  const answer = (body: unknown, status = 200) => new Response(body instanceof Blob ? body : JSON.stringify(body), { status });
  const fetch = async (address: string | URL | Request, options: RequestInit = {}) => {
    const { pathname, search, origin } = new URL(String(address));
    expect(origin).toBe('https://wzmzhcrxffcbsctagooj.supabase.co');
    const headers = options.headers as Record<string, string>;
    expect(headers.apikey).toMatch(/^sb_publishable_/);
    if (!world.online) throw new TypeError('Failed to fetch');
    world.requests.push(pathname.split('/').slice(-1)[0]! + search);
    if (pathname === '/auth/v1/token') {
      const body = JSON.parse(String(options.body)) as Record<string, string>;
      const isRight = search.includes('password') ? body.password === 'right' : !world.revoked;
      return isRight ? answer({ access_token: `access-${world.time}`, refresh_token: 'refresh', expires_in: 3600 }) : answer({}, 400);
    }
    if (headers.Authorization !== `Bearer access-${Math.floor(world.time / 3_600_000) * 3_600_000}`) return answer({}, 403);
    if (pathname.startsWith('/storage/v1/object/list/')) return answer(world.files);
    return answer(new Blob([pathname]));
  };
  const cache: FileCache = {
    get: async (key) => pictures.get(key),
    put: async (key, picture) => void pictures.set(key, picture),
    keepOnly: async (keys) => pictures.forEach((_picture, key) => keys.has(key) || pictures.delete(key)),
  };
  const around: Surroundings = {
    fetch: fetch as typeof globalThis.fetch,
    storage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value), removeItem: (key) => void kept.delete(key) },
    cache,
    now: () => world.time,
    toUrl: (picture) => `blob:${picture.size}`,
  };
  return { ...world, world, open: () => new PictureStore(around) };
}
const settle = () => new Promise((done) => setTimeout(done, 5));

describe('private card pictures', () => {
  it('match files to cards by the name before the dot', () => {
    expect(['mystic.jpg', 'lunar-stag.webp', 'Bazu-Duke-of-Scorn.PNG'].map(cardOfFile)).toEqual(['mystic', 'lunar-stag', 'bazu-duke-of-scorn']);
    expect(['notes.txt', '.emptyFolderPlaceholder', 'mystic'].map(cardOfFile)).toEqual([null, null, null]);
  });

  it('ask nothing of Supabase until someone signs in', async () => {
    const { world, open } = pretend();
    const store = open();
    store.want('mephit');
    await store.start();
    expect([world.requests, store.status.signedIn]).toEqual([[], false]);
  });

  it('are downloaded only when their card is seen, and only once per device', async () => {
    const { world, open } = pretend();
    const store = open();
    store.want('mephit');
    expect(await store.signIn('someone@example.com', 'right')).toBe(true);
    await settle();
    expect(store.url('mephit')).toMatch(/^blob:/);
    expect(store.status).toEqual({ signedIn: true, total: 2, busy: false, problem: null });
    expect([store.has('lunar-stag'), store.url('lunar-stag')]).toEqual([true, undefined]);
    expect(world.requests).toEqual(['token?grant_type=password', 'card-images', 'mephit.png']);

    // Another visit: still signed in, and the picture is already here.
    world.requests.length = 0;
    const again = open();
    again.want('mephit');
    await again.start();
    await settle();
    expect(again.url('mephit')).toMatch(/^blob:/);
    expect(world.requests).toEqual(['card-images']);
  });

  it('never keep the email or password', async () => {
    const { world, open } = pretend();
    await open().signIn('someone@example.com', 'right');
    await settle();
    expect([...world.kept.values()].join()).not.toMatch(/someone|right/);
  });

  it('are fetched again when replaced, and forgotten when removed', async () => {
    const { world, open } = pretend();
    const store = open();
    store.want('mephit');
    store.want('lunar-stag');
    await store.signIn('someone@example.com', 'right');
    await settle();
    world.files = [{ name: 'mephit.png', updated_at: '2' }];
    world.requests.length = 0;
    await store.update();
    await settle();
    expect(world.requests).toEqual(['card-images', 'mephit.png']);
    expect([store.url('mephit') !== undefined, store.url('lunar-stag')]).toEqual([true, undefined]);
    expect(world.pictures.size).toBe(1);
  });

  it('tell a wrong password from a storage that cannot be reached', async () => {
    const { world, open } = pretend();
    const store = open();
    expect(await store.signIn('someone@example.com', 'wrong')).toBe(false);
    expect(store.status).toMatchObject({ signedIn: false, busy: false, problem: 'wrong-login' });
    world.online = false;
    expect(await store.signIn('someone@example.com', 'right')).toBe(false);
    expect(store.status.problem).toBe('unreachable');
  });

  it('still show from this device while Supabase is paused or offline', async () => {
    const { world, open } = pretend();
    const first = open();
    first.want('mephit');
    await first.signIn('someone@example.com', 'right');
    await settle();
    world.online = false;
    const store = open();
    store.want('mephit');
    store.want('lunar-stag');
    await store.start();
    await settle();
    expect([store.url('mephit') !== undefined, store.url('lunar-stag')]).toEqual([true, undefined]);
    expect(store.status).toMatchObject({ signedIn: true, problem: 'unreachable' });
    // Back online, the missing one arrives.
    world.online = true;
    await store.update();
    await settle();
    expect(store.url('lunar-stag')).toBeDefined();
  });

  it('renew the login by themselves, and say so when it was ended', async () => {
    const { world, open } = pretend();
    const store = open();
    await store.signIn('someone@example.com', 'right');
    await settle();
    world.time = 3_600_000;
    world.requests.length = 0;
    store.want('mephit');
    store.want('lunar-stag');
    await settle();
    expect(world.requests.filter((request) => request.startsWith('token'))).toEqual(['token?grant_type=refresh_token']);
    expect(store.url('lunar-stag')).toBeDefined();
    world.time = 7_200_000;
    world.revoked = true;
    await store.update();
    expect(store.status.problem).toBe('signed-out');
    expect(store.url('mephit')).toBeDefined(); // What is here stays.
  });

  it('are all removed on signing out, even one still on its way', async () => {
    const { world, open } = pretend();
    const store = open();
    store.want('mephit');
    await store.signIn('someone@example.com', 'right');
    await settle();
    store.want('lunar-stag');
    await store.signOut();
    await settle();
    expect([store.status.signedIn, store.url('mephit'), store.url('lunar-stag')]).toEqual([false, undefined, undefined]);
    expect([world.pictures.size, world.kept.size]).toEqual([0, 0]);
  });
});
