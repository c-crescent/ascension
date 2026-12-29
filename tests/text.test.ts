import { expect, it } from 'vitest';
import { act, arrange, choose, endTurn } from './helpers.ts';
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
    text: 'Rocket Courier: put Hedron Cannon into your Hand?',
    skip: 'Leave it in the Discard Pile',
  });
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
