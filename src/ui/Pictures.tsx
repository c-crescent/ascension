import { createContext } from 'preact';
import type { Ref } from 'preact';
import { useContext, useEffect, useState } from 'preact/hooks';
import { CARDS } from '../data/cards.generated.ts';
import { setNames } from '../data/sets.ts';
import type { CardDef } from '../data/types.ts';
import { pictureNames } from './images.ts';
import type { Problem } from './account.ts';
import type { PictureStatus, PictureStore } from './pictureStore.ts';
import { browserPictures } from './pictureStore.ts';
import type { SoundStore } from './soundStore.ts';
import { browserSounds } from './soundStore.ts';

/** What the owner's login gives. */
export interface Private {
  pictures: PictureStore;
  sounds: SoundStore;
}

const lookAgain = ({ pictures, sounds }: Private) => void Promise.all([pictures.update(), sounds.update()]);

function open(): Private | null {
  try {
    const pictures = browserPictures();
    const store = { pictures, sounds: browserSounds(pictures) };
    void pictures.start();
    addEventListener('online', () => pictures.status.signedIn && lookAgain(store));
    return store;
  } catch {
    return null; // The browser keeps nothing for this page, so there is no way to stay signed in.
  }
}

export const PrivateContext = createContext<Private | null>(null);
export const usePrivate = (): Private | null => useState(open)[0];

const NONE: PictureStatus = { signedIn: false, total: 0, busy: false, problem: null };

export function usePictureStatus(store: PictureStore | null): PictureStatus {
  const [status, setStatus] = useState(store?.status ?? NONE);
  useEffect(() => {
    if (store === null) return;
    setStatus(store.status);
    return store.subscribe(() => setStatus(store.status));
  }, [store]);
  return status;
}

/** How many private sounds there are. Null while that is not known, or without a login. */
export function useSoundCount(store: SoundStore | null): number | null {
  const [total, setTotal] = useState(store?.total ?? null);
  useEffect(() => {
    if (store === null) return;
    setTotal(store.total);
    return store.subscribe(() => setTotal(store.total));
  }, [store]);
  return total;
}

/** The private picture of a card, if this player has it. */
export function usePicture(card: CardDef): string | undefined {
  const store = useContext(PrivateContext)?.pictures ?? null;
  /** The best one there is. What is in the storage may only be known later, or change. */
  const best = () => {
    const names = pictureNames(card);
    return names.find((name) => store?.has(name)) ?? names[0]!;
  };
  const [name, setName] = useState(best);
  const [url, setUrl] = useState(store?.url(name));
  useEffect(() => {
    if (store === null) return;
    const look = () => {
      setName(best());
      setUrl(store.url(best()));
    };
    look();
    return store.subscribe(look);
  }, [store, card]);
  useEffect(() => store?.want(name), [store, name]);
  return url;
}

const PROBLEMS: Readonly<Record<Problem, string>> = {
  'wrong-login': 'Wrong email or password.',
  'signed-out': 'You were signed out. Sign out here and in again to get new files.',
  unreachable: 'The private storage cannot be reached. It may be paused, or you may be offline.',
};

export function PicturesDialog({ dialog }: { dialog: Ref<HTMLDialogElement> }) {
  const all = useContext(PrivateContext);
  const store = all?.pictures ?? null;
  const sounds = useSoundCount(all?.sounds ?? null);
  const { signedIn, total, busy, problem } = usePictureStatus(store);
  const missing = signedIn && !busy && store && total > 0 ? CARDS.filter((card) => !pictureNames(card).some((name) => store.has(name))) : [];
  const signIn = async (form: HTMLFormElement) => {
    const data = new FormData(form);
    const worked = await store?.signIn(String(data.get('email')).trim(), String(data.get('password')));
    if (worked) form.reset();
  };
  return (
    <dialog
      ref={dialog}
      class="pictures"
      aria-label="Pictures and sounds"
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      <h2>Pictures and sounds</h2>
      {store === null ? (
        <p>This browser does not let the game remember a sign-in.</p>
      ) : signedIn ? (
        <>
          <p role="status">
            {total > 0
              ? `Signed in. ${total} pictures found. Each is downloaded the first time you see its card, and then kept on this device.`
              : busy ? 'Looking for pictures…' : 'Signed in, but no pictures were found.'}
          </p>
          {sounds !== null && <p>{sounds > 0 ? `${sounds} sounds found. They are all downloaded, unless Sound or Animations is Off.` : 'No sounds were found.'}</p>}
          {missing.length > 0 && (
            <details>
              <summary>{missing.length} cards have no private picture</summary>
              <p class="hint">{missing.map(({ name, set }) => (set === 'eternal' ? `${name} (${setNames([set])})` : name)).join(', ')}</p>
            </details>
          )}
          <div class="buttons">
            <button type="button" disabled={busy} onClick={() => lookAgain(all!)}>
              Check for new files
            </button>
            <button type="button" onClick={() => void store.signOut()}>
              Sign out
            </button>
          </div>
        </>
      ) : (
        <form
          class="sign-in"
          onSubmit={(event) => {
            event.preventDefault();
            void signIn(event.currentTarget);
          }}
        >
          <p class="hint">For the owner of the private pictures and sounds. The game needs no account.</p>
          <label>
            Email
            <input type="email" name="email" autoComplete="username" required />
          </label>
          <label>
            Password
            <input type="password" name="password" autoComplete="current-password" required />
          </label>
          <div class="buttons">
            <button type="submit" class="primary" disabled={busy}>
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </div>
        </form>
      )}
      {problem && <p role="alert">{PROBLEMS[problem]}</p>}
      <form method="dialog">
        <button type="submit">Close</button>
      </form>
    </dialog>
  );
}
