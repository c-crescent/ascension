import { useState } from 'preact/hooks';
import type { OpponentMode } from '../engine/state.ts';
import { HONOR_POOL, HONOR_POOLS } from '../engine/state.ts';
import type { Session } from '../session.ts';
import { deserialize, MAX_SEED, parseSeed, serialize, startSession } from '../session.ts';
import { Game } from './Game.tsx';
import { loadImageSetting, saveImageSetting } from './images.ts';

const SAVE_KEY = 'ascension-simulator';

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

interface NewGameProps {
  /** The settings to suggest: the ones from the last game. */
  mode: OpponentMode;
  honorPool: number;
  onStart: (seed: number, mode: OpponentMode, honorPool: number) => void;
  onCancel?: () => void;
}

function NewGame({ mode, honorPool, onStart, onCancel }: NewGameProps) {
  const [pool, setPool] = useState(honorPool);
  const [text, setText] = useState('');
  const [nemesis, setNemesis] = useState(mode !== 'samael');
  const [hard, setHard] = useState(mode === 'nemesis-hard');
  const seed = parseSeed(text);
  const bad = text.trim() !== '' && seed === null;
  return (
    <form
      class="panel new-game"
      onSubmit={(event) => {
        event.preventDefault();
        if (bad) return;
        onStart(
          seed ?? crypto.getRandomValues(new Uint32Array(1))[0]!,
          !nemesis ? 'samael' : hard ? 'nemesis-hard' : 'nemesis',
          pool,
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
        <button type="submit" class="primary" disabled={bad}>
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

  const update = (next: Session) => {
    setSession(next);
    setSaveFailed(!save(next));
  };
  const start = (seed: number, mode: OpponentMode, honorPool: number) => {
    update(startSession(seed, mode, honorPool));
    setChoosingNew(false);
  };

  if (session === null || choosingNew) {
    return (
      <div class="start">
        <h1>Ascension</h1>
        {loaded.problem && session === null && <p role="alert">{loaded.problem}</p>}
        <NewGame
          mode={session?.mode ?? 'samael'}
          honorPool={session?.honorPool ?? HONOR_POOL}
          onStart={start}
          onCancel={session ? () => setChoosingNew(false) : undefined}
        />
      </div>
    );
  }
  return (
    <>
      {saveFailed && <p role="alert">This browser is not saving your game.</p>}
      <Game
        session={session}
        update={update}
        onNewGame={() => setChoosingNew(true)}
        images={images}
        setImages={(on) => {
          setImages(on);
          saveImageSetting(on);
        }}
      />
    </>
  );
}
