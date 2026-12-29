import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playRandomGame } from '../scripts/random-player.ts';
import { CARDS } from '../src/data/cards.generated.ts';
import { ALL_SETS } from '../src/data/sets.ts';
import type { Action } from '../src/engine/game.ts';
import { newGame } from '../src/engine/game.ts';
import type { GameState } from '../src/engine/state.ts';
import { cardMoves } from '../src/ui/cardMoves.ts';
import type { Cue } from '../src/ui/soundCues.ts';
import { soundCues } from '../src/ui/soundCues.ts';
import { COPY_TIME, schedule } from '../src/ui/timing.ts';
import { act, arrange, endTurn } from './helpers.ts';

const PLAY: Action = { type: 'playCard', card: 0 };
const END: Action = { type: 'endTurn' };

function cues(before: GameState, after: GameState, action: Action, pace = 1): Cue[] {
  const moves = cardMoves(before, after, action);
  const isCopy = after.log.slice(before.log.length).some(({ type }) => type === 'copy');
  return soundCues(before, after, action, { moves, ...schedule(moves, isCopy ? COPY_TIME : 0) }, pace);
}
const heard = (list: Cue[]) => list.map(({ name }) => name);

/** Every sound the owner may have a file for. */
const MOMENTS = [
  'play-card', 'play-construct', 'acquire', 'acquire-construct', 'banish', 'draw', 'shuffle', 'honor', 'fate', 'row-card', 'runes', 'power',
  'end-turn', 'opponent-takes', 'gem-arrives', 'gem-breaks', 'gem-fades', 'win', 'lose', 'discard', 'copy', 'trophy', 'lose-card', 'extra-turn',
  ...['enlightened', 'lifebound', 'mechana', 'void', 'monster'].flatMap((kind) => [`event-${kind}`, `event-helps-${kind}`]),
  ...new Set(CARDS.filter(({ type }) => type === 'monster').map(({ id }) => `defeat-${id}`)),
];

describe('sounds of a move', () => {
  it('follow the cards that move', () => {
    const start = arrange({ hand: ['arha-initiate'], deck: ['militia'] });
    const list = cues(start, act(start, 'playCard', 'arha-initiate'), PLAY);
    expect(heard(list)).toEqual(['play-card', 'draw']);
    expect(list[0]!.at).toBe(0);
    expect(list[1]!.at).toBeGreaterThan(200);
  });

  it('are the Monster\'s own when it is defeated, also for the Cultist, which never leaves', () => {
    const start = arrange({ power: 10 });
    const mephit = heard(cues(start, act(start, 'defeat', 'mephit'), PLAY));
    expect(mephit).toEqual(expect.arrayContaining(['defeat-mephit', 'honor']));
    expect(mephit).not.toContain('banish');
    expect(heard(cues(start, act(start, 'defeat', 'cultist'), PLAY))).toEqual(['defeat-cultist', 'honor']);
  });

  it('tell Constructs from Heroes', () => {
    const start = arrange({ runes: 20 });
    expect(heard(cues(start, act(start, 'acquire', 'muramasa'), PLAY))).toContain('acquire-construct');
    const hand = arrange({ hand: ['muramasa'], row: Array<string>(6).fill('demon-slayer').slice(0, 2) });
    expect(heard(cues(hand, act(hand, 'playCard', 'muramasa'), PLAY))).toContain('play-construct');
  });

  it('end a turn, and let the opponent take its cards after the draw', () => {
    const start = arrange({ hand: ['militia', 'militia'], deck: Array<string>(2).fill('apprentice') });
    const list = heard(cues(start, endTurn(start), END));
    expect(list[0]).toBe('end-turn');
    expect(list.filter((name) => name === 'discard')).toHaveLength(1);
    expect(list.indexOf('opponent-takes')).toBeGreaterThan(list.indexOf('draw'));
  });

  it('come in half the time at Fast', () => {
    const start = arrange({ hand: ['arha-initiate'], deck: ['militia'] });
    const after = act(start, 'playCard', 'arha-initiate');
    const [normal, fast] = [cues(start, after, PLAY), cues(start, after, PLAY, 0.5)];
    expect(fast.map(({ at }) => at * 2)).toEqual(normal.map(({ at }) => at));
  });
});

it('never crowd or come out of order, and every moment is heard in random games', () => {
  const found = new Set<string>();
  for (let seed = 0; seed < 120; seed++) {
    const mode = (['samael', 'nemesis', 'nemesis-hard'] as const)[seed % 3]!;
    let before = newGame(seed, mode, 200, ALL_SETS, seed % 2 === 1);
    playRandomGame(seed, (['anything', 'busy', 'saver'] as const)[Math.floor(seed / 3) % 3]!, (after, action) => {
      const list = cues(before, after, action);
      const last = new Map<string, number[]>();
      for (const { name, at, keep } of list) {
        expect(MOMENTS).toContain(name);
        const times = last.get(name) ?? [];
        if (times.length > 0) expect(at - times.at(-1)!).toBeGreaterThanOrEqual(70);
        last.set(name, [...times, at]);
        expect(times.length).toBeLessThan(5);
        expect(keep ?? false).toBe(name === 'win' || name === 'lose');
        found.add(name);
      }
      expect(list.map(({ at }) => at)).toEqual(list.map(({ at }) => at).toSorted((a, b) => a - b));
      before = after;
    }, mode, 200, ALL_SETS, seed % 2 === 1);
  }
  // Automatic players seldom defeat every Monster.
  expect(MOMENTS.filter((name) => !name.startsWith('defeat-') && !found.has(name))).toEqual([]);
}, 60_000);

it('come from the owner: the repository has no sound files', () => {
  const ignored = new Set(['node_modules', '.git']);
  const sounds: string[] = [];
  const look = (folder: string) => {
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.isDirectory()) ignored.has(entry.name) || look(`${folder}/${entry.name}`);
      else if (/\.(mp3|ogg|wav|m4a|aac|flac|opus|webm)$/i.test(entry.name)) sounds.push(`${folder}/${entry.name}`);
    }
  };
  look('.');
  expect(sounds).toEqual([]);
});

it('are all named in the guide', () => {
  const guide = readFileSync('docs/SOUNDS.md', 'utf8');
  expect(MOMENTS.filter((name) => !name.startsWith('defeat-') && !guide.includes(`\`${name}\``))).toEqual([]);
});
