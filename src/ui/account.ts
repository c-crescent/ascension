/**
 * The project owner's login at Supabase, and the way to the private files there. The card pictures
 * and the sounds share it: two that each renew the same login would end it for one another.
 */

const PROJECT = 'https://wzmzhcrxffcbsctagooj.supabase.co';
/** Made to be public: it only names the project. What a visitor may read is decided in Supabase. */
const PUBLISHABLE_KEY = 'sb_publishable_qSQErNl4bZmgKrBiFC9YrA_POgDfYeY';
const BUCKET = 'card-images';

const SESSION_KEY = 'ascension-simulator-pictures';
/** Longer than any normal answer, so a sleeping project does not leave the form waiting. */
const PATIENCE = 20_000;

interface Login {
  access: string;
  refresh: string;
  /** In milliseconds since 1970. */
  expires: number;
}

export interface StoredFile {
  name: string;
  /** Changes when the file is replaced. */
  version: string;
}

/** Where downloaded files are kept on this device. */
export interface FileCache {
  get(key: string): Promise<Blob | undefined>;
  put(key: string, file: Blob): Promise<void>;
  /** Forgets every file whose key is not in the list. */
  keepOnly(keys: ReadonlySet<string>): Promise<void>;
}

/** What the account needs from the browser, so tests can stand in for it. */
export interface Connection {
  fetch: typeof fetch;
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  now(): number;
}

export type Problem = 'wrong-login' | 'signed-out' | 'unreachable';

class Refused extends Error {
  status: number;
  constructor(status: number) {
    super(`The picture storage answered ${status}`);
    this.status = status;
  }
}

export class Account {
  private login: Login | null = null;
  private refreshing: Promise<string> | null = null;
  private around: Connection;
  /** Goes up on signing in or out, so that work begun before it stops. */
  round = 0;

  constructor(around: Connection) {
    this.around = around;
  }

  /** Picks up an earlier login. Returns whether there is one. */
  resume(): boolean {
    this.login = this.read<Login>(SESSION_KEY);
    return this.login !== null;
  }

  /** The password is only passed on, never kept. Returns false if something else was done meanwhile. */
  async signIn(email: string, password: string): Promise<boolean> {
    const round = ++this.round;
    const login = await this.askForLogin('password', { email, password });
    if (round !== this.round) return false;
    this.keepLogin(login);
    return true;
  }

  /** Forgets the login here at once. The answer ends it at Supabase too, which may fail without harm. */
  signOut(): () => Promise<void> {
    this.round++;
    const access = this.login?.access;
    this.login = null;
    this.around.storage.removeItem(SESSION_KEY);
    return async () => {
      if (access) await this.request('/auth/v1/logout?scope=local', { method: 'POST' }, access).catch(() => {});
    };
  }

  /** The files in a folder of the bucket, or at its top. Folders are in the list too. */
  async list(folder = ''): Promise<StoredFile[]> {
    const access = await this.access();
    const answer = await this.request(`/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix: folder, limit: 1000, offset: 0, sortBy: { column: 'name', order: 'asc' } }),
    }, access);
    const found = (await answer.json()) as { name: string; updated_at?: string | null; id?: string | null }[];
    return found.map(({ name, updated_at, id }) => ({ name, version: updated_at ?? id ?? '' }));
  }

  /** `path`: the folders, if any, and the name. */
  async download(...path: string[]): Promise<Blob> {
    const access = await this.access();
    const address = `/storage/v1/object/authenticated/${BUCKET}/${path.map(encodeURIComponent).join('/')}`;
    return (await this.request(address, {}, access)).blob();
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

  read<T>(key: string): T | null {
    try {
      return JSON.parse(this.around.storage.getItem(key) ?? 'null') as T | null;
    } catch {
      return null;
    }
  }

  write(key: string, value: unknown): void {
    try {
      this.around.storage.setItem(key, JSON.stringify(value));
    } catch {
      // It then lasts until the page is closed.
    }
  }

  forget(key: string): void {
    this.around.storage.removeItem(key);
  }
}

export const problemOf = (error: unknown): Problem =>
  error instanceof Refused && (error.status === 401 || error.status === 403) ? 'signed-out' : 'unreachable';

/** Whether a login was refused for what was typed, and not for another reason. */
export const isWrongLogin = (error: unknown): boolean =>
  error instanceof Refused && error.status >= 400 && error.status < 500 && error.status !== 429;

/** An address for the browser's cache. Nothing is ever fetched from it. */
export const keyOf = ({ name, version }: StoredFile, kind = 'pictures') =>
  `https://${kind}.invalid/${encodeURIComponent(name)}?${encodeURIComponent(version)}`;

/** The browser's own cache. Without one (an insecure page), files last until the page closes. */
export const browserCache = (cacheName: string): FileCache => ({
  async get(key) {
    return (await (await caches.open(cacheName)).match(key))?.blob();
  },
  async put(key, file) {
    await (await caches.open(cacheName)).put(key, new Response(file));
  },
  async keepOnly(keys) {
    if (keys.size === 0) {
      await caches.delete(cacheName);
      return;
    }
    const cache = await caches.open(cacheName);
    for (const request of await cache.keys()) if (!keys.has(request.url)) await cache.delete(request);
  },
});
