import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { EFFECTS } from '../cards/effects.ts';
import type { Action } from '../engine/game.ts';
import { legalActions, whyIllegal } from '../engine/game.ts';
import type { LogEntry } from '../engine/log.ts';
import { describeLog } from '../engine/log.ts';
import { runePrice } from '../engine/moves.ts';
import { score } from '../engine/score.ts';
import type { CardId, GameState, Side } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import { capital, MODE_LABELS, opponentName } from '../names.ts';
import type { Session } from '../session.ts';
import { current, perform, playAll, undo } from '../session.ts';
import { Card } from './Card.tsx';
import type { IconName } from './Icon.tsx';
import { Icon } from './Icon.tsx';
import { Preview, PreviewContext, usePreviewState } from './preview.tsx';
import { ImagesOn } from './Scan.tsx';
import { describePrompt, opponentSummary, plural } from './text.ts';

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

/** A pile on the table. Opens a list of its cards by name, never in deck order. */
function Pile({ title, state, cards, name }: {
  title: string;
  state: GameState;
  cards: readonly CardId[];
  name: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const counts = new Map<string, number>();
  for (const card of cards) {
    const { name } = definition(state, card);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return (
    <>
      <button type="button" class={`pile ${name}`} data-pile={name} onClick={() => dialog.current?.showModal()}>
        <b>{cards.length}</b> {title}
      </button>
      <dialog
        ref={dialog}
        aria-label={title}
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      >
        <h2>
          {title} ({cards.length})
        </h2>
        {cards.length === 0 && <p class="hint">Empty</p>}
        <ul>
          {[...counts].sort(([a], [b]) => a.localeCompare(b)).map(([cardName, count]) => (
            <li key={cardName}>
              {cardName}
              {count > 1 && ` ×${count}`}
            </li>
          ))}
        </ul>
        <form method="dialog">
          <button type="submit">Close</button>
        </form>
      </dialog>
    </>
  );
}

function Resource({ icon, label, amount, extra }: {
  icon: IconName;
  label: string;
  amount: number;
  extra?: ComponentChildren;
}) {
  return (
    <span class={`resource ${icon}`}>
      <Icon name={icon} />
      <b data-resource={label}>{amount}</b>
      <span>
        {label}
        {extra && <small>{extra}</small>}
      </span>
    </span>
  );
}

function Totals({ state, side }: { state: GameState; side: Side }) {
  const total = score(state, side);
  const tokens = state.honorTokens[side];
  return (
    <span class="totals">
      {side === 'player' ? 'You' : state.mode === 'samael' ? 'Samael' : 'Nemesis'} <Icon name="honor" />
      <b data-total={side}>{total}</b>{' '}
      <small>
        {plural(tokens, 'token')} + {total - tokens} on cards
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

interface GameProps {
  session: Session;
  update: (session: Session) => void;
  onNewGame: () => void;
  images: boolean;
  setImages: (on: boolean) => void;
}

export function Game({ session, update, onNewGame, images, setImages }: GameProps) {
  const state = current(session);
  const { pending, result } = state;
  const opponent = opponentName(state.mode);
  const [confirming, setConfirming] = useState(false);
  const [showLog, setShowLog] = useState(false);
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
      ?.querySelector<HTMLElement>('.end button, .message button, .hand .live, .live, .end-turn')
      ?.focus();
  }, [state]);

  const act = (action: Action) => update(perform(session, action));
  const prompt = pending && describePrompt(state, pending);
  const summary = opponentSummary(state);
  const reminders = confirming ? forgotten(state) : [];
  // During the opponent's own turn, the marks would point at the wrong cards.
  const showNext = !result && pending?.step.do !== 'breakTie';
  const discardOptions = pending ? pending.options.filter((card) => state.discard.includes(card)) : [];

  /** Props that make a card do the right thing, whether or not a choice is open. */
  const behaviour = (card: CardId, action: Action | null, verb: string) => {
    if (pending) {
      const isOption = pending.options.includes(card);
      return { onClick: isOption ? () => act({ type: 'choose', card }) : null, verb: 'Choose this card' };
    }
    const isLegal = action !== null && whyIllegal(state, action) === null;
    return { onClick: isLegal ? () => act(action) : null, verb };
  };
  const forSale = (card: CardId) => {
    const isMonster = definition(state, card).type === 'monster';
    return {
      ...behaviour(card, { type: isMonster ? 'defeat' : 'acquire', card }, isMonster ? 'Defeat' : 'Acquire'),
      price: isMonster ? undefined : runePrice(state, card),
    };
  };

  /** Free effects happen by themselves. A Construct with a paid effect is clicked to use it. */
  const inPlay = (card: CardId) => {
    const ability = EFFECTS[definition(state, card).id]?.abilities?.[0];
    return behaviour(card, ability ? { type: 'useConstruct', card, ability: 0 } : null, ability?.label ?? '');
  };

  let message: ComponentChildren = null;
  if (prompt) {
    message = (
      <div class="banner">
        <b>{prompt.text}</b>
        {prompt.skip && (
          <button type="button" data-skip onClick={() => act({ type: 'choose', card: null })}>
            {prompt.skip}
          </button>
        )}
        {discardOptions.length > 0 && (
          <div class="from-discard" role="group" aria-label="In your discard pile">
            <p>In your discard pile:</p>
            <div class="cards">
              {discardOptions.map((card) => (
                <Card key={card} cropped card={definition(state, card)} {...behaviour(card, null, '')} />
              ))}
            </div>
          </div>
        )}
      </div>
    );
  } else if (reminders.length > 0) {
    message = (
      <div class="reminder">
        <b>You can still {reminders.join(', ')}.</b>
        <button type="button" onClick={() => setConfirming(false)}>
          Keep playing
        </button>
      </div>
    );
  } else if (summary) {
    message = <p class="summary">{summary}</p>;
  }

  return (
    <ImagesOn.Provider value={images}>
      <PreviewContext.Provider value={controls}>
        <div
          class={pending ? 'game choosing' : 'game'}
          ref={root}
          onKeyDown={() => (usedKeyboard.current = true)}
          onPointerDown={() => (usedKeyboard.current = false)}
        >
          <header class="top">
            <Totals state={state} side="opponent" />
            <Pile
              name="taken"
              title={state.mode === 'samael' ? 'cards taken' : 'cards acquired'}
              state={state}
              cards={state.opponentCards}
            />
            {state.mode !== 'samael' && (
              <Pile name="nemesis-discard" title="discarded" state={state} cards={state.opponentDiscard} />
            )}
            <span class="buttons">
              <label class="switch">
                <input
                  type="checkbox"
                  role="switch"
                  checked={images}
                  onChange={(event) => setImages(event.currentTarget.checked)}
                />
                Card images
              </label>
              <button type="button" aria-expanded={showLog} onClick={() => setShowLog(!showLog)}>
                Log
              </button>
              <button type="button" onClick={onNewGame}>
                New game
              </button>
            </span>
          </header>

          <main>
            <div class="supply">
              <section class="piles cards" aria-label="Always available">
                {Object.entries(state.piles).map(([id, pile]) => {
                  const card = pile.at(-1);
                  return card === undefined ? (
                    <span key={id} class="card cropped empty">
                      None left
                    </span>
                  ) : (
                    <Card
                      key={id}
                      cropped
                      card={definition(state, card)}
                      {...forSale(card)}
                      badge={id === 'cultist' ? null : `${pile.length} left`}
                    />
                  );
                })}
              </section>
              <section class="resources" aria-label="Resources">
                <Resource icon="honor" label="Honor Pool" amount={state.honorPool} extra={`Turn ${state.turn}`} />
                <Resource
                  icon="runes"
                  label="Runes"
                  amount={state.runes}
                  extra={
                    <>
                      {state.mechanaRunes > 0 && `+${state.mechanaRunes} for Mechana Constructs. `}
                      {state.constructDiscount > 0 && `Next Construct costs ${state.constructDiscount} less.`}
                    </>
                  }
                />
                <Resource icon="power" label="Power" amount={state.power} />
              </section>
              <section class="decks" aria-label="Center deck and Void">
                <span class="pile center-deck">
                  <b>{state.centerDeck.length}</b> Center deck
                </span>
                <Pile name="void-pile" title="The Void" state={state} cards={state.void} />
              </section>
            </div>

            <section class="row cards" aria-label="Center row">
              {state.row.map((card, index) =>
                card === null ? (
                  <span key={`empty-${index}`} class="card empty">
                    Empty
                  </span>
                ) : (
                  <Card key={card} card={definition(state, card)} marked={index >= 4 && showNext} {...forSale(card)} />
                ),
              )}
            </section>

            <div class="band">
              <section class="constructs" aria-label="Your Constructs">
                {state.constructs.length === 0 && <p class="hint">No Constructs in play</p>}
                {state.constructs.map((card) => (
                  <Card key={card} cropped card={definition(state, card)} {...inPlay(card)} />
                ))}
              </section>
              <section class="played" aria-label="Played this turn">
                {state.played.length === 0 && <p class="hint">Heroes you play appear here</p>}
                {state.played.map((card) => (
                  <Card key={card} cropped card={definition(state, card)} {...behaviour(card, null, '')} />
                ))}
              </section>
            </div>

            <div class="message" aria-live="polite">
              {message}
            </div>

            <div class="mine">
              <section class="side" aria-label="Your piles">
                <Totals state={state} side="player" />
                <Pile name="deck" title="Your deck" state={state} cards={state.deck} />
                <Pile name="discard" title="Discard pile" state={state} cards={state.discard} />
              </section>
              {result ? (
                <section class="panel end">
                  <h2>{result.winner === 'player' ? 'You win!' : `${capital(opponent)} wins`}</h2>
                  <p>
                    <Totals state={state} side="player" /> <Totals state={state} side="opponent" />
                  </p>
                  {result.player === result.opponent && (
                    <p>You need more Honor than {opponent}, so a tie is a loss.</p>
                  )}
                  <p class="hint">
                    Seed {session.seed}, {MODE_LABELS[session.mode]}
                  </p>
                  <button type="button" class="primary" onClick={onNewGame}>
                    Play again
                  </button>
                </section>
              ) : (
                <section class="hand" aria-label="Your hand">
                  {state.hand.length === 0 && <p class="hint">Your hand is empty</p>}
                  {state.hand.map((card) => (
                    <Card key={card} card={definition(state, card)} {...behaviour(card, { type: 'playCard', card }, 'Play')} />
                  ))}
                </section>
              )}
              <section class="actions" aria-label="Turn">
                {state.extraTurns > 0 && <p>Extra turn next</p>}
                <button
                  type="button"
                  data-undo
                  disabled={session.actions.length === 0}
                  onClick={() => update(undo(session))}
                >
                  Undo
                </button>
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
                  onClick={() => (!confirming && forgotten(state).length > 0 ? setConfirming(true) : act({ type: 'endTurn' }))}
                >
                  {confirming ? 'End anyway' : 'End turn'}
                </button>
              </section>
            </div>
          </main>

          {showLog && (
            <aside>
              <button type="button" onClick={() => setShowLog(false)}>
                Close log
              </button>
              <Log state={state} />
            </aside>
          )}
          <Preview shown={shown} />
        </div>
      </PreviewContext.Provider>
    </ImagesOn.Provider>
  );
}
