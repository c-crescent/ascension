import type { ComponentChildren } from 'preact';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { EFFECTS } from '../cards/effects.ts';
import type { Action } from '../engine/game.ts';
import { legalActions, whyIllegal } from '../engine/game.ts';
import { score } from '../engine/score.ts';
import type { LogEntry } from '../engine/log.ts';
import { describeLog } from '../engine/log.ts';
import { runePrice } from '../engine/moves.ts';
import type { CardId, GameState, OpponentMode, Side } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import { capital, MODE_LABELS, opponentName } from '../names.ts';
import type { Session } from '../session.ts';
import {
  current,
  deserialize,
  MAX_SEED,
  parseSeed,
  perform,
  playAll,
  serialize,
  startSession,
  undo,
} from '../session.ts';
import { Card } from './Card.tsx';
import { loadImageSetting, saveImageSetting } from './images.ts';
import { Preview, PreviewContext, usePreview, usePreviewState } from './preview.tsx';
import { describePrompt, opponentSummary, plural } from './text.ts';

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
  /** The opponent to suggest: the one from the last game. */
  mode: OpponentMode;
  onStart: (seed: number, mode: OpponentMode) => void;
  onCancel?: () => void;
}

function NewGame({ mode, onStart, onCancel }: NewGameProps) {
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
        );
      }}
    >
      <h2>New game</h2>
      <p>Finish with more Honor than your opponent when the Honor Pool of 50 runs out.</p>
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

/** A closed list of cards by name. Never shows the order of a deck. */
function Pile({ title, state, cards }: { title: string; state: GameState; cards: readonly CardId[] }) {
  const counts = new Map<string, number>();
  for (const card of cards) {
    const { name } = definition(state, card);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return (
    <details>
      <summary>
        {title} <b>{cards.length}</b>
      </summary>
      {cards.length === 0 ? (
        <p class="hint">Empty</p>
      ) : (
        <ul>
          {[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([name, count]) => (
            <li key={name}>
              {name}
              {count > 1 && ` ×${count}`}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

function logClass(entry: LogEntry): string {
  if (entry.type === 'turn') return 'turn';
  if ('side' in entry) return entry.side;
  return ['nemesisDiscard', 'trigger', 'lose', 'steal'].includes(entry.type) ? 'opponent' : '';
}

function Log({ state }: { state: GameState }) {
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [state]);
  return (
    <ol class="log" ref={list} tabIndex={0} aria-label="Game log">
      {state.log.map((entry, index) => (
        <li key={index} class={logClass(entry)}>
          {describeLog(state, entry)}
        </li>
      ))}
    </ol>
  );
}

function Zone({ title, name, extra, children }: {
  title: string;
  name: string;
  extra?: ComponentChildren;
  children: ComponentChildren;
}) {
  return (
    <section class={`zone ${name}`} aria-label={title}>
      <h2>
        {title} {extra}
      </h2>
      <div class="cards">{children}</div>
    </section>
  );
}

function Totals({ state, side }: { state: GameState; side: Side }) {
  const total = score(state, side);
  const tokens = state.honorTokens[side];
  return (
    <span class="totals">
      {side === 'player' ? 'You' : state.mode === 'samael' ? 'Samael' : 'Nemesis'} <b data-total={side}>{total}</b>{' '}
      <small>
        ({plural(tokens, 'token')} + {total - tokens} on cards)
      </small>
    </span>
  );
}

/** Moves worth a reminder before ending the turn. Tablet is left out: saving it is normal. */
function forgotten(state: GameState): string[] {
  const legal = legalActions(state);
  const reminders: string[] = [];
  if (legal.some((action) => action.type === 'playCard')) reminders.push('play cards');
  if (
    legal.some(
      (action) =>
        action.type === 'useConstruct' && definition(state, action.card).id !== 'tablet-of-times-dawn',
    )
  ) {
    reminders.push('use a Construct');
  }
  if (legal.some((action) => action.type === 'acquire')) reminders.push('acquire a card');
  if (legal.some((action) => action.type === 'defeat')) reminders.push('defeat a Monster');
  return reminders;
}

function ConstructInPlay({ state, card, act }: { state: GameState; card: CardId; act: (action: Action) => void }) {
  const def = definition(state, card);
  const preview = usePreview(def, null);
  const imagesOn = useContext(PreviewContext) !== null;
  const abilities = EFFECTS[def.id]?.abilities;
  return (
    <article class={`construct ${def.faction}`} title={imagesOn ? undefined : def.text} {...preview}>
      <h3>{def.name}</h3>
      {abilities?.map((ability, index) => {
        const action: Action = { type: 'useConstruct', card, ability: index };
        const reason = whyIllegal(state, action);
        return (
          <button
            type="button"
            key={index}
            class={reason === null ? 'ability live' : 'ability'}
            aria-disabled={reason !== null}
            title={reason === null ? undefined : capital(reason)}
            onClick={() => reason === null && act(action)}
          >
            {ability.label}
            {state.used.includes(`${card}:${index}`) && ' (used)'}
          </button>
        );
      }) ?? <p>{def.text}</p>}
    </article>
  );
}

interface GameProps {
  images: boolean;
  setImages: (on: boolean) => void;
  session: Session;
  update: (session: Session) => void;
  onNewGame: () => void;
}

function Game({ session, update, onNewGame, images, setImages }: GameProps) {
  const state = current(session);
  const { pending, result } = state;
  const opponent = opponentName(state.mode);
  // During the opponent's own turn, the marks would point at the wrong cards.
  const showNext = !result && pending?.step.do !== 'breakTie';
  const [confirming, setConfirming] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const usedKeyboard = useRef(false);
  const { shown, controls } = usePreviewState();

  // A card that leaves play takes the keyboard focus with it, so move the focus on.
  // This runs before the screen is painted, so a quick key press cannot miss it.
  useLayoutEffect(() => {
    setConfirming(false);
    controls.hide(); // The card it belongs to may have moved.
    if (state.result) window.scrollTo(0, 0);
    if (!usedKeyboard.current || document.activeElement !== document.body) return;
    root.current
      ?.querySelector<HTMLElement>('.end button, .banner button, .hand .live, .live, .end-turn')
      ?.focus();
  }, [state]);

  const act = (action: Action) => update(perform(session, action));
  const prompt = pending && describePrompt(state, pending);
  const summary = opponentSummary(state);
  const reminders = confirming ? forgotten(state) : [];

  /** Props that make a card do the right thing, whether or not a choice is open. */
  const behaviour = (card: CardId, action: Action | null, verb: string) => {
    if (pending) {
      const isOption = pending.options.includes(card);
      return {
        onClick: isOption ? () => act({ type: 'choose', card }) : null,
        verb: 'Choose this card',
        note: null,
      };
    }
    const reason = action === null ? null : whyIllegal(state, action);
    return {
      onClick: action !== null && reason === null ? () => act(action) : null,
      verb,
      note: reason === null || result ? null : capital(reason),
    };
  };
  const forSale = (card: CardId) => {
    const isMonster = definition(state, card).type === 'monster';
    return {
      ...behaviour(card, { type: isMonster ? 'defeat' : 'acquire', card }, isMonster ? 'Defeat' : 'Acquire'),
      price: isMonster ? undefined : runePrice(state, card),
    };
  };
  const discardOptions = pending ? pending.options.filter((card) => state.discard.includes(card)) : [];

  return (
    <PreviewContext.Provider value={images ? controls : null}>
      <div
        class={pending ? 'game choosing' : 'game'}
        ref={root}
        onKeyDown={() => (usedKeyboard.current = true)}
        onPointerDown={() => (usedKeyboard.current = false)}
      >
        <header class="top">
          <span>
            Turn <b>{state.turn}</b>
          </span>
          <span>
            Honor Pool <b data-pool>{state.honorPool}</b>
          </span>
          <Totals state={state} side="player" />
          <Totals state={state} side="opponent" />
          <span class="buttons">
            <label class="switch">
              <input
                type="checkbox"
                role="switch"
                checked={images}
                onChange={(event) => {
                  controls.hide();
                  setImages(event.currentTarget.checked);
                }}
              />
              Card images
            </label>
            <button type="button" data-undo disabled={session.actions.length === 0} onClick={() => update(undo(session))}>
              Undo
            </button>
            <button type="button" onClick={onNewGame}>
              New game
            </button>
          </span>
        </header>

        <main>
          <div class="messages" aria-live="polite">
            {result && (
              <section class="panel end">
                <h2>{result.winner === 'player' ? 'You win!' : `${capital(opponent)} wins`}</h2>
                <p>
                  <Totals state={state} side="player" /> <Totals state={state} side="opponent" />
                </p>
                {result.player === result.opponent && <p>You need more Honor than {opponent}, so a tie is a loss.</p>}
                <p class="hint">
                Seed {session.seed}, {MODE_LABELS[session.mode]}
              </p>
                <button type="button" class="primary" onClick={onNewGame}>
                  Play again
                </button>
              </section>
            )}
            {summary && !pending && <p class="summary">{summary}</p>}
            {prompt && (
              <section class="panel banner">
                <p>
                  <b>{prompt.text}</b>
                </p>
                {discardOptions.length > 0 && (
                  <div class="cards" role="group" aria-label="In your discard pile">
                    <span class="hint">In your discard pile:</span>
                    {discardOptions.map((card) => (
                      <Card key={card} compact card={definition(state, card)} {...behaviour(card, null, '')} />
                    ))}
                  </div>
                )}
                {prompt.skip && (
                  <button type="button" data-skip onClick={() => act({ type: 'choose', card: null })}>
                    {prompt.skip}
                  </button>
                )}
              </section>
            )}
          </div>

          <div class="center">
            <Zone title="Center row" name="row" extra={
                showNext && (
                  <small>
                    {capital(opponent)} {state.mode === 'samael' ? 'takes' : 'discards'} the two marked cards next
                  </small>
                )
              }>
              {state.row.map((card, index) =>
                card === null ? (
                  <span key={`empty-${index}`} class="card empty">
                    Empty
                  </span>
                ) : (
                  <Card key={card} card={definition(state, card)} marked={index >= 4 && showNext} {...forSale(card)} />
                ),
              )}
            </Zone>
            <Zone title="Always available" name="piles">
              {Object.entries(state.piles).map(([id, pile]) => {
                const card = pile.at(-1);
                if (card === undefined) {
                  return (
                    <span key={id} class="card compact empty">
                      None left
                    </span>
                  );
                }
                const props = forSale(card);
                return (
                  <Card
                    key={id}
                    compact
                    card={definition(state, card)}
                    {...props}
                    note={id === 'cultist' ? 'Never runs out' : `${pile.length} left`}
                    blocked={props.note}
                  />
                );
              })}
            </Zone>
          </div>

          <div class="mine">
            <Zone title="Your Constructs" name="constructs">
              {state.constructs.length === 0 && <p class="hint">None in play</p>}
              {state.constructs.map((card) => (
                <ConstructInPlay key={card} state={state} card={card} act={act} />
              ))}
            </Zone>
            <Zone title="Played this turn" name="played">
              {state.played.length === 0 && <p class="hint">Nothing yet</p>}
              {state.played.map((card) => (
                <Card key={card} compact card={definition(state, card)} {...behaviour(card, null, '')} />
              ))}
            </Zone>
          </div>

          <Zone title="Your hand" name="hand">
            {state.hand.length === 0 && <p class="hint">Empty</p>}
            {state.hand.map((card) => (
              <Card key={card} card={definition(state, card)} {...behaviour(card, { type: 'playCard', card }, 'Play')} />
            ))}
          </Zone>
        </main>

        <aside>
          <div class="piles-list">
            <Pile title="Your deck" state={state} cards={state.deck} />
            <Pile title="Your discard pile" state={state} cards={state.discard} />
            <Pile title={state.mode === 'samael' ? "Samael's cards" : "The Nemesis's cards"} state={state} cards={state.opponentCards} />
            {state.mode !== 'samael' && (
              <Pile title="The Nemesis's discard pile" state={state} cards={state.opponentDiscard} />
            )}
            <Pile title="The Void" state={state} cards={state.void} />
          </div>
          <Log state={state} />
        </aside>

        <footer class="bottom">
          <span class="runes" data-runes>
            Runes <b>{state.runes}</b>
          </span>
          {state.mechanaRunes > 0 && (
            <span class="runes">
              Mechana Constructs only <b>{state.mechanaRunes}</b>
            </span>
          )}
          <span class="power" data-power>
            Power <b>{state.power}</b>
          </span>
          {state.constructDiscount > 0 && <span>Next Construct costs {state.constructDiscount} less</span>}
          {state.extraTurns > 0 && <span>Extra turn next</span>}
          <span class="buttons">
            {reminders.length > 0 ? (
              <>
                <span role="status">You can still {reminders.join(', ')}.</span>
                <button type="button" onClick={() => setConfirming(false)}>
                  Keep playing
                </button>
                <button type="button" class="primary end-turn" onClick={() => act({ type: 'endTurn' })}>
                  End anyway
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-play-all
                  disabled={pending !== null || result !== null || state.hand.length === 0}
                  onClick={() => update(playAll(session))}
                >
                  Play all
                </button>
                <button
                  type="button"
                  class="primary end-turn"
                  disabled={pending !== null || result !== null}
                  onClick={() => (forgotten(state).length > 0 ? setConfirming(true) : act({ type: 'endTurn' }))}
                >
                  End turn
                </button>
              </>
            )}
          </span>
        </footer>
        <Preview shown={shown} />
      </div>
    </PreviewContext.Provider>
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
  const start = (seed: number, mode: OpponentMode) => {
    update(startSession(seed, mode));
    setChoosingNew(false);
  };

  if (session === null || choosingNew) {
    return (
      <div class="start">
        <h1>Ascension</h1>
        {loaded.problem && session === null && <p role="alert">{loaded.problem}</p>}
        <NewGame mode={session?.mode ?? 'samael'} onStart={start} onCancel={session ? () => setChoosingNew(false) : undefined} />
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
