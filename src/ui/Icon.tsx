/** Resource and button icons, drawn for this project. Shown with a word beside them, except Close. */
const SHAPES = {
  runes: <path d="M12 2 23 21H1Z M12 8 6.5 18h11Z" fill-rule="evenodd" />,
  power: <path d="m12 1 2.6 5.2L20 4l-2.2 5.4L23 12l-5.2 2.6L20 20l-5.4-2.2L12 23l-2.6-5.2L4 20l2.2-5.4L1 12l5.2-2.6L4 4l5.4 2.2Z" />,
  honor: <path d="m12 1.5 3.2 7 7.6.8-5.7 5.1 1.6 7.5L12 18.1l-6.7 3.8 1.6-7.5L1.2 9.3l7.6-.8Z" />,
  undo: <path d="M10 3v5h4a7 7 0 0 1 0 14H6v-3h8a4 4 0 0 0 0-8h-4v5L2 9.5Z" />,
  close: <path d="M5 2.5 12 9.5l7-7L21.5 5l-7 7 7 7-2.5 2.5-7-7-7 7L2.5 19l7-7-7-7Z" />,
  play: <path d="M3 4l9 8-9 8Z M12 4l9 8-9 8Z" />,
};

export type IconName = keyof typeof SHAPES;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg class={`icon ${name}`} viewBox="0 0 24 24" aria-hidden="true">
      {SHAPES[name]}
    </svg>
  );
}
