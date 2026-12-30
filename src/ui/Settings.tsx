import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { HAS_SCANS } from './images.ts';
import type { Speed } from './motion.tsx';
import { currentSpeed, setSpeed, SPEEDS } from './motion.tsx';
import { PrivateContext, usePictureStatus, useSoundCount } from './Pictures.tsx';
import type { Level } from './sounds.ts';
import { LEVELS, soundPlayer } from './sounds.ts';
import { WindowTitle } from './Window.tsx';

function useLevel(): Level {
  const [level, setLevel] = useState(soundPlayer.level);
  useEffect(() => {
    setLevel(soundPlayer.level);
    return soundPlayer.subscribe(() => setLevel(soundPlayer.level));
  }, []);
  return level;
}

const GAP = 8;

interface SettingsProps {
  images: boolean;
  setImages: (on: boolean) => void;
  onPictures: () => void;
  onHowTo: () => void;
  /** During a game. */
  onShortcuts?: () => void;
  onSpeed?: () => void;
  /** What the top bar has on a computer. A phone has no room for it there. */
  onLog?: () => void;
  onNewGame?: () => void;
  onReplay?: (() => void) | null;
}

/** The Settings button, and its menu. The table waits while the menu is open. */
export function Settings({ images, setImages, onPictures, onHowTo, onShortcuts, onSpeed, onLog, onNewGame, onReplay }: SettingsProps) {
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDialogElement>(null);
  const store = useContext(PrivateContext);
  const { signedIn } = usePictureStatus(store?.pictures ?? null);
  const hasSounds = (useSoundCount(store?.sounds ?? null) ?? 0) > 0;
  const level = useLevel();
  const [isOpen, setOpen] = useState(false);
  const [speed, showSpeed] = useState(currentSpeed);

  const open = () => {
    const dialog = menu.current!;
    showSpeed(currentSpeed());
    dialog.showModal();
    setOpen(true);
    // Below the button, or above it if there is no room.
    const at = button.current!.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = dialog;
    const top = at.bottom + GAP + height <= innerHeight ? at.bottom + GAP : at.top - GAP - height;
    dialog.style.top = `${Math.max(GAP, top)}px`;
    // It grows towards the middle of the screen.
    const left = at.left < innerWidth / 2 ? at.left : at.right - width;
    dialog.style.left = `${Math.max(GAP, Math.min(left, innerWidth - width - GAP))}px`;
  };
  /** Closes the menu for another window. */
  const goTo = (next: () => void) => () => {
    menu.current!.close();
    next();
  };

  return (
    <>
      <button type="button" ref={button} class={isOpen ? 'settings-button open' : 'settings-button'} aria-haspopup="dialog" aria-expanded={isOpen} onClick={open}>
        Settings
      </button>
      <dialog
        ref={menu}
        class="settings"
        aria-label="Settings"
        onClose={() => setOpen(false)}
        onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
      >
        <div class="rows">
          <WindowTitle>Settings</WindowTitle>
          {onLog && onNewGame && (
            <div class="on-phones">
              <button type="button" onClick={goTo(onLog)}>
                Log
              </button>
              <button type="button" disabled={!onReplay} onClick={onReplay ? goTo(onReplay) : undefined}>
                Replay
              </button>
              <button type="button" onClick={goTo(onNewGame)}>
                New game
              </button>
            </div>
          )}
          {hasSounds && (
            <label>
              <span>
                Sound <kbd>M</kbd>
                <small>Silent while Animations is Off</small>
              </span>
              {speed === 'Off' ? (
                <select aria-label="Sound" disabled>
                  <option>Off with animations</option>
                </select>
              ) : (
                <select
                  aria-label="Sound"
                  value={level}
                  onChange={(event) => {
                    soundPlayer.setLevel(event.currentTarget.value as Level);
                    soundPlayer.wake();
                    soundPlayer.play([{ name: 'play-card', at: 0 }]);
                  }}
                >
                  {LEVELS.map((name) => (
                    <option key={name}>{name}</option>
                  ))}
                </select>
              )}
            </label>
          )}
          <label>
            Animations
            <select
              aria-label="Animations"
              value={speed}
              onChange={(event) => {
                setSpeed(event.currentTarget.value as Speed);
                showSpeed(currentSpeed());
                onSpeed?.();
              }}
            >
              {SPEEDS.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
          {(HAS_SCANS || signedIn) && (
            <label>
              Card images
              <input type="checkbox" role="switch" checked={images} onChange={(event) => setImages(event.currentTarget.checked)} />
            </label>
          )}
          <div>
            How to play
            <button type="button" aria-label="Show how to play" onClick={goTo(onHowTo)}>
              Show
            </button>
          </div>
          <div>
            <span>
              Private pictures and sounds
              <small>{signedIn ? 'Signed in' : 'Not signed in'}</small>
            </span>
            <button type="button" aria-label="Open private pictures and sounds" onClick={goTo(onPictures)}>
              Open
            </button>
          </div>
          {onShortcuts && (
            <div class="keys">
              <span>
                Keyboard shortcuts <kbd>?</kbd>
              </span>
              <button type="button" aria-label="Show keyboard shortcuts" onClick={goTo(onShortcuts)}>
                Show
              </button>
            </div>
          )}
        </div>
      </dialog>
    </>
  );
}
