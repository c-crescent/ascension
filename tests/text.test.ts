import { describe, expect, it } from 'vitest';
import type { GameState } from '../src/engine/state.ts';
import { act, arrange, choose, endTurn, WITH_FALLEN, WITH_STORM } from './helpers.ts';
import { describePrompt, logLines, opponentSummary } from '../src/ui/text.ts';

const ROW = ['mephit', 'arha-initiate', 'wolf-shaman', 'spike-vixen', 'earth-tyrant', 'landtalker'];

it.each([
  ['arbiter-of-the-precipice', 'Banish a card from your Hand.', null],
  ['arha-templar', 'Defeat a Monster that costs 4 Power or less for free.', null],
  ['cetra-weaver-of-stars', 'Acquire a Hero for free. It goes on top of your Deck.', null],
  ['druids-of-the-stone-circle', 'Acquire a Hero that costs 4 Runes or less for free. It goes on top of your Deck.', null],
  ['seer-of-the-forked-path', 'You may banish a card from the Center Row.', 'Skip'],
  ['temple-librarian', 'Discard a card, then draw 2 cards.', null],
  ['two-fold-askara', 'Copy the effect of a Hero you played this turn.', null],
  ['void-initiate', 'You may banish a card from your Hand or Discard Pile.', 'Skip'],
])('explains the choice for %s', (id, text, skip) => {
  const state = act(arrange({ row: ROW, hand: [id, 'militia'], played: ['mystic'], deck: ['mystic'] }), 'playCard', id);
  expect(describePrompt(state, state.pending!)).toEqual({ text, skip });
});

it('explains choices from Monsters and Rocket Courier', () => {
  const fallen = act(arrange({ row: ['avatar-of-the-fallen'], power: 7 }), 'defeat', 'avatar-of-the-fallen');
  expect(describePrompt(fallen, fallen.pending!)).toEqual({
    text: 'You may acquire or defeat any card in the Center Row for free.',
    skip: 'Skip',
  });
  const mistake = act(arrange({ row: ['mistake-of-creation'], power: 4, discard: ['militia'] }), 'defeat', 'mistake-of-creation');
  const second = choose(mistake, null);
  expect(describePrompt(second, second.pending!).text).toBe('You may banish a card from your Discard Pile.');
  const courier = act(
    arrange({ row: ['hedron-cannon'], constructs: ['rocket-courier-x-99'], runes: 8 }),
    'acquire',
    'hedron-cannon',
  );
  expect(describePrompt(courier, courier.pending!)).toEqual({
    text: 'Rocket Courier X-99: put Hedron Cannon into your Hand?',
    skip: 'Leave it in the Discard Pile',
  });
});

it('explains the choices of Immortal Heroes', () => {
  const sets = ['fourth-edition', 'storm-of-souls', 'immortal-heroes'] as const;
  const ask = (state: GameState) => describePrompt(state, state.pending!).text;
  const played = (id: string, layout = {}) => ask(act(arrange({ sets, hand: [id], ...layout }), 'playCard', id));
  const used = (id: string, layout: object) => act(arrange({ sets, ...layout }), 'useCard', id);
  const acquired = (event: string, id: string) => ask(act(arrange({ sets, event, row: [id], runes: 9 }), 'acquire', id));
  expect(played('soulshaper')).toBe('You may banish Soulshaper or a card from your Hand to gain a Soul Gem.');
  expect(played('aaron-the-godslayer')).toBe('Defeat a Monster for free.');
  expect(played('watchmakers-altar', { discard: ['recyclicrab'] })).toBe('You may put Recyclicrab from your Discard Pile into your Hand.');
  expect(ask(used('akam-the-genie', { trophies: ['akam-the-genie'] }))).toBe('Akam, the Genie: use a Wish. You have 3 left.');
  expect(ask(used('fanatic', { trophies: ['fanatic'], event: 'souls-unbound', hand: ['militia'] }))).toBe('Discard a card to gain a Soul Gem.');
  expect(ask(used('fanatic', { trophies: ['fanatic'], event: 'the-great-eclipse', hand: ['arha-initiate'] }))).toBe('Name a Hero. It is also Lifebound this turn.');
  expect(ask(choose(used('fanatic', { trophies: ['fanatic'], event: 'moment-of-clarity', hand: ['militia'] }), 'militia'))).toBe('Acquire a Mystic for free. It goes into your Hand.');
  expect(acquired('cosmic-protocol', 'hedron-cannon')).toBe('Cosmic Protocol: put Hedron Cannon into play?');
  expect(acquired('moment-of-clarity', 'arha-initiate')).toBe('Moment of Clarity: draw a card?');
});

it("sums up Samael's turn, and says nothing after an extra turn", () => {
  const start = arrange({ row: ROW, constructs: ['tablet-of-times-dawn'] });
  expect(opponentSummary(start)).toBeNull();
  expect(opponentSummary(endTurn(start))).toBe('Samael acquired Landtalker and defeated Earth Tyrant, gaining 5 Honor.');
  const heroes = arrange({ row: ['wolf-shaman', 'arha-initiate'] });
  expect(opponentSummary(endTurn(heroes))).toBe('Samael acquired Arha Initiate and Wolf Shaman.');
  expect(opponentSummary(endTurn(act(start, 'useConstruct', 'tablet-of-times-dawn')))).toBeNull();
});

it('counts repeats in the log, but keeps separate events apart', () => {
  let state = arrange({ row: ROW, hand: ['apprentice', 'militia', 'apprentice', 'wolf-shaman', 'apprentice'], deck: ['mystic'] });
  for (const id of ['apprentice', 'militia', 'apprentice', 'wolf-shaman', 'apprentice']) state = act(state, 'playCard', id);
  expect(logLines(state).map(({ text, count }) => [text, count])).toEqual([
    ['You played Apprentice', 2],
    ['You played Militia', 1],
    ['You played Wolf Shaman', 1],
    ['You drew 1 card', 1],
    ['You played Apprentice', 1],
  ]);
});

describe('Return of the Fallen', () => {
  const start = (layout: Parameters<typeof arrange>[0]) =>
    arrange({ sets: WITH_FALLEN, row: ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'tormented-soul'], centerDeck: [], deck: ['mystic', 'militia'], power: 9, ...layout });
  const prompt = (state: GameState) => describePrompt(state, state.pending!);
  const played = (id: string, layout: Parameters<typeof arrange>[0] = {}) =>
    act(start({ ...layout, hand: [id, 'apprentice'] }), 'playCard', id);

  it.each([
    ['adayu-the-chosen', {}, 'Acquire or defeat any card in the Center Row for free.'],
    ['arha-sensei', {}, 'Banish a card from your Hand.'],
    ['eternal-askara', {}, 'Banish a card from the Center Row. A Monster gives you 3 Honor.'],
    ['great-omen-raven', {}, 'Name a card in your Deck. If the top card matches, you gain 3 Honor.'],
    ['hectic-scribe', {}, 'Discard a card.'],
    ['lunar-stag', {}, 'Lunar Stag: choose one.'],
    ['sadranis-dark-emissary', { void: ['mephit'] }, 'You may defeat a Monster in the Void, at its normal cost.'],
  ] as const)('explains the choice for %s', (id, layout, text) => {
    expect(prompt(played(id, layout as object)).text).toBe(text);
  });

  it('explains the rest', () => {
    const sensei = choose(played('arha-sensei'), 'apprentice');
    expect(prompt(sensei).text).toBe('Acquire a Mystic or Heavy Infantry for free. It goes into your Hand.');
    const use = (id: string, more: object) => prompt(act(start({ constructs: [id], runes: 9, ...more }), 'useConstruct', id)).text;
    expect(use('serpentcall', { void: ['wolf-shaman'] })).toBe('Acquire a Hero in the Void, at its normal cost.');
    expect(use('reclamax', { void: ['hedron-cannon'] })).toBe('Acquire a Mechana Construct in the Void, at its normal cost.');
    expect(use('project-alpha', {})).toBe('Acquire a Hero or Construct that costs 1 Rune or less for free.');
    const circle = act(start({ constructs: ['stone-circle'], runes: 9 }), 'acquire', 'wolf-shaman');
    expect(prompt(circle)).toEqual({ text: 'Stone Circle: put Wolf Shaman on top of your Deck?', skip: 'Leave it in the Discard Pile' });
    const kept = act(start({ trophies: ['samael-the-fallen'] }), 'defeat', 'tormented-soul');
    expect(prompt(kept).text).toBe('You defeated Tormented Soul. Where does it go?');
    const retreat = endTurn(start({ constructs: ['dharthas-retreat'] }));
    expect(prompt(retreat).text).toBe("Dhartha's Retreat: you took no card this turn. Draw 2 more cards?");
  });

  it.each([
    ['arbiter-of-fate', 'Fate of Arbiter of Fate: You may banish a card from your Hand or Discard Pile.'],
    ['askara-of-fate', 'Fate of Askara of Fate: You may draw a card.'],
    ['reclamax', 'Fate of Reclamax: You may put a Construct from your Discard Pile into your Hand.'],
    ['stone-circle', 'Fate of Stone Circle: You may acquire a Mystic for free. It goes on top of your Deck.'],
  ])('says whose Fate is asking: %s', (id, text) => {
    const asked = act(start({ centerDeck: [id], discard: ['muramasa'] }), 'defeat', 'tormented-soul');
    expect(prompt(asked).text).toBe(text);
  });
});

describe('Storm of Souls', () => {
  const start = (layout: Parameters<typeof arrange>[0]) =>
    arrange({ sets: WITH_STORM, row: ['wolf-shaman', 'arha-initiate', 'spike-vixen', 'demon-slayer', 'landtalker', 'mephit'], centerDeck: ['mephit'], deck: Array(12).fill('mystic'), power: 9, ...layout });
  const prompt = (state: GameState) => describePrompt(state, state.pending!);

  it('explains the choices of Events, Trophies and the top of the deck', () => {
    const peek = act(start({ hand: ['nook-hound'] }), 'playCard', 'nook-hound');
    expect(prompt(peek).text).toBe('The top card of your Deck is Mystic.');
    const discarding = act(start({ hand: ['temple-librarian', 'apprentice'], event: 'arha-rising' }), 'playCard', 'temple-librarian');
    expect(prompt(choose(discarding, 'apprentice')).text).toMatch(/^Arha Rising: /);
    const saving = endTurn(start({ mode: 'nemesis', centerDeck: ['mephit', 'watchmakers-altar', 'tormented-soul'], constructs: ['muramasa'], event: 'hedron-rising', trophies: ['fanatic'] }));
    expect(prompt(saving).skip).toBe('Lose them all');
  });

  it("names a new Event at the end of the opponent's turn", () => {
    const after = endTurn(start({ centerDeck: ['mephit', 'ogo-rising'] }));
    expect(opponentSummary(after)).toMatch(/ New Event: Ogo Rising\.$/);
  });
});
