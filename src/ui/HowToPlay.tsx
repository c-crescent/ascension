import type { Ref } from 'preact';
import { Window } from './Window.tsx';

const TOUCH_HINT = 'ascension-simulator-touch-hint';

/** A phone or tablet, without a mouse. */
export const isTouch = (): boolean => matchMedia('(hover: none) and (pointer: coarse)').matches;

/** Whether to tell this player what pressing and holding does. */
export function wantsTouchHint(): boolean {
  try {
    return isTouch() && localStorage.getItem(TOUCH_HINT) === null;
  } catch {
    return false; // It could not be put away for good.
  }
}

export function hideTouchHint(): void {
  try {
    localStorage.setItem(TOUCH_HINT, 'seen');
  } catch {
    // It shows again in the next game.
  }
}

export function HowToPlay({ dialog }: { dialog: Ref<HTMLDialogElement> }) {
  return (
    <Window dialog={dialog} name="How to play" class="how-to">
      <ul>
        <li><b>Goal:</b> have more Honor than your opponent when the Honor Pool runs out. A tie is a loss.</li>
        <li><b>Gold border:</b> you can use this card now. {isTouch() ? 'Tap' : 'Click'} it to play, acquire or defeat it.</li>
        <li><b>Runes</b> acquire Heroes and Constructs. They go to your Discard Pile, so you draw them later.</li>
        <li><b>Power</b> defeats Monsters for a reward.</li>
        <li><b>End turn</b> discards your Hand and draws 5 new cards. Unspent Runes and Power are lost.</li>
        <li><b>Next:</b> your opponent takes or discards these cards next.</li>
        <li><b>Read a card:</b> {isTouch() ? 'press and hold it.' : 'move the mouse over it.'}</li>
        <li><b>Look through a pile:</b> {isTouch() ? 'tap' : 'click'} your Deck, your Discard Pile, the Void or your opponent's cards.</li>
        <li><b>Undo</b> goes back one move. Hold it for a second to undo the whole turn.</li>
      </ul>
    </Window>
  );
}
