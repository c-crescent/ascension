import type { CardDef } from '../data/types.ts';
import type { CardId, GameState } from '../engine/state.ts';
import type { LogEntry } from '../engine/log.ts';
import { describeLog } from '../engine/log.ts';
import { MOVES_TO } from '../engine/moves.ts';
import { definition } from '../engine/state.ts';
import type { PendingChoice } from '../engine/steps.ts';
import { WISHES } from '../engine/steps.ts';
import { capital, opponentName } from '../names.ts';

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function typeLine(card: CardDef): string {
  return [card.faction, card.trophy ? 'Trophy' : null, card.type].filter((part) => part !== null).join(' ').split(' ').map(capital).join(' ');
}

export interface Prompt {
  text: string;
  /** Label of the button that chooses nothing, or null if a card must be chosen. */
  skip: string | null;
}

export function describePrompt(state: GameState, pending: PendingChoice): Prompt {
  const prompt = promptFor(state, pending);
  const { fateOf } = pending.step;
  return fateOf === undefined ? prompt : { ...prompt, text: `Fate of ${definition(state, fateOf).name}: ${prompt.text}` };
}

function promptFor(state: GameState, { step, optional }: PendingChoice): Prompt {
  const skip = optional ? 'Skip' : null;
  switch (step.do) {
    case 'banish': {
      const where = {
        hand: 'your Hand',
        discard: 'your Discard Pile',
        handOrDiscard: 'your Hand or Discard Pile',
        row: 'the Center Row',
      }[step.from];
      if (step.orPlayed !== undefined) {
        return { text: `You may banish ${definition(state, step.orPlayed).name} or a card from ${where} to gain a Soul Gem.`, skip };
      }
      if (step.among) return { text: 'You may banish a card that was beside Ravenous Gorph.', skip };
      const extra = step.monsterHonor
        ? ` A Monster gives you ${step.monsterHonor} Honor.`
        : step.handPower
          ? ` One from your Hand gives you ${step.handPower} Power.`
          : step.heroWorth
            ? ` You then take a Hero worth up to ${step.heroWorth} Honor more.`
            : '';
      return { text: `${optional ? 'You may banish' : 'Banish'} a ${step.type ? capital(step.type) : 'card'} from ${where}.${extra}`, skip };
    }
    case 'discardToDraw':
      if (step.orEnlightened) return { text: 'Discard two cards, or only one if it is Enlightened.', skip };
      if (step.gems) return { text: 'Discard a card to gain a Soul Gem.', skip };
      return { text: step.draw > 0 ? `Discard a card, then draw ${plural(step.draw, 'card')}.` : 'Discard a card.', skip };
    case 'takeFree': {
      const from = step.from === 'row' ? ' in the Center Row' : '';
      if (step.from === 'piles') {
        return step.only
          ? { text: `${optional ? 'You may acquire' : 'Acquire'} a Mystic for free. It goes ${step.to === 'hand' ? 'into your Hand' : 'on top of your Deck'}.`, skip }
          : { text: 'Acquire a Mystic or Heavy Infantry for free. It goes into your Hand.', skip };
      }
      if (step.types.includes('monster') && step.types.length > 1) {
        return { text: `${optional ? 'You may acquire' : 'Acquire'} or defeat any card${from} for free.`, skip };
      }
      const isMonster = step.types[0] === 'monster';
      const limit =
        step.maxHonor !== undefined ? ` worth ${step.maxHonor} Honor or less` : step.maxCost === undefined ? '' : ` that costs ${isMonster ? `${step.maxCost} Power` : plural(step.maxCost, 'Rune')} or less`;
      const what = `${isMonster ? 'Defeat a Monster' : `Acquire a ${step.types.map(capital).join(' or ')}`}${from}${limit} for free.`;
      const where = { deckTop: ' It goes on top of your Deck.', hand: ' It goes into your Hand.', discard: '' }[step.to];
      return { text: what + where, skip };
    }
    case 'copyHero':
      return { text: 'Copy the effect of a Hero you played this turn.', skip };
    case 'copyFromRow':
      return { text: 'You may copy the effect of a Hero in the Center Row.', skip };
    case 'moveAcquired': {
      const { name } = definition(state, step.card);
      const by = definition(state, step.by).name;
      return {
        text: `${by}: put ${name} ${MOVES_TO[step.to]}?`,
        skip: 'Leave it in the Discard Pile',
      };
    }
    case 'buyFromVoid': {
      const what = step.type === 'monster' ? 'defeat a Monster' : `acquire a ${step.mechana ? 'Mechana Construct' : capital(step.type)}`;
      const text = `${what} in the Void, at its normal cost.`;
      return { text: optional ? `You may ${text}` : capital(text), skip };
    }
    case 'returnDiscarded':
      return { text: 'Arha Rising: you may put a card you just discarded back into your Hand.', skip };
    case 'destroy':
      return { text: `${optional ? 'You may destroy' : 'Destroy'} a ${step.mechana ? 'Mechana ' : ''}Construct you control.`, skip };
    case 'pickUp':
      return { text: `${optional ? 'You may return' : 'Return'} a ${step.mechana ? 'Mechana ' : ''}Construct you control to your Hand.`, skip };
    case 'heroToDeck':
      return { text: 'You may put a Hero from your Discard Pile on top of your Deck.', skip };
    case 'putUnder':
      return { text: "Put a card from your Hand under Dreamer's Glass, then draw a card.", skip };
    case 'returnPrime':
      return { text: `You may put ${definition(state, step.card).name} from your Discard Pile into your Hand.`, skip };
    case 'takeRevealed':
      return { text: 'You may acquire or defeat one of the revealed cards for free. The others go to the Void.', skip };
    case 'trophyFromVoid':
      return { text: `You may take up to ${plural(step.upTo, 'Trophy Monster')} from the Void.`, skip: 'Done' };
    case 'saveConstruct':
      return { text: 'You lose all your Constructs. Banish your Fanatic to keep one of them?', skip: 'Lose them all' };
    case 'constructToHand':
      return { text: 'You may put a Construct from your Discard Pile into your Hand.', skip };
    case 'nameCard':
      return { text: `Name a card in your Deck. If the top card matches, you gain ${step.honor} Honor.`, skip };
    case 'nameLifebound':
      return { text: 'Name a Hero. It is also Lifebound this turn.', skip };
    case 'chooseOne': {
      const card = definition(state, step.card);
      if (step.about === 'move') return { text: `Where do you put ${card.name}?`, skip };
      if (step.about === 'spend') return { text: `${card.name}: how many Runes do you turn into Honor?`, skip };
      if (step.about === 'wish') return { text: `${card.name}: use a Wish. You have ${state.wishes[step.card] ?? WISHES} left.`, skip };
      if (step.about === 'peek') return { text: `The top card of your Deck is ${card.name}.`, skip };
      return { text: chooseOneText(card), skip };
    }
    case 'breakTie':
      return { text: 'These cards are tied. Choose which one the Nemesis takes.', skip };
    default:
      throw new Error(`Step ${step.do} has no prompt`);
  }
}

function chooseOneText(card: CardDef): string {
  // A Monster only asks where to put it, once Samael the Fallen is in front of the player.
  if (card.type === 'monster') return `You defeated ${card.name}. Where does it go?`;
  switch (card.id) {
    case 'dharthas-retreat':
      return "Dhartha's Retreat: you took no card this turn. Draw 2 more cards?";
    case 'moment-of-clarity':
      return 'Moment of Clarity: draw a card?';
    case 'askara-of-fate':
    case 'gem-askara-of-fate':
      return 'You may draw a card.';
    default:
      return `${card.name}: choose one.`;
  }
}

export interface Reveal {
  card: CardDef;
  /** What the trigger card makes the Nemesis do, and what comes of it. */
  lines: string[];
  /** Cards that are about to be taken, lost or chosen between. */
  targets: readonly CardId[];
}

/** Explains the Nemesis's action, from the position at its trigger and the one after it. */
export function describeReveal(at: GameState, after: GameState): Reveal {
  const events = after.log.slice(at.log.length);
  const cards = (types: readonly string[]) =>
    events.flatMap((entry) =>
      'card' in entry && types.includes(entry.type) && !('side' in entry && entry.side === 'player') ? [entry.card] : [],
    );
  const trigger = at.log.at(-1);
  if (trigger?.type !== 'trigger') throw new Error('Not a position at a trigger');
  const card = definition(at, trigger.card);
  const taken = cards(['acquire', 'defeat']);
  const lost = cards(['lose']);
  const names = (ids: readonly CardId[]) => list(ids.map((id) => definition(at, id).name));
  const honor = events.reduce((sum, entry) => sum + (entry.type === 'honor' && entry.side === 'opponent' ? entry.amount : 0), 0);
  const stolen = events.reduce((sum, entry) => sum + (entry.type === 'steal' && entry.side === 'opponent' ? entry.amount : 0), 0);
  const tied = after.pending?.step.do === 'breakTie' ? after.pending.options : [];

  if (after.pending?.step.do === 'saveConstruct') {
    return { card, lines: ['A Construct: you are about to lose all your Constructs. Your Fanatic can save one.'], targets: after.pending.options };
  }
  const lines: string[] = [];
  if (card.type === 'construct') {
    lines.push(at.constructs.length > 0 ? 'A Construct: you lose all your Constructs.' : 'A Construct: you would lose your Constructs, but you have none.');
  }
  const best = (what: string) =>
    taken.length > 0
      ? `${what}: ${names(taken)}${honor > 0 ? `, for ${honor} Honor` : ''}.`
      : tied.length > 0
        ? `${what}. There is a tie, so you choose.`
        : `${what}. There is none, so it gains ${honor} Honor instead.`;
  switch (card.faction) {
    case null:
      lines.push(best('A Monster: it defeats the Monster with the highest cost'));
      break;
    case 'void': {
      const handLost = lost.filter((id) => at.hand.includes(id));
      lines.push(stolen > 0 ? `Void: it steals ${stolen} Honor from you.` : `Void: it gains ${honor} Honor.`);
      lines.push(`You lose ${plural(handLost.length, 'random card')} from your Hand${handLost.length > 0 ? `: ${names(handLost)}` : ''}.`);
      break;
    }
    case 'enlightened':
      lines.push(`Enlightened: it takes the two cards on the right: ${names(taken)}${honor > 0 ? `, for ${honor} Honor` : ''}.`);
      break;
    case 'lifebound':
      lines.push(best('Lifebound: it takes the Hero with the highest cost'));
      break;
    case 'mechana':
      lines.push(best('Mechana: it takes the Construct with the highest cost'));
      break;
  }
  return { card, lines, targets: [...taken, ...lost, ...tied] };
}

const list = (names: readonly string[]) =>
  names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

/** What the opponent did just before this position, or null if nothing. */
export function opponentSummary(state: GameState): string | null {
  const turn = state.result === null ? state.turn - 1 : state.turn;
  const names = { acquire: [], defeat: [], nemesisDiscard: [], lose: [] } as Record<string, string[]>;
  let trigger: CardDef | null = null;
  let honor = 0;
  let stolen = 0;
  let acted = false;
  /** What Fates banished, by the card whose Fate it was. */
  const banished = new Map<string, string[]>();
  let event = '';
  for (const entry of state.log) {
    if (entry.turn !== turn) continue;
    if ('side' in entry && entry.side === 'opponent') acted = true;
    // Before the opponent acts, a Fate belongs to the player's own turn.
    if (acted && entry.type === 'banish' && entry.by !== undefined) {
      const by = definition(state, entry.by).name;
      banished.set(by, [...(banished.get(by) ?? []), definition(state, entry.card).name]);
    }
    if (acted && entry.type === 'event') event = ` New Event: ${definition(state, entry.card).name}.`;
    if ('side' in entry && entry.side === 'player') continue;
    if (entry.type === 'honor') honor += entry.amount;
    else if (entry.type === 'steal') stolen += entry.amount;
    else if (entry.type === 'trigger') trigger = definition(state, entry.card);
    else if ('card' in entry) names[entry.type]?.push(definition(state, entry.card).name);
  }

  const actions: string[] = [];
  if (names.acquire!.length > 0) actions.push(`acquired ${list(names.acquire!)}`);
  if (names.defeat!.length > 0) actions.push(`defeated ${list(names.defeat!)}`);
  if (stolen > 0) actions.push(`stole ${stolen} Honor from you`);
  const gained = honor === 0 ? '' : actions.length > 0 ? `, gaining ${honor} Honor` : `gained ${honor} Honor`;
  const main = actions.join(' and ') + gained;

  const opponent = capital(opponentName(state.mode));
  const fate = [...banished].map(([by, cards]) => ` ${by} banished ${list(cards)}.`).join('') + event;
  if (trigger === null) return main === '' ? null : `${opponent} ${main}.${fate}`;
  const lost = names.lose!.length > 0 ? ` You lost ${list(names.lose!)}.` : '';
  return (
    `${opponent} discarded ${list(names.nemesisDiscard!)}. ` +
    `Trigger: ${trigger.name} (${typeLine(trigger)}). It ${main}.${lost}${fate}`
  );
}

export interface LogLine {
  /** The first entry on this line. */
  entry: LogEntry;
  text: string;
  count: number;
}

/** The log with repeats counted on one line, as long as nothing else happened in between. */
export function logLines(state: GameState): LogLine[] {
  const lines: LogLine[] = [];
  let run: LogLine[] = [];
  const kind = (entry: LogEntry) => `${entry.type} ${'side' in entry ? entry.side : ''}`;
  for (const entry of state.log) {
    if (run[0] && kind(run[0].entry) !== kind(entry)) run = [];
    const text = describeLog(state, entry);
    const same = run.find((line) => line.text === text);
    if (same) {
      same.count++;
    } else {
      const line = { entry, text, count: 1 };
      run.push(line);
      lines.push(line);
    }
  }
  return lines;
}
