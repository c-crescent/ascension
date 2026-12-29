import type { Account, FileCache, StoredFile } from './account.ts';
import { browserCache, keyOf } from './account.ts';
import type { PictureStore } from './pictureStore.ts';
import type { SoundPlayer } from './sounds.ts';
import { soundPlayer } from './sounds.ts';

/**
 * The project owner's private sound effects, in a folder beside the card pictures. Unlike a
 * picture, a sound that arrives late is of no use, so all of them are downloaded after signing in, unless the
 * sound is off. As with the pictures, everything here may fail, and the game must not notice.
 */

const FOLDER = 'sounds';
const FILES_KEY = 'ascension-simulator-sound-files';
const CACHE_NAME = 'ascension-simulator-sounds';
const AT_ONCE = 6;

/** "draw-2.mp3" is draw-2. Null for files that are not sounds. */
export const soundOfFile = (name: string): string | null => /^([a-z0-9-]+)\.(?:mp3|m4a|wav|ogg)$/i.exec(name)?.[1]?.toLowerCase() ?? null;

type Player = Pick<SoundPlayer, 'add' | 'clear' | 'isOn' | 'subscribe'>;

export class SoundStore {
  /** Sounds in the folder. Null while that is not known. */
  total: number | null = null;
  private files: readonly StoredFile[] = [];
  /** What the player has, by the key of its file. */
  private loaded = new Set<string>();
  private isLoading = false;
  private listeners = new Set<() => void>();
  private account: Account;
  private player: Player;
  private cache: FileCache;

  constructor(account: Account, player: Player, cache: FileCache) {
    this.account = account;
    this.player = player;
    this.cache = cache;
    // Turned on for the first time: now they are needed.
    player.subscribe(() => void this.load());
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** After signing in, or picking up an earlier login. Never throws. */
  async open(): Promise<void> {
    const known = this.account.read<StoredFile[]>(FILES_KEY);
    if (known) this.setFiles(known);
    void this.load();
    await this.update();
  }

  /** Forgets every sound on this device. */
  async close(): Promise<void> {
    this.account.forget(FILES_KEY);
    this.files = [];
    this.loaded.clear();
    this.player.clear();
    this.set(null);
    await this.cache.keepOnly(new Set()).catch(() => {});
  }

  /** Looks for sounds that are new or were replaced. */
  async update(): Promise<void> {
    const { round } = this.account;
    try {
      const files = (await this.account.list(FOLDER)).filter(({ name }) => soundOfFile(name) !== null);
      if (round !== this.account.round) return;
      this.setFiles(files);
      this.account.write(FILES_KEY, files);
      await this.cache.keepOnly(new Set(files.map(key))).catch(() => {});
      await this.load();
    } catch {
      // The pictures have the same problem, and their window says so.
    }
  }

  private setFiles(files: readonly StoredFile[]): void {
    const keys = new Set(files.map(key));
    // One was replaced or removed: start again. Those that stayed are still on this device.
    if ([...this.loaded].some((one) => !keys.has(one))) {
      this.loaded.clear();
      this.player.clear();
    }
    this.files = files;
    this.set(files.length);
  }

  private async load(): Promise<void> {
    if (this.isLoading || !this.player.isOn) return;
    this.isLoading = true;
    const tried = new Set<string>();
    const next = () => this.files.find((file) => !this.loaded.has(key(file)) && !tried.has(key(file)));
    const work = async () => {
      for (let file = next(); file && this.player.isOn; file = next()) {
        tried.add(key(file));
        await this.loadOne(file).catch(() => {}); // Tried again at the next look.
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, work));
    this.isLoading = false;
    if (next()) void this.load(); // Found while the last ones were on their way.
  }

  private async loadOne(file: StoredFile): Promise<void> {
    const { round } = this.account;
    let sound = await this.cache.get(key(file)).catch(() => undefined);
    if (!sound) {
      sound = await this.account.download(FOLDER, file.name);
      if (round !== this.account.round) return;
      await this.cache.put(key(file), sound).catch(() => {});
      // Signed out in the meantime: leave nothing behind.
      if (round !== this.account.round) return void (await this.cache.keepOnly(new Set()).catch(() => {}));
    }
    if (round !== this.account.round || !this.files.some((one) => key(one) === key(file))) return;
    this.loaded.add(key(file));
    this.player.add(soundOfFile(file.name)!, sound);
  }

  private set(total: number | null): void {
    this.total = total;
    for (const listener of [...this.listeners]) listener();
  }
}

const key = (file: StoredFile) => keyOf(file, 'sounds');

/** Sounds that come and go with the login of the pictures. */
export function browserSounds(pictures: PictureStore): SoundStore {
  const store = new SoundStore(pictures.account, soundPlayer, browserCache(CACHE_NAME));
  let { signedIn } = pictures.status;
  pictures.subscribe(() => {
    if (signedIn === pictures.status.signedIn) return;
    signedIn = pictures.status.signedIn;
    void (signedIn ? store.open() : store.close());
  });
  return store;
}
