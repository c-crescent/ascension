import { describe, expect, it } from 'vitest';
import { EFFECTS } from '../src/cards/effects.ts';
import type { Effect } from '../src/cards/effects.ts';
import { CARDS } from '../src/data/cards.generated.ts';
import { act, arrange } from './helpers.ts';

/** Step 3 must empty this list. */
const NOT_BUILT = [
  'arbiter-of-the-precipice',
  'arha-templar',
  'avatar-golem',
  'avatar-of-the-fallen',
  'burrower-mark-ii',
  'cetra-weaver-of-stars',
  'druids-of-the-stone-circle',
  'hedron-cannon',
  'hedron-link-device',
  'kor-the-ferromancer',
  'mephit',
  'mistake-of-creation',
  'oziah-the-peerless',
  'reactor-monk',
  'rocket-courier-x-99',
  'runic-lycanthrope',
  'seer-of-the-forked-path',
  'shade-of-the-black-watch',
  'snapdragon',
  'tablet-of-times-dawn',
  'temple-librarian',
  'the-all-seeing-eye',
  'the-grand-design',
  'two-fold-askara',
  'void-initiate',
  'voidthirster',
  'watchmakers-altar',
  'yggdrasil-staff',
];
/** Their other reward text targets opponents, which does nothing in solo. */
const HONOR_ONLY_IN_SOLO = ['corrosive-widow', 'sea-tyrant', 'xeron-duke-of-lies'];

const WORDS: Record<string, number> = { a: 1, two: 2, three: 3 };

/** Reads a simple effect from the printed text, or null if any wording is left over. */
function effectFromText(text: string): Required<Effect> | null {
  const effect = { runes: 0, power: 0, honor: 0, draw: 0 };
  const rest = text
    .replace(/(\d+) (Rune|Power|Honor)s?/g, (_match, amount: string, what: string) => {
      effect[({ Rune: 'runes', Power: 'power', Honor: 'honor' } as const)[what as 'Rune']] += Number(amount);
      return '';
    })
    .replace(/Draw (a|two|three) cards?/g, (_match, amount: string) => {
      effect.draw += WORDS[amount]!;
      return '';
    })
    .replace(/Once per turn, |Reward:|gain|and|[+.\s]/gi, '');
  return rest === '' ? effect : null;
}

const BUILT = CARDS.filter((card) => EFFECTS[card.id] !== undefined);

describe('card effects', () => {
  it('lists exactly the cards that still need an effect', () => {
    const missing = CARDS.filter((card) => EFFECTS[card.id] === undefined).map((card) => card.id);
    expect(missing.sort()).toEqual(NOT_BUILT);
    expect(BUILT).toHaveLength(25);
    expect(Object.keys(EFFECTS)).toHaveLength(25);
  });

  it.each(BUILT.map((card) => [card.name, card] as const))('%s does what it says', (_name, card) => {
    const expected = HONOR_ONLY_IN_SOLO.includes(card.id)
      ? { runes: 0, power: 0, honor: card.rewardHonor!, draw: 0 }
      : effectFromText(card.text);
    if (expected === null) throw new Error(`Cannot read the text of ${card.name}: ${card.text}`);

    const deck = Array<string>(4).fill('mystic');
    const id = card.id;
    let after;
    if (card.type === 'monster') {
      const power = (card.cost as { power: number }).power;
      after = act(arrange({ row: id === 'cultist' ? [] : [id], power, deck }), 'defeat', id);
    } else if (card.type === 'construct') {
      after = act(act(arrange({ row: [], hand: [id], deck }), 'playCard', id), 'useConstruct', id);
    } else {
      after = act(arrange({ row: [], hand: [id], deck }), 'playCard', id);
    }
    expect({
      runes: after.runes,
      power: after.power,
      honor: after.honorTokens.player,
      draw: after.hand.length,
    }).toEqual(expected);
  });

  it('still gives Honor for Monsters whose other effect is not built', () => {
    const after = act(arrange({ row: ['mephit'], power: 3 }), 'defeat', 'mephit');
    expect(after.honorTokens.player).toBe(2);
    expect(after.log.map((entry) => entry.type)).toContain('notImplemented');
  });
});
