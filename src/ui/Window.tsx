import type { ComponentChildren, Ref } from 'preact';
import { Icon } from './Icon.tsx';

/** The title of a window, with its Close button at the top right. */
export function WindowTitle({ children }: { children: ComponentChildren }) {
  return (
    <form method="dialog" class="window-title">
      <h2>{children}</h2>
      <button type="submit" class="quiet" aria-label="Close">
        <Icon name="close" />
      </button>
    </form>
  );
}

/** A window that a click beside it closes too. */
export function Window({ dialog, name, title = name, class: kind, children }: {
  dialog: Ref<HTMLDialogElement>;
  /** For screen readers. */
  name: string;
  title?: ComponentChildren;
  class: string;
  children: ComponentChildren;
}) {
  return (
    <dialog ref={dialog} class={kind} aria-label={name} onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}>
      <WindowTitle>{title}</WindowTitle>
      {children}
    </dialog>
  );
}
