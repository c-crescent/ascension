import { describe, expect, it } from 'vitest';
import type { FileCache } from '../src/ui/account.ts';
import { Account } from '../src/ui/account.ts';
import { soundOfFile, SoundStore } from '../src/ui/soundStore.ts';
import { SoundPlayer } from '../src/ui/sounds.ts';

const settle = () => new Promise((done) => setTimeout(done, 5));
const file = (seconds: number) => new Blob([String(seconds)]);

/** A stand-in for the browser's sound. A file is just its length in seconds. */
function pretend(kept = new Map<string, string>()) {
  const world = { time: 0, log: [] as string[], state: 'running', opened: 0 };
  const param = () => ({ value: 1, setValueAtTime: () => {}, linearRampToValueAtTime: () => {} });
  const node = () => ({ connect: () => {}, disconnect: () => {} });
  const context = {
    get state() { return world.state; },
    get currentTime() { return world.time / 1000; },
    destination: node(),
    resume: async () => void (world.state = 'running'),
    createGain: () => ({ ...node(), gain: param() }),
    createDynamicsCompressor: () => ({ ...node(), threshold: param(), ratio: param(), attack: param() }),
    createBufferSource: () => {
      const source = {
        ...node(), buffer: null as { duration: number } | null, playbackRate: param(), onended: null,
        start: (at: number) => world.log.push(`${source.buffer!.duration} at ${Math.round(at * 1000)}`),
        stop: (at?: number) => world.log.push(`${source.buffer!.duration} ${at === undefined ? 'dropped' : 'fades'}`),
      };
      return source;
    },
  };
  const player = new SoundPlayer({
    storage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) },
    open: () => (world.opened++, context as unknown as AudioContext),
    decode: async (bytes) => ({ duration: Number(new TextDecoder().decode(bytes)) }) as AudioBuffer,
    now: () => world.time,
    random: () => 0.5,
  });
  const log = async () => (await settle(), world.log.splice(0));
  return { world, player, log, kept };
}

describe('the sound player', () => {
  it('opens the sound only at a click, and only if there is something to play', async () => {
    const { world, player, log } = pretend();
    player.wake();
    expect(world.opened).toBe(0);
    player.add('draw', file(0.4));
    player.play([{ name: 'draw', at: 0 }]);
    expect(await log()).toEqual([]);
    player.wake();
    player.wake();
    expect(world.opened).toBe(1);
    player.play([{ name: 'draw', at: 100 }, { name: 'fate', at: 0 }]);
    expect(await log()).toEqual(['0.4 at 100']);
  });

  it('wakes up again after a call, and leaves out what would be too late', async () => {
    const { world, player, log } = pretend();
    player.add('draw', file(0.4));
    player.wake();
    world.state = 'interrupted';
    player.play([{ name: 'draw', at: 0 }, { name: 'draw', at: 900 }]);
    world.time = 400; // It took that long to come back.
    expect(await log()).toEqual(['0.4 at 900']);
    expect(world.state).toBe('running');
  });

  it('takes turns between the versions of a sound', async () => {
    const { player, log } = pretend();
    player.add('draw', file(1));
    player.add('draw-2', file(2));
    player.wake();
    player.play([0, 1, 2].map((at) => ({ name: 'draw', at })));
    expect((await log()).toSorted()).toEqual(['1 at 0', '1 at 2', '2 at 1']);
  });

  it('drops what is waiting when the player skips, fades what is long, and still tells who won', async () => {
    const { world, player, log } = pretend();
    for (const [name, length] of [['play-card', 0.2], ['fate', 2.4], ['draw', 0.4], ['win', 3]] as const) player.add(name, file(length));
    player.wake();
    player.play([{ name: 'play-card', at: 0 }, { name: 'fate', at: 0 }, { name: 'draw', at: 500 }, { name: 'win', at: 900, keep: true }]);
    await log();
    world.time = 100;
    player.skip();
    expect(await log()).toEqual(['2.4 fades', '0.4 dropped', '3 dropped', '3 at 100']);
  });

  it('is silent after Undo, even for sounds that were still being prepared', async () => {
    const { player, log } = pretend();
    player.add('win', file(3));
    player.wake();
    player.play([{ name: 'win', at: 0, keep: true }]);
    player.silence();
    expect(await log()).toEqual([]);
  });

  it('lets a Monster stop the one before', async () => {
    const { world, player, log } = pretend();
    player.add('defeat-mephit', file(4));
    player.add('defeat-nemesis', file(3));
    player.wake();
    player.play([{ name: 'defeat-mephit', at: 0 }]);
    await log();
    world.time = 300;
    player.play([{ name: 'defeat-nemesis', at: 0 }]);
    expect(await log()).toEqual(['4 fades', '3 at 300']);
  });

  it('remembers the volume, also the one M goes back to, and is silent without animations', async () => {
    const { player, log, kept } = pretend();
    expect(player.level).toBe('Normal');
    player.setLevel('Loud');
    player.toggle();
    const again = pretend(kept).player;
    expect(again.level).toBe('Off');
    again.toggle();
    expect(again.level).toBe('Loud');
    again.setMotion(false);
    again.toggle();
    expect([again.level, again.isOn]).toEqual(['Loud', false]);
    player.add('draw', file(1));
    player.setMotion(false);
    player.setLevel('Loud');
    player.wake();
    player.play([{ name: 'draw', at: 0 }]);
    expect(await log()).toEqual([]);
  });
});

describe('private sounds', () => {
  function storage() {
    const world = { files: ['draw.mp3', 'draw-2.mp3', 'notes.txt'].map((name) => ({ name, updated_at: '1' })), requests: [] as string[], broken: '' };
    const kept = new Map<string, string>();
    const sounds = new Map<string, Blob>();
    const fetch = async (address: string | URL | Request, options: RequestInit = {}) => {
      const { pathname } = new URL(String(address));
      world.requests.push(pathname.split('/').slice(-2).join('/'));
      if (pathname.endsWith('/token')) return Response.json({ access_token: 'access', refresh_token: 'refresh', expires_in: 3600 });
      if (pathname.includes('/list/')) {
        expect(JSON.parse(String(options.body))).toMatchObject({ prefix: 'sounds' });
        return Response.json(world.files);
      }
      return world.broken && pathname.endsWith(world.broken) ? new Response('', { status: 500 }) : new Response('1');
    };
    const cache: FileCache = {
      get: async (key) => sounds.get(key),
      put: async (key, sound) => void sounds.set(key, sound),
      keepOnly: async (keys) => sounds.forEach((_sound, key) => keys.has(key) || sounds.delete(key)),
    };
    const around = {
      fetch: fetch as typeof globalThis.fetch,
      storage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => void kept.set(key, value), removeItem: (key: string) => void kept.delete(key) },
      now: () => 0,
    };
    const account = new Account(around);
    const { player } = pretend();
    const added: string[] = [];
    const add = player.add.bind(player);
    player.add = (name, content) => (added.push(name), add(name, content));
    return { world, kept, sounds, account, player, added, store: new SoundStore(account, player, cache) };
  }

  it('are files with the name of a moment', () => {
    expect(['draw-2.mp3', 'Fate.MP3', 'draw.txt', 'sounds'].map(soundOfFile)).toEqual(['draw-2', 'fate', null, null]);
  });

  it('are all downloaded after signing in, once per device', async () => {
    const { world, account, added, store } = storage();
    await account.signIn('someone@example.com', 'right');
    await store.open();
    await settle();
    expect(added.toSorted()).toEqual(['draw', 'draw-2']);
    expect(store.total).toBe(2);
    expect(world.requests.filter((path) => path.startsWith('sounds/')).toSorted()).toEqual(['sounds/draw-2.mp3', 'sounds/draw.mp3']);
    await store.update();
    expect(added).toHaveLength(2);
  });

  it('wait until the sound is turned on', async () => {
    const { account, player, added, store } = storage();
    player.setLevel('Off');
    await account.signIn('someone@example.com', 'right');
    await store.open();
    expect([added, store.total]).toEqual([[], 2]);
    player.setLevel('Quiet');
    await settle();
    expect(added).toHaveLength(2);
  });

  it('are fetched again when replaced, and one that fails does not stop the others', async () => {
    const { world, account, sounds, added, store } = storage();
    world.broken = 'draw.mp3';
    await account.signIn('someone@example.com', 'right');
    await store.open();
    await settle();
    expect(added).toEqual(['draw-2']);
    world.broken = '';
    world.files = [{ name: 'draw.mp3', updated_at: '2' }];
    await store.update();
    await settle();
    expect(added).toEqual(['draw-2', 'draw']);
    expect(sounds.size).toBe(1);
  });

  it('are removed on signing out, even those still on their way', async () => {
    const { account, kept, sounds, store } = storage();
    await account.signIn('someone@example.com', 'right');
    const opening = store.open();
    await account.signOut()();
    await store.close();
    await opening;
    await settle();
    expect([sounds.size, store.total]).toEqual([0, null]);
    expect([...kept.keys()]).toEqual([]);
  });
});
