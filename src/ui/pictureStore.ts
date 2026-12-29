/**
 * The project owner's private card pictures, kept in Supabase and shown only after signing in.
 * Each is downloaded the first time its card is seen, and then kept on this device.
 * Everything here may fail (no connection, a paused project, a signed-out visitor), and the game
 * must not notice: a card without a picture shows its public scan or its text.
 */

import type { Connection, FileCache, Problem, StoredFile } from './account.ts';
import { Account, browserCache, isWrongLogin, keyOf, problemOf } from './account.ts';

const FILES_KEY = 'ascension-simulator-picture-files';
const CACHE_NAME = 'ascension-simulator-pictures';
const AT_ONCE = 4;

/** What the store needs from the browser, so tests can stand in for it. */
export interface Surroundings extends Connection {
  cache: FileCache;
  /** Makes an address that an <img> can show. */
  toUrl(picture: Blob): string;
}

export interface PictureStatus {
  signedIn: boolean;
  /** Pictures in the bucket. */
  total: number;
  /** Signing in, or looking for new pictures. */
  busy: boolean;
  problem: Problem | null;
}

/** "lunar-stag.png" is the picture of lunar-stag. Null for files that are not pictures. */
export const cardOfFile = (name: string): string | null => /^([a-z0-9-]+)\.(?:png|jpe?g|webp)$/i.exec(name)?.[1]?.toLowerCase() ?? null;

export class PictureStore {
  status: PictureStatus = { signedIn: false, total: 0, busy: false, problem: null };
  /** What is in the bucket, by card. */
  private files = new Map<string, StoredFile>();
  private urls = new Map<string, string>();
  /** Cards on the screen whose picture is not here yet. */
  private wanted = new Set<string>();
  private loading = new Set<string>();
  /** Not tried again until the next look at the bucket. */
  private failed = new Set<string>();
  private listeners = new Set<() => void>();
  private around: Surroundings;
  readonly account: Account;

  constructor(around: Surroundings) {
    this.around = around;
    this.account = new Account(around);
  }

  /** The address of a card's picture, if it is here. */
  url(card: string): string | undefined {
    return this.urls.get(card);
  }

  /** Whether the bucket has a picture of this card. */
  has(card: string): boolean {
    return this.files.has(card);
  }

  /** Asks for a card's picture. Listeners hear when it is here. */
  want(card: string): void {
    if (this.urls.has(card)) return;
    this.wanted.add(card);
    this.loadWanted();
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Picks up an earlier login, then looks for new pictures. Never throws. */
  async start(): Promise<void> {
    if (!this.account.resume()) return;
    this.setFiles(this.account.read<StoredFile[]>(FILES_KEY) ?? []);
    this.set({ signedIn: true, total: this.files.size });
    await this.update();
  }

  /** Returns whether it worked. The password is only passed on, never kept. */
  async signIn(email: string, password: string): Promise<boolean> {
    this.set({ busy: true, problem: null });
    const signingIn = this.account.signIn(email, password);
    const { round } = this.account;
    try {
      if (!(await signingIn)) return false;
    } catch (error) {
      if (round === this.account.round) this.set({ busy: false, problem: isWrongLogin(error) ? 'wrong-login' : 'unreachable' });
      return false;
    }
    this.set({ signedIn: true });
    void this.update();
    return true;
  }

  /** Forgets the login and every picture on this device. */
  async signOut(): Promise<void> {
    const endLogin = this.account.signOut();
    this.account.forget(FILES_KEY);
    for (const card of this.urls.keys()) this.wanted.add(card); // Still on the screen, for the next login.
    this.urls.clear();
    this.files.clear();
    this.set({ signedIn: false, total: 0, busy: false, problem: null });
    await this.around.cache.keepOnly(new Set()).catch(() => {});
    await endLogin();
  }

  /** Looks for pictures that are new or were replaced. */
  async update(): Promise<void> {
    const { round } = this.account;
    this.set({ busy: true, problem: null });
    try {
      const files = await this.list();
      if (round !== this.account.round) return;
      this.setFiles(files);
      this.account.write(FILES_KEY, files);
      this.set({ busy: false, total: files.length });
      await this.around.cache.keepOnly(new Set(files.map((file) => keyOf(file)))).catch(() => {});
    } catch (error) {
      if (round === this.account.round) this.set({ busy: false, problem: problemOf(error) });
    }
  }

  private setFiles(files: readonly StoredFile[]): void {
    const old = this.files;
    this.files = new Map(files.map((file) => [cardOfFile(file.name)!, file]));
    for (const card of [...this.urls.keys()]) {
      const [before, now] = [old.get(card), this.files.get(card)];
      if (before && now && keyOf(before) === keyOf(now)) continue;
      this.urls.delete(card);
      this.wanted.add(card);
    }
    this.failed.clear();
    this.loadWanted();
  }

  private loadWanted(): void {
    for (const card of this.wanted) {
      if (this.loading.size >= AT_ONCE) return;
      const file = this.files.get(card);
      if (!file || this.loading.has(card) || this.failed.has(card)) continue;
      this.loading.add(card);
      void this.load(card, file).finally(() => {
        this.loading.delete(card);
        this.loadWanted();
      });
    }
  }

  /** From this device if it is here, or else from the bucket. */
  private async load(card: string, file: StoredFile): Promise<void> {
    const { round } = this.account;
    try {
      let picture = await this.around.cache.get(keyOf(file)).catch(() => undefined);
      if (!picture) {
        picture = await this.account.download(file.name);
        if (round !== this.account.round) return;
        await this.around.cache.put(keyOf(file), picture).catch(() => {}); // A full device still shows it.
        // Signed out in the meantime: leave nothing behind.
        if (round !== this.account.round) return void (await this.around.cache.keepOnly(new Set()).catch(() => {}));
      }
      if (round !== this.account.round || this.files.get(card) !== file) return; // Replaced meanwhile: loads again.
      this.wanted.delete(card);
      this.urls.set(card, this.around.toUrl(picture));
      this.set({});
    } catch (error) {
      if (round !== this.account.round) return;
      this.failed.add(card);
      this.set({ problem: problemOf(error) });
    }
  }

  private async list(): Promise<StoredFile[]> {
    // One picture per card: the first, if a card has two files.
    const byCard = new Map<string, StoredFile>();
    for (const file of await this.account.list()) {
      const card = cardOfFile(file.name);
      if (card !== null && !byCard.has(card)) byCard.set(card, file);
    }
    return [...byCard.values()];
  }

  private set(changes: Partial<PictureStatus>): void {
    this.status = { ...this.status, ...changes };
    for (const listener of [...this.listeners]) listener();
  }
}

export const browserPictures = (): PictureStore =>
  new PictureStore({
    fetch: (...request) => fetch(...request),
    storage: localStorage,
    cache: browserCache(CACHE_NAME),
    now: () => Date.now(),
    toUrl: (picture) => URL.createObjectURL(picture),
  });
