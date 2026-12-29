/** Checks every card image link on the real site. Run by hand, not as part of the tests. */
import { CARDS } from '../src/data/cards.generated.ts';
import { imageUrl } from '../src/ui/images.ts';

const AT_ONCE = 3;
const linked = CARDS.flatMap((card) => {
  const url = imageUrl(card);
  return url === null ? [] : [{ card, url }];
});
const queue = [...linked];
const broken: string[] = [];

async function work(): Promise<void> {
  for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
    const { card, url } = next;
    try {
      const response = await fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(15_000) });
      const type = response.headers.get('content-type') ?? 'no type';
      if (!response.ok || !type.startsWith('image/')) broken.push(`${card.name}: ${response.status}, ${type}, ${url}`);
    } catch (error) {
      broken.push(`${card.name}: ${String(error)}, ${url}`);
    }
  }
}

await Promise.all(Array.from({ length: AT_ONCE }, work));
console.log(`${linked.length - broken.length} of ${linked.length} images found.`);
if (broken.length > 0) {
  console.error(broken.join('\n'));
  process.exitCode = 1;
}
