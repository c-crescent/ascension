/** A spiral arm from the rim to the middle, starting at this angle. Radius 50 around 0, 0. */
function arm(start: number, width: number): string {
  const STEPS = 22;
  const point = (turn: number, shift: number) => {
    const radius = 49 * Math.exp(-turn / 2.1);
    const angle = start + turn + shift;
    return `${(radius * Math.cos(angle)).toFixed(1)} ${(radius * Math.sin(angle)).toFixed(1)}`;
  };
  const turns = Array.from({ length: STEPS + 1 }, (_, step) => (step / STEPS) * 4.4);
  const outer = turns.map((turn) => point(turn, 0));
  // Widest halfway in, so that both ends come to a point.
  const inner = turns.map((turn) => point(turn, width * Math.sin((turn / 4.4) * Math.PI))).reverse();
  return `M${[...outer, ...inner].join('L')}Z`;
}

const arms = (count: number, width: number, shift: number) =>
  Array.from({ length: count }, (_, index) => arm(((index + shift) / count) * 2 * Math.PI, width)).join('');
const FRONT = arms(4, 0.95, 0);
const BACK = arms(5, 0.6, 0.5);

/** A slowly turning whirl, for cards that are gone. Its colour comes from the pile's --tone. */
export function Vortex() {
  return (
    <svg class="vortex" viewBox="-50 -50 100 100" aria-hidden="true">
      <circle class="depth" r="48" />
      <path class="back" d={BACK} />
      <path class="front" d={FRONT} />
      <circle class="hole" r="19" />
    </svg>
  );
}
