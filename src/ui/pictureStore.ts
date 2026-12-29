/**
 * The project owner's private card pictures, kept in Supabase and shown only after signing in.
 * Each is downloaded the first time its card is seen, and then kept on this device.
 * Everything here may fail (no connection, a paused project, a signed-out visitor), and the game
 * must not notice: a card without a picture shows its public scan or its text.
 */

const PROJECT = 'https://wzmzhcrxffcbsctagooj.supabase.co';
/** Made to be public: it only names the project. What a visitor may read is decided in Supabase. */
const PUBLISHABLE_KEY = 'sb_publishable_qSQErNl4bZmgKrBiFC9YrA_POgDfYeY';
const BUCKET = 'card-images';

const SESSION_KEY = 'ascension-simulator-pictures';
const FILES_KEY = 'ascension-simulator-picture-files';
const CACHE_NAME = 'ascension-simulator-pictures';
const AT_ONCE = 4;
/** Longer than any normal answer, so a sleeping project does not leave the form waiting. */
const PATIENCE = 20_000;

interface Login {
  access: string;
  refresh: string;
  /** In milliseconds since 1970. */
  expires: number;
}

interface StoredFile {
  name: string;
  /** Changes when the picture is replaced. */
  version: string;
}

/** Where downloaded pictures are kept on this device. */
export interface PictureCache {
  get(key: string): Promise<Blob | undefined>;
  put(key: string, picture: Blob): Promise<void>;
  /** Forgets every picture whose key is not in the list. */
  keepOnly(keys: ReadonlySet<string>): Promise<void>;
}

/** What the store needs from the browser, so tests can stand in for it. */
export interface Surroundings {
  fetch: typeof fetch;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  cache: PictureCache;
  now(): number;
  /** Makes an address that an <img> can show. */
  toUrl(picture: Blob): string;
}

export type Problem = 'wrong-login' | 'signed-out' | 'unreachable';

export interface PictureStatus {
  signedIn: boolean;
  /** Pictures in the bucket. */
  total: number;
  /** Signing in, or looking for new pictures. */
  busy: boolean;
  problem: Problem | null;
}

class Refused extends Error {
  status: number;
  constructor(status: number) {
    super(`The picture storage answered ${status}`);
    this.status = status;
  }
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
  private login: Login | null = null;
  private refreshing: Promise<string> | null = null;
  private around: Surroundings;
  /** Goes up on signing in or out, so that work begun before it stops. */
  private round = 0;

  constructor(around: Surroundings) {
    this.around = around;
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
    this.login = this.read<Login>(SESSION_KEY);
    if (this.login === null) return;
    this.setFiles(this.read<StoredFile[]>(FILES_KEY) ?? []);
    this.set({ signedIn: true, total: this.files.size });
    await this.update();
  }

  /** Returns whether it worked. The password is only passed on, never kept. */
  async signIn(email: string, password: string): Promise<boolean> {
    const round = ++this.round;
    this.set({ busy: true, problem: null });
    try {
      const login = await this.askForLogin('password', { email, password });
      if (round !== this.round) return false;
      this.keepLogin(login);
    } catch (error) {
      if (round !== this.round) return false;
      const isWrong = error instanceof Refused && error.status >= 400 && error.status < 500 && error.status !== 429;
      this.set({ busy: false, problem: isWrong ? 'wrong-login' : 'unreachable' });
      return false;
    }
    this.set({ signedIn: true });
    void this.update();
    return true;
  }

  /** Forgets the login and every picture on this device. */
  async signOut(): Promise<void> {
    this.round++;
    const access = this.login?.access;
    this.login = null;
    this.around.storage.removeItem(SESSION_KEY);
    this.around.storage.removeItem(FILES_KEY);
    for (const card of this.urls.keys()) this.wanted.add(card); // Still on the screen, for the next login.
    this.urls.clear();
    this.files.clear();
    this.set({ signedIn: false, total: 0, busy: false, problem: null });
    await this.around.cache.keepOnly(new Set()).catch(() => {});
    // Ends this login at Supabase too. It does not matter here if that fails.
    if (access) await this.request('/auth/v1/logout?scope=local', { method: 'POST' }, access).catch(() => {});
  }

  /** Looks for pictures that are new or were replaced. */
  async update(): Promise<void> {
    const { round } = this;
    this.set({ busy: true, problem: null });
    try {
      const files = await this.list();
      if (round !== this.round) return;
      this.setFiles(files);
      this.write(FILES_KEY, files);
      this.set({ busy: false, total: files.length });
      await this.around.cache.keepOnly(new Set(files.map(keyOf))).catch(() => {});
    } catch (error) {
      if (round === this.round) this.set({ busy: false, problem: problemOf(error) });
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
    const { round } = this;
    try {
      let picture = await this.around.cache.get(keyOf(file)).catch(() => undefined);
      if (!picture) {
        const access = await this.access();
        const path = `/storage/v1/object/authenticated/${BUCKET}/${encodeURIComponent(file.name)}`;
        picture = await (await this.request(path, {}, access)).blob();
        if (round !== this.round) return;
        await this.around.cache.put(keyOf(file), picture).catch(() => {}); // A full device still shows it.
        // Signed out in the meantime: leave nothing behind.
        if (round !== this.round) return void (await this.around.cache.keepOnly(new Set()).catch(() => {}));
      }
      if (round !== this.round || this.files.get(card) !== file) return; // Replaced meanwhile: loads again.
      this.wanted.delete(card);
      this.urls.set(card, this.around.toUrl(picture));
      this.set({});
    } catch (error) {
      if (round !== this.round) return;
      this.failed.add(card);
      this.set({ problem: problemOf(error) });
    }
  }

  private async list(): Promise<StoredFile[]> {
    const access = await this.access();
    const answer = await this.request(`/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: '', limit: 1000, offset: 0, sortBy: { column: 'name', order: 'asc' } }),
    }, access);
    const found = (await answer.json()) as { name: string; updated_at?: string | null; id?: string | null }[];
    // One picture per card: the first, if a card has two files.
    const byCard = new Map<string, StoredFile>();
    for (const { name, updated_at, id } of found) {
      const card = cardOfFile(name);
      if (card !== null && !byCard.has(card)) byCard.set(card, { name, version: updated_at ?? id ?? '' });
    }
    return [...byCard.values()];
  }

  /** A login that still works, asking for a new one when it is about to run out. */
  private async access(): Promise<string> {
    if (this.login === null) throw new Refused(401);
    if (this.login.expires - 60_000 > this.around.now()) return this.login.access;
    const { round } = this;
    this.refreshing ??= this.askForLogin('refresh_token', { refresh_token: this.login.refresh })
      .then((login) => {
        if (round !== this.round) throw new Refused(401);
        this.keepLogin(login);
        return login.access;
      })
      .catch((error) => {
        // Supabase answers 400 when the login was ended there.
        throw error instanceof Refused && error.status === 400 ? new Refused(401) : error;
      })
      .finally(() => (this.refreshing = null));
    return this.refreshing;
  }

  private async askForLogin(grant: 'password' | 'refresh_token', body: object): Promise<Login> {
    const answer = await this.request(`/auth/v1/token?grant_type=${grant}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = (await answer.json()) as { access_token: string; refresh_token: string; expires_in: number };
    if (!data.access_token || !data.refresh_token) throw new Error('No login in the answer');
    return { access: data.access_token, refresh: data.refresh_token, expires: this.around.now() + data.expires_in * 1000 };
  }

  private async request(path: string, options: RequestInit, access?: string): Promise<Response> {
    const headers: Record<string, string> = { ...(options.headers as Record<string, string>), apikey: PUBLISHABLE_KEY };
    if (access) headers.Authorization = `Bearer ${access}`;
    const answer = await this.around.fetch(PROJECT + path, { ...options, headers, signal: AbortSignal.timeout(PATIENCE) });
    if (!answer.ok) throw new Refused(answer.status);
    return answer;
  }

  private keepLogin(login: Login): void {
    this.login = login;
    this.write(SESSION_KEY, login);
  }

  private read<T>(key: string): T | null {
    try {
      return JSON.parse(this.around.storage.getItem(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  }

  private write(key: string, value: unknown): void {
    try {
      this.around.storage.setItem(key, JSON.stringify(value));
    } catch {
      // It then lasts until the page is closed.
    }
  }

  private set(changes: Partial<PictureStatus>): void {
    this.status = { ...this.status, ...changes };
    for (const listener of [...this.listeners]) listener();
  }
}

const problemOf = (error: unknown): Problem =>
  error instanceof Refused && (error.status === 401 || error.status === 403) ? 'signed-out' : 'unreachable';

/** An address for the browser's cache. Nothing is ever fetched from it. */
const keyOf = ({ name, version }: StoredFile) => `https://pictures.invalid/${encodeURIComponent(name)}?${encodeURIComponent(version)}`;

/** The browser's own cache. Without one (an insecure page), pictures last until the page closes. */
const browserCache: PictureCache = {
  async get(key) {
    return (await (await caches.open(CACHE_NAME)).match(key))?.blob();
  },
  async put(key, picture) {
    await (await caches.open(CACHE_NAME)).put(key, new Response(picture));
  },
  async keepOnly(keys) {
    if (keys.size === 0) {
      await caches.delete(CACHE_NAME);
      return;
    }
    const cache = await caches.open(CACHE_NAME);
    for (const request of await cache.keys()) if (!keys.has(request.url)) await cache.delete(request);
  },
};

export const browserPictures = (): PictureStore =>
  new PictureStore({
    fetch: (...request) => fetch(...request),
    storage: localStorage,
    cache: browserCache,
    now: () => Date.now(),
    toUrl: (picture) => URL.createObjectURL(picture),
  });
