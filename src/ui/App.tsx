import { useRef, useState } from 'preact/hooks';
import { isPlayable, PACKAGES, packagesOf, setNames, setsOf, SUGGESTED_SETS } from '../data/sets.ts';
import type { SetId } from '../data/types.ts';
import type { OpponentMode } from '../engine/state.ts';
import { HONOR_POOL, HONOR_POOLS } from '../engine/state.ts';
import type { Session } from '../session.ts';
import { deserialize, MAX_SEED, parseSeed, serialize, startSession } from '../session.ts';
import { Game } from './Game.tsx';
import { PicturesContext, PicturesDialog, usePictureStore } from './Pictures.tsx';
import { loadImageSetting, saveImageSetting } from './images.ts';

const SAVE_KEY = 'ascension-simulator';
/** 2: a choice made before 0.4 is not read, so everyone starts from the new suggestion once. */
const SETS_KEY = 'ascension-simulator-sets-2';

/**
 * The sets chosen last time, or the suggested ones for a first game. A choice from before 0.5 may have
 * only a part of a package, and then gets all of it.
 */
function loadSets(): readonly SetId[] {
  try {
    const sets: unknown = JSON.parse(localStorage.getItem(SETS_KEY) ?? 'null');
    return isPlayable(sets) ? setsOf(packagesOf(sets)) : SUGGESTED_SETS;
  } catch {
    return SUGGESTED_SETS;
  }
}

function saveSets(sets: readonly SetId[]): void {
  try {
    localStorage.setItem(SETS_KEY, JSON.stringify(sets));
  } catch {
    // The next game then suggests the usual sets again.
  }
}

type Loaded = { session: Session | null; problem: string | null };

function load(): Loaded {
  try {
    const text = localStorage.getItem(SAVE_KEY);
    if (text === null) return { session: null, problem: null };
    const session = deserialize(text);
    return { session, problem: session ? null : 'Your saved game could not be loaded.' };
  } catch {
    return { session: null, problem: null };
  }
}

function save(session: Session): boolean {
  try {
    localStorage.setItem(SAVE_KEY, serialize(session));
    return true;
  } catch {
    return false;
  }
}

/** In the order of PACKAGES. */
const PACKAGE_NOTES: readonly string[] = [
  'The base game with 65 more cards. Some have a Fate: an effect that happens when they enter the center row.',
  'Events change the rules for a while, Trophies wait in front of you until you use them, and Soul Gems give you a Hero for one turn.',
  'Up to 77 cards. A card that another set also has is not added twice: it uses its Eternal version.',
];

interface NewGameProps {
  /** The settings to suggest: the ones from the last game. */
  mode: OpponentMode;
  honorPool: number;
  onStart: (seed: number, mode: OpponentMode, honorPool: number, sets: readonly SetId[]) => void;
  onCancel?: () => void;
}

function NewGame({ mode, honorPool, onStart, onCancel }: NewGameProps) {
  const [pool, setPool] = useState(honorPool);
  const [sets, setSets] = useState(loadSets);
  const [text, setText] = useState('');
  const [nemesis, setNemesis] = useState(mode !== 'samael');
  const [hard, setHard] = useState(mode === 'nemesis-hard');
  const packages = packagesOf(sets);
  const seed = parseSeed(text);
  const bad = text.trim() !== '' && seed === null;
  return (
    <form
      class="panel new-game"
      onSubmit={(event) => {
        event.preventDefault();
        if (bad || packages.length === 0) return;
        onStart(
          seed ?? crypto.getRandomValues(new Uint32Array(1))[0]!,
          !nemesis ? 'samael' : hard ? 'nemesis-hard' : 'nemesis',
          pool,
          sets,
        );
      }}
    >
      <h2>New game</h2>
      <p>Finish with more Honor than your opponent when the Honor Pool runs out.</p>
      <fieldset>
        <legend>Opponent</legend>
        <label class="option">
          <input type="radio" name="opponent" checked={!nemesis} onChange={() => setNemesis(false)} />
          <span>
            <b>Samael</b>
            <small>Official solo rules. Takes the two rightmost cards each turn.</small>
          </span>
        </label>
        <label class="option">
          <input type="radio" name="opponent" checked={nemesis} onChange={() => setNemesis(true)} />
          <span>
            <b>Nemesis</b>
            <small>
              Fan-made variant by mo7189. A new card decides what it does each turn. It can wipe out
              your Constructs.
            </small>
          </span>
        </label>
        {nemesis && (
          <label class="option hard">
            <input
              type="checkbox"
              role="switch"
              checked={hard}
              onChange={(event) => setHard(event.currentTarget.checked)}
            />
            <span>
              <b>Hard mode</b>
              <small>It can also steal your Honor tokens.</small>
            </span>
          </label>
        )}
      </fieldset>
      <fieldset>
        <legend>Card sets</legend>
        {PACKAGES.map((one, index) => (
          <label key={index} class="option">
            <input
              type="checkbox"
              checked={packages.includes(one)}
              onChange={(event) => {
                const { checked } = event.currentTarget;
                setSets(setsOf(PACKAGES.filter((other) => (other === one ? checked : packages.includes(other)))));
              }}
            />
            <span>
              <b>{setNames(one.sets)}</b>
              <small>{PACKAGE_NOTES[index]}</small>
            </span>
          </label>
        ))}
        {packages.length === 0 && <small class="hint" role="status">Choose at least one.</small>}
      </fieldset>
      <fieldset>
        <legend>Honor Pool</legend>
        <div class="sizes">
          {HONOR_POOLS.map((size) => (
            <label key={size}>
              <input type="radio" name="pool" checked={pool === size} onChange={() => setPool(size)} />
              {size}
            </label>
          ))}
        </div>
        <small class="hint">{HONOR_POOL} is the solo rule. Bigger pools make longer, usually easier games.</small>
      </fieldset>
      {onCancel && <p>This replaces your current game.</p>}
      <label>
        Seed (optional)
        <input
          inputMode="numeric"
          placeholder="Random"
          value={text}
          aria-invalid={bad}
          onInput={(event) => setText(event.currentTarget.value)}
        />
      </label>
      <p class="hint">{bad ? `Use a whole number up to ${MAX_SEED}.` : 'The same seed gives the same shuffle.'}</p>
      <div class="buttons">
        <button type="submit" class="primary" disabled={bad || packages.length === 0}>
          Start game
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function App() {
  const [loaded] = useState(load);
  const [session, setSession] = useState(loaded.session);
  const [choosingNew, setChoosingNew] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [images, setImages] = useState(loadImageSetting);
  const pictures = usePictureStore();
  const picturesDialog = useRef<HTMLDialogElement>(null);
  const openPictures = () => picturesDialog.current?.showModal();

  const update = (next: Session) => {
    setSession(next);
    setSaveFailed(!save(next));
  };
  const start = (seed: number, mode: OpponentMode, honorPool: number, sets: readonly SetId[]) => {
    saveSets(sets);
    update(startSession(seed, mode, honorPool, sets));
    setChoosingNew(false);
  };

  if (session === null || choosingNew) {
    return (
      <PicturesContext.Provider value={pictures}>
        <div class="start">
          <h1>Ascension</h1>
          {loaded.problem && session === null && <p role="alert">{loaded.problem}</p>}
          <NewGame
            mode={session?.mode ?? 'samael'}
            honorPool={session?.honorPool ?? HONOR_POOL}
            onStart={start}
            onCancel={session ? () => setChoosingNew(false) : undefined}
          />
          <button type="button" class="quiet" onClick={openPictures}>
            Card pictures
          </button>
        </div>
        <PicturesDialog dialog={picturesDialog} />
      </PicturesContext.Provider>
    );
  }
  return (
    <PicturesContext.Provider value={pictures}>
      {saveFailed && <p role="alert">This browser is not saving your game.</p>}
      <Game
        session={session}
        update={update}
        onNewGame={() => setChoosingNew(true)}
        onPictures={openPictures}
        images={images}
        setImages={(on) => {
          setImages(on);
          saveImageSetting(on);
        }}
      />
      <PicturesDialog dialog={picturesDialog} />
    </PicturesContext.Provider>
  );
}
