import type { ComponentChildren } from 'preact';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { EFFECTS } from '../cards/effects.ts';
import type { Action } from '../engine/game.ts';
import { legalActions, whyIllegal } from '../engine/game.ts';
import type { LogEntry } from '../engine/log.ts';
import { powerCost, powerPrice, runePrice, trophyOf } from '../engine/moves.ts';
import { score } from '../engine/score.ts';
import { setNames } from '../data/sets.ts';
import type { CardId, GameState, Side } from '../engine/state.ts';
import { definition } from '../engine/state.ts';
import { WISHES } from '../engine/steps.ts';
import { capital, MODE_LABELS, opponentName } from '../names.ts';
import type { Session } from '../session.ts';
import { current, perform, playAll, undo, undoTurn } from '../session.ts';
import { Card } from './Card.tsx';
import type { Place } from './cardMoves.ts';
import { CardText } from './CardText.tsx';
import { Carousel } from './Carousel.tsx';
import { opponentFrames, replayFrames } from './opponentTurn.ts';
import type { Frame } from './opponentTurn.ts';
import { Strip } from './Strip.tsx';
import type { Speed } from './motion.tsx';
import { Count, currentSpeed, finishMotion, listenToFinish, motionOn, prepareMotion, Pulse, scaled, setSpeed, SPEEDS } from './motion.tsx';
import type { IconName } from './Icon.tsx';
import { Icon } from './Icon.tsx';
import { HAS_SCANS } from './images.ts';
import { PicturesContext, usePictureStatus } from './Pictures.tsx';
import { Preview, PreviewContext, usePreview, usePreviewState } from './preview.tsx';
import { ImagesOn, Scan } from './Scan.tsx';
import { Vortex } from './Vortex.tsx';
import { describePrompt, logLines, opponentSummary } from './text.ts';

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
      {logLines(state).map(({ entry, text, count }, index) => (
        <li key={index} class={logClass(entry)}>
          {text}
          {count > 1 && <span class="count"> ×{count}</span>}
        </li>
      ))}
    </ol>
  );
}

/** The newest card of a pile. The one below it shows while the newest is still on its way. */
function TopCard({ state, cards }: { state: GameState; cards: readonly CardId[] }) {
  return (
    <>
      {cards.slice(-2).map((id) => {
        const card = definition(state, id);
        return (
          <span key={id} class={`top-card ${card.faction ?? card.type}`} data-top={id}>
            <span class="face">
              <CardText card={card} />
              <Scan key={card.id} card={card} />
            </span>
          </span>
        );
      })}
    </>
  );
}

/** How a pile looks: a card back, its newest card, or a whirl for cards that are gone. */
function PileFace({ state, cards, place, label, count }: {
  state: GameState;
  cards: readonly CardId[];
  place: Place;
  label: string;
  count?: ComponentChildren | false;
}) {
  const isDeck = place === 'deck' || place === 'centerDeck' || place === 'gemPile';
  const isWhirl = place === 'void' || place === 'opponentCards';
  return (
    <>
      <span class={`art${isWhirl ? ' whirl' : cards.length === 0 ? ' none' : isDeck ? ' card-back' : ''}`} aria-hidden="true">
        {isWhirl ? <Vortex /> : !isDeck && <TopCard state={state} cards={cards} />}
      </span>
      <b>{count || cards.length}</b>
      <span class="label">{label}</span>
    </>
  );
}

/** A pile on the table. Opens a list of its cards by name, never in deck order. */
function Pile({ title, label, state, cards, place }: {
  title: string;
  label: string;
  state: GameState;
  cards: readonly CardId[];
  place: Place;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const counts = new Map<string, number>();
  for (const card of cards) {
    const { name } = definition(state, card);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return (
    <>
      <button type="button" class={`pile ${place}`} data-place={place} onClick={() => dialog.current?.showModal()}>
        <PileFace state={state} cards={cards} place={place} label={label} />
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

/** A pile beside the center deck. Opens its cards as a carousel. */
function OpenPile({ title, label = title, state, cards, place, counts = false }: {
  title: string;
  /** Shorter, where there is little room. */
  label?: string;
  state: GameState;
  cards: readonly CardId[];
  place: Place;
  /** Counts up when it grows. */
  counts?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" class={`pile ${place}`} data-place={place} aria-label={`${title}: ${cards.length}`} onClick={() => setOpen(true)}>
        <PileFace state={state} cards={cards} place={place} label={label} count={counts && <Count value={cards.length} state={state} />} />
      </button>
      {open && <Carousel title={title} state={state} cards={cards} onClose={() => setOpen(false)} />}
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
      <b data-resource={label}>
        <Pulse value={amount} />
      </b>
      <span>
        {label}
        {extra && <small>{extra}</small>}
      </span>
    </span>
  );
}

/** A Monster in the hand gives its cost in Power, which the card itself does not say. */
function playedPower(state: GameState, card: CardId): string | null {
  return definition(state, card).type === 'monster' ? `Gives ${powerCost(state, card)} Power` : null;
}

/** What makes cards cheaper for the rest of this turn. */
function turnNotes(state: GameState): string {
  const { mechanaRunes, constructDiscount, mechanaDiscount, heroDiscount, heroesForHonor, powerDiscount, trophyDiscount } = state;
  return [
    mechanaRunes > 0 && `+${mechanaRunes} for Mechana Constructs.`,
    constructDiscount > 0 && `Next Construct costs ${constructDiscount} less.`,
    mechanaDiscount > 0 && `Next Mechana Construct costs ${mechanaDiscount} less.`,
    heroDiscount > 0 && `Next Hero costs ${heroDiscount} less.`,
    heroesForHonor && 'Center Row Heroes cost their Honor.',
    powerDiscount > 0 && `Next Monster costs ${powerDiscount} less.`,
    trophyDiscount > 0 && `Next Trophy Monster costs ${trophyDiscount} less.`,
  ].filter(Boolean).join(' ');
}

/** The current Event, as a strip of its art. The preview shows the whole card, also after a tap. */
function EventStrip({ state }: { state: GameState }) {
  const { show, hide } = useContext(PreviewContext);
  const card = state.event === null ? null : definition(state, state.event);
  const preview = usePreview(card);
  const left = state.eventPile && <span class="badge">{state.eventPile.length} left</span>;
  if (card === null) return <span class="event-strip none" data-place="event"><span class="event-art">No Event</span>{left}</span>;
  return (
    <button
      type="button"
      class={`event-strip ${card.faction ?? card.type}`}
      data-place="event"
      data-event={card.id}
      aria-label={`Current Event: ${card.name}. ${card.text}`}
      {...preview}
      onClick={(event) => {
        show(card, event.currentTarget, 0);
        addEventListener('pointerdown', hide, { once: true, capture: true });
      }}
    >
      <span class="event-art">
        <span key={state.event} class="event-face" data-top={state.event!}>
          <b>{card.name}</b>
          <Scan key={card.id} card={card} />
        </span>
      </span>
      {left}
    </button>
  );
}

function Totals({ state, side }: { state: GameState; side: Side }) {
  const total = score(state, side);
  const tokens = state.honorTokens[side];
  const number = (value: number) => (side === 'opponent' ? <Count value={value} state={state} /> : <Pulse value={value} />);
  return (
    <span class="totals">
      {side === 'player' ? 'You' : state.mode === 'samael' ? 'Samael' : 'Nemesis'} <Icon name="honor" />
      <b data-total={side}>{number(total)}</b>{' '}
      <small>
        {number(tokens)} {tokens === 1 ? 'token' : 'tokens'} + {number(total - tokens)} on cards
      </small>
    </span>
  );
}

const SHORTCUTS = [
  ['1 – 9', 'Play that card from your Hand, or choose it. Soul Gems come after your cards. Also picks a numbered choice'],
  ['A', 'Play all'],
  ['E or Space', 'End turn (press again to confirm)'],
  ['R', 'Undo. Hold for a second to undo the whole turn'],
  ['S', 'Skip an optional choice'],
  ['L', 'Open or close the log'],
  ['?', 'Show this list'],
] as const;

/** How long to hold Undo for the whole turn, in milliseconds. The button fills up meanwhile. */
const HOLD = 1000;

/** Saving these for a later turn is normal. */
const OFTEN_SAVED = ['tablet-of-times-dawn', 'reclamax', 'autobuilder-5-0', 'cog-maw', 'dream-machine', 'spark-sprayer'];

/** Whether ending the turn now would waste something. */
function hasMovesLeft(state: GameState): boolean {
  return legalActions(state).some(
    (action) =>
      action.type !== 'endTurn' &&
      !(action.type === 'useCard' && state.trophies.includes(action.card)) &&
      !(action.type === 'useConstruct' && OFTEN_SAVED.includes(definition(state, action.card).id)),
  );
}

interface GameProps {
  session: Session;
  update: (session: Session) => void;
  onNewGame: () => void;
  onPictures: () => void;
  images: boolean;
  setImages: (on: boolean) => void;
}

export function Game({ session, update, onNewGame, onPictures, images, setImages }: GameProps) {
  const real = current(session);
  /** The opponent's turn being shown. frames[0] is on screen, for `wait` milliseconds. */
  const [show, setShow] = useState<{ frames: readonly Frame[]; wait: number } | null>(null);
  // Everything below draws this. The real position is already saved, even while a turn is shown.
  const state = show ? show.frames[0]!.state : real;
  const reveal = show?.frames[0]!.reveal;
  const { pending, result } = state;
  const opponent = opponentName(state.mode);
  const [confirming, setConfirming] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const help = useRef<HTMLDialogElement>(null);
  const endButton = useRef<HTMLButtonElement>(null);
  const motionLayer = useRef<HTMLDivElement>(null);
  const startMotion = useRef<(() => void) | null>(null);
  const [speed, showSpeed] = useState(currentSpeed);
  const usedKeyboard = useRef(false);
  const [holding, setHolding] = useState(false);
  const holdTimer = useRef<number | undefined>(undefined);
  /** Letting go after a hold also counts as a click, which must not undo one more move. */
  const wasHeld = useRef(false);
  /** Space was used as a shortcut, so letting go of it must not press the focused button. */
  const spaceTaken = useRef(false);
  const { shown, controls } = usePreviewState();
  const { signedIn } = usePictureStatus(useContext(PicturesContext));

  // A card that leaves play takes the keyboard focus with it, so move the focus on.
  // This runs before the screen is painted, so a quick key press cannot miss it.
  useLayoutEffect(() => {
    setConfirming(false);
    controls.hide(); // The card it belongs to may have moved.
    if (state.result) window.scrollTo(0, 0);
    // A button that was just disabled keeps the focus for a moment, then loses it.
    if (usedKeyboard.current && document.activeElement?.matches('body, :disabled')) {
      root.current
        ?.querySelector<HTMLElement>('.end button, .banner button, .hand .live, .live, .end-turn')
        ?.focus();
    }
    startMotion.current?.();
    startMotion.current = null;
  }, [state]);

  useEffect(listenToFinish, []);

  /** Shows a new position, with the cards moving to it. Undo skips this, so it is instant. */
  const advance = (next: Session, action: Action) => {
    if (show) return skipShow();
    if (next === session) return;
    const frames = motionOn() ? opponentFrames(state, current(next), action) : [{ state: current(next), action, wait: 0 }];
    showFrames(frames, current(next));
    update(next);
  };
  /** Moves the table to the first frame. The rest follow by themselves. */
  const showFrames = (frames: readonly Frame[], end: GameState) => {
    const frame = frames[0];
    let time = 0;
    if (frame?.action) {
      const motion = prepareMotion(root.current!, motionLayer.current!, state, frame.state, frame.action);
      startMotion.current = motion.start;
      time = motion.time;
    }
    // The last movement is like any other: the player can already carry on.
    const isOver = !frame || (frames.length === 1 && frame.state === end);
    setShow(isOver ? null : { frames, wait: time + scaled(frame.wait) });
  };
  const skipShow = () => {
    startMotion.current = null;
    finishMotion();
    setShow(null);
  };
  useEffect(() => {
    if (!show) return;
    const timer = setTimeout(() => showFrames(show.frames.slice(1), real), show.wait);
    return () => clearTimeout(timer);
  }, [show]);
  const act = (action: Action) => advance(perform(session, action), action);
  const playHand = () => advance(playAll(session), { type: 'playCard', card: state.hand[0]! });
  const prompt = pending && describePrompt(state, pending);
  const summary = opponentSummary(state);
  // During the opponent's own turn, the marks would point at the wrong cards.
  const showNext = !show && !result && pending?.step.do !== 'breakTie' && pending?.step.do !== 'saveConstruct';
  const choices = pending?.step.do === 'chooseOne' ? pending.step.choices : [];
  /** Cards to choose from that are not on the table. */
  const isReveal = pending?.step.do === 'takeRevealed';
  const hiddenOptions = [
    ...([['In your Discard Pile', state.discard], [isReveal ? 'Revealed' : 'In the Void', state.void], ['In your Deck', state.deck]] as const)
      .map(([title, zone]) => ({ title, cards: pending?.options.filter((card) => zone.includes(card)) ?? [] })),
    { title: 'On top of your Deck', cards: pending?.step.do === 'chooseOne' && pending.step.about === 'peek' ? [pending.step.card] : [] },
  ]
    .filter(({ cards }) => cards.length > 0);
  /** The card whose Fate is happening, or is asking something. */
  const fateCard = show ? show.frames[0]!.fate : pending?.step.fateOf;

  /** Props that make a card do the right thing, whether or not a choice is open. */
  const behaviour = (card: CardId, action: Action | null, verb: string) => {
    if (show) return { onClick: null, verb, targeted: reveal?.targets.includes(card) };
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
      price: isMonster ? powerPrice(state, card) : runePrice(state, card),
    };
  };

  const canEnd = pending === null && result === null;
  const canPlayAll = canEnd && state.hand.length > 0;
  const undoMove = () => {
    skipShow();
    if (session.actions.length > 0) update(undo(session));
  };
  const stopHolding = () => {
    clearTimeout(holdTimer.current);
    setHolding(false);
  };
  /** Undoes the whole turn if this is not stopped within a second. */
  const startHolding = () => {
    stopHolding();
    wasHeld.current = false;
    if (session.actions.length === 0) return;
    setHolding(true);
    // From the position when the press began: a key press has undone one move by then.
    holdTimer.current = window.setTimeout(() => {
      wasHeld.current = true;
      setHolding(false);
      skipShow();
      update(undoTurn(session));
    }, HOLD);
  };
  /** A key press undoes one move at once, and the rest of the turn if it is held. */
  const undoByKey = () => {
    startHolding();
    undoMove();
  };
  const endTurn = () => {
    if (!confirming && hasMovesLeft(state)) setConfirming(true);
    else act({ type: 'endTurn' });
  };

  const onShortcut = (event: KeyboardEvent) => {
    if (event.repeat) {
      if (event.key === ' ' && spaceTaken.current) event.preventDefault();
      return;
    }
    spaceTaken.current = false;
    stopHolding();
    if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return;
    const key = event.key.toLowerCase();
    if (show) {
      // Any key skips to the end, and does nothing else, except Undo.
      if (key === 'shift') return;
      event.preventDefault();
      spaceTaken.current = key === ' ';
      if (key === 'r') undoByKey();
      else skipShow();
      return;
    }
    if (key === ' ') {
      // While moving around with Tab, Space presses the button that has the focus.
      if (usedKeyboard.current && document.activeElement !== document.body) return;
      event.preventDefault();
      spaceTaken.current = true;
    }
    // By position, because some keyboards need Shift to type a digit.
    const digit = /^(?:Digit|Numpad)([1-9])$/.exec(event.code)?.[1];
    const card = digit === undefined || choices.length > 0 ? undefined : [...state.hand, ...state.gems][Number(digit) - 1];
    if (card !== undefined) behaviour(card, { type: state.gems.includes(card) ? 'useCard' : 'playCard', card }, '').onClick?.();
    else if (digit !== undefined && choices[Number(digit) - 1] && !show) act({ type: 'pick', option: Number(digit) - 1 });
    else if (key === 'a' && canPlayAll) playHand();
    else if (key === 'r') undoByKey();
    else if (key === 's' && prompt?.skip) act({ type: 'choose', card: null });
    else if (key === 'l') setShowLog(!showLog);
    else if (key === 'escape') setShowLog(false);
    else if (key === '?') help.current?.showModal();
    else if ((key === 'e' || key === ' ') && canEnd) {
      endButton.current?.focus(); // Moving on to something else then calls it off.
      endTurn();
    }
  };
  // Before the screen is painted, so a quick key press never acts on the previous position.
  useLayoutEffect(() => {
    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  });

  useEffect(() => {
    const onKeyUp = (event: KeyboardEvent) => {
      stopHolding();
      if (event.key === ' ' && spaceTaken.current) event.preventDefault();
    };
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', stopHolding);
    return () => {
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', stopHolding);
      clearTimeout(holdTimer.current);
    };
  }, []);

  /** Free effects happen by themselves. A Construct with a paid effect is clicked to use it. */
  const inPlay = (card: CardId) => {
    const ability = EFFECTS[definition(state, card).id]?.abilities?.[0];
    return behaviour(card, ability ? { type: 'useConstruct', card, ability: 0 } : null, ability?.label ?? '');
  };

  /** A Trophy is clicked to banish it for its effect. */
  const inFront = (card: CardId) => {
    const trophy = trophyOf(state, card);
    return behaviour(card, { type: 'useCard', card }, trophy ? (trophy.stays ? trophy.label : `Banish it: ${trophy.label}`) : '');
  };
  const trophyNote = (card: CardId) => {
    const { id, trophy } = definition(state, card);
    if (id === 'akam-the-genie') return `Wishes: ${state.wishes[card] ?? WISHES}`;
    if (!trophy) return 'In front of you';
    return trophyOf(state, card) || id === 'fanatic' ? 'Trophy' : 'Ongoing';
  };
  /** Snake Shaman's trade can wait until later in the turn. */
  const canTrade = (card: CardId) => state.traders.includes(card);
  const onTable = (card: CardId) => behaviour(card, canTrade(card) ? { type: 'useCard', card } : null, 'Turn up to 4 Runes into Honor');
  /** Tarik the Trickster can copy that effect without being a played Hero. */
  const played = [...state.played, ...state.traders.filter((card) => !state.played.includes(card))];
  const underNote = (card: CardId) => (state.under[card] ? `${state.under[card].length} under it` : null);
  const hasGems = state.sets.includes('immortal-heroes');
  const hasEvents = state.sets.includes('storm-of-souls');

  let message: ComponentChildren = null;
  if (show && fateCard !== undefined) {
    message = <p class="summary">Fate of {definition(state, fateCard).name}</p>;
  } else if (show && !show.frames.some(({ reveal }) => reveal) && show.frames[0]!.action?.type !== 'endTurn') {
    message = null;
  } else if (show && !pending) {
    message = <p class="summary">{state.mode === 'samael' ? "Samael's" : "The Nemesis'"} turn</p>;
  } else if (prompt) {
    message = (
      <div class="banner">
        <b>{prompt.text}</b>
        {prompt.skip && (
          <button type="button" data-skip onClick={() => act({ type: 'choose', card: null })}>
            {prompt.skip}
          </button>
        )}
        {choices.map(({ label }, option) => (
          <button key={label} type="button" data-pick={option} onClick={() => act({ type: 'pick', option })}>
            {label}
          </button>
        ))}
        {hiddenOptions.length > 0 && (
          <div class="from-discard">
            {hiddenOptions.map(({ title, cards }) => (
              <div key={title} role="group" aria-label={title}>
                <p>{title}:</p>
                <div class="cards">
                  {cards.map((card) => (
                    <Card key={card} choice={card} cropped card={definition(state, card)} {...behaviour(card, null, '')} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  } else if (summary) {
    message = (
      <p class="summary">
        {summary}{' '}
        {speed !== 'Off' && !show && (
          <button type="button" data-replay onClick={() => showFrames(replayFrames(session), real)}>
            Replay
          </button>
        )}
      </p>
    );
  }

  return (
    <ImagesOn.Provider value={images}>
      <PreviewContext.Provider value={controls}>
        <div
          class={`game${pending ? ' choosing' : ''}${speed === 'Off' ? ' calm' : ''}`}
          ref={root}
          onKeyDown={({ key }) => {
            // Shortcuts work without focus, so they do not count as moving around by keyboard.
            if (key === 'Tab' || key === 'Enter') usedKeyboard.current = true;
          }}
          onPointerDown={() => (usedKeyboard.current = false)}
        >
          <header class="top">
            <Totals state={state} side="opponent" />
            <span class="buttons">
              {(HAS_SCANS || signedIn) && (
                <label class="switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={images}
                    onChange={(event) => setImages(event.currentTarget.checked)}
                  />
                  Card images
                </label>
              )}
              <label class="switch">
                Animations
                <select
                  value={speed}
                  onChange={(event) => {
                    setSpeed(event.currentTarget.value as Speed);
                    showSpeed(currentSpeed());
                  }}
                >
                  {SPEEDS.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              </label>
              <button type="button" onClick={onPictures}>
                Card pictures
              </button>
              <button type="button" onClick={() => help.current?.showModal()}>
                Shortcuts
              </button>
              <button type="button" aria-expanded={showLog} onClick={() => setShowLog(!showLog)}>
                Log
              </button>
              <button type="button" onClick={onNewGame}>
                New game
              </button>
            </span>
          </header>

          <main>
            <div class={hasEvents ? 'supply with-event' : 'supply'}>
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
                      instance={card}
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
                  extra={!hasEvents && turnNotes(state)}
                />
                <Resource icon="power" label="Power" amount={state.power} />
                {hasEvents && <EventStrip state={state} />}
                {hasEvents && <p class="notes">{turnNotes(state)}</p>}
              </section>
              <section class="decks" aria-label="Center Deck, opponent's cards and Void">
                {hasGems && (
                  <span class="pile" data-place="gemPile">
                    <PileFace state={state} cards={state.gemPile} place="gemPile" label="Soul Gems" />
                  </span>
                )}
                <span class="pile center-deck" data-place="centerDeck" title={setNames(session.sets)}>
                  <PileFace state={state} cards={state.centerDeck} place="centerDeck" label="Center Deck" />
                </span>
                <OpenPile
                  place="opponentCards"
                  title={state.mode === 'samael' ? "Samael's Pool" : "Nemesis' Pool"}
                  label={hasGems && state.mode !== 'samael' ? 'Pool' : undefined}
                  state={state}
                  cards={state.opponentCards}
                  counts
                />
                {state.mode !== 'samael' && (
                  <OpenPile
                    place="opponentDiscard"
                    title="Nemesis' Discard"
                    label={hasGems ? 'Discard' : undefined}
                    state={state}
                    cards={state.opponentDiscard}
                    counts
                  />
                )}
                <OpenPile place="void" title="The Void" state={state} cards={state.void} />
              </section>
            </div>

            <section class="row cards" aria-label="Center Row">
              {state.row.map((card, index) =>
                card === null ? (
                  <span key={`empty-${index}`} class="card empty">
                    Empty
                  </span>
                ) : (
                  <Card key={card} instance={card} card={definition(state, card)} marked={index >= 4 && showNext} fate={card === fateCard} {...forSale(card)} />
                ),
              )}
            </section>

            <div class="lower">
              <div class="band">
                <Strip name="constructs" label="Played Constructs" count={state.constructs.length}>
                  {state.constructs.length === 0 && <p class="hint">Played Constructs</p>}
                  {state.constructs.map((card) => (
                    <Card key={card} instance={card} cropped card={definition(state, card)} badge={underNote(card)} {...inPlay(card)} />
                  ))}
                </Strip>
                {state.trophies.length > 0 && (
                  <Strip name="trophies" label="Trophies" count={state.trophies.length}>
                    {state.trophies.map((card) => (
                      <Card key={card} instance={card} cropped card={definition(state, card)} badge={trophyNote(card)} {...inFront(card)} />
                    ))}
                  </Strip>
                )}
                <Strip name="played" label="Played Heroes" count={played.length}>
                  {played.length === 0 && <p class="hint">Played Heroes</p>}
                  {played.map((card) => (
                    <Card key={card} instance={card} cropped card={definition(state, card)} badge={canTrade(card) ? 'Runes to Honor' : null} {...onTable(card)} />
                  ))}
                </Strip>
              </div>

              <div class="message" aria-live="polite">
                {message}
              </div>

              <div class="mine">
                <section class="side" aria-label="Your piles">
                  <Totals state={state} side="player" />
                  <div class="own">
                    <Pile place="deck" title="Your Deck" label="Deck" state={state} cards={state.deck} />
                    <Pile place="discard" title="Discard Pile" label="Discard" state={state} cards={state.discard} />
                  </div>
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
                      Seed {session.seed}, {MODE_LABELS[session.mode]}, Honor Pool of {session.honorPool}, {setNames(session.sets)}
                    </p>
                    <button type="button" class="primary" onClick={onNewGame}>
                      Play again
                    </button>
                  </section>
                ) : (
                  <section class="hand" aria-label="Your Hand">
                    {state.hand.length + state.gems.length === 0 && <p class="hint">Your Hand is empty</p>}
                    {state.hand.map((card) => (
                      <Card key={card} instance={card} card={definition(state, card)} badge={playedPower(state, card)} {...behaviour(card, { type: 'playCard', card }, 'Play')} />
                    ))}
                    {/* Not cards in the hand by the rules: Play all leaves them, and nothing can discard or banish them. */}
                    {state.gems.map((card) => (
                      <Card key={card} instance={card} card={definition(state, card)} badge="Soul Gem" {...behaviour(card, { type: 'useCard', card }, 'Use this Soul Gem')} />
                    ))}
                  </section>
                )}
              </div>
              <section class="actions" aria-label="Turn">
                {state.extraTurns > 0 && <p>Extra turn next</p>}
                <button
                  type="button"
                  data-play-all
                  disabled={!canPlayAll}
                  onClick={playHand}
                >
                  <Icon name="play" /> Play all
                </button>
                <button
                  type="button"
                  class={holding ? 'undo holding' : 'undo'}
                  style={{ '--hold': `${HOLD}ms` }}
                  data-undo
                  aria-description="Hold for a second to undo the whole turn"
                  disabled={session.actions.length === 0}
                  onPointerDown={(event) => event.button === 0 && startHolding()}
                  onPointerUp={stopHolding}
                  onPointerLeave={stopHolding}
                  onPointerCancel={stopHolding}
                  onContextMenu={(event) => event.preventDefault()}
                  onClick={(event) => {
                    const isRelease = wasHeld.current && event.detail > 0;
                    wasHeld.current = false;
                    if (!isRelease) undoMove();
                  }}
                >
                  <Icon name="undo" /> Undo
                </button>
                <button
                  type="button"
                  class={confirming ? 'end-turn confirming' : 'end-turn'}
                  aria-live="polite"
                  disabled={!canEnd}
                  onClick={endTurn}
                  ref={endButton}
                  onBlur={() => setConfirming(false)}
                >
                  {confirming ? 'End anyway?' : 'End turn'}
                </button>
              </section>
            </div>
          </main>

          {showLog && (
            <aside>
              <button type="button" onClick={() => setShowLog(false)}>
                Close log
              </button>
              <p class="hint">
                {MODE_LABELS[session.mode]}, Honor Pool of {session.honorPool}, {setNames(session.sets)}
              </p>
              <Log state={state} />
            </aside>
          )}
          <dialog
            ref={help}
            class="shortcuts"
            aria-label="Keyboard shortcuts"
            onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
          >
            <h2>Keyboard shortcuts</h2>
            <dl>
              {SHORTCUTS.map(([keys, what]) => (
                <div key={keys}>
                  <dt>{keys}</dt>
                  <dd>{what}</dd>
                </div>
              ))}
            </dl>
            <form method="dialog">
              <button type="submit">Close</button>
            </form>
          </dialog>
          <div class="motion" ref={motionLayer} aria-hidden="true" inert />
          {show && (
            <div class="show" onClick={skipShow}>
              {reveal && (
                <section class="reveal" role="status">
                  <Card card={reveal.card} onClick={null} tabIndex={-1} />
                  <div>
                    <p>{capital(opponent)} reveals its trigger card</p>
                    <h2>{reveal.card.name}</h2>
                    {reveal.lines.map((line) => (
                      <p key={line}>{line}</p>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
          <Preview shown={shown} />
        </div>
      </PreviewContext.Provider>
    </ImagesOn.Provider>
  );
}
