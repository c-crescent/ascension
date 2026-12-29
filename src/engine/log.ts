import { capital, opponentName } from '../names.ts';
import type { CardId, GameResult, GameState, Side } from './state.ts';
import { definition } from './state.ts';

export type LogEvent =
  | { type: 'turn' }
  | { type: 'play' | 'use' | 'acquire' | 'defeat'; side: Side; card: CardId }
  /** by: the card that banished it by itself, if the player did not choose to. */
  | { type: 'banish'; card: CardId; by?: CardId }
  /** event: a new current Event. destroy: from play to the discard pile. trophy: banished for its effect. */
  | { type: 'event' | 'destroy' | 'trophy' | 'under' | 'fromVoid'; card: CardId }
  /** The current Event did something for the player. to: the card it did it to, if any. */
  | { type: 'eventEffect'; card: CardId; to?: CardId }
  /** A Soul Gem the player gained, and one they used. */
  | { type: 'gainGem' | 'useGem'; card: CardId }
  | { type: 'discard' | 'copy' | 'toHand' | 'toDeck' | 'toPlay' | 'name' | 'reveal' | 'fate' | 'toBottom'; card: CardId }
  /** What the Nemesis does: discard from the row, reveal the trigger, make the player lose cards. */
  | { type: 'nemesisDiscard' | 'trigger' | 'lose'; card: CardId }
  /** side: who gains it. */
  | { type: 'steal'; side: Side; amount: number }
  | { type: 'extraTurn' }
  | { type: 'honor'; side: Side; amount: number }
  | { type: 'draw'; amount: number }
  | { type: 'reshuffle'; what: 'deck' | 'center deck' | 'Soul Gems' | 'Events' }
  | { type: 'end'; result: GameResult };
export type LogEntry = LogEvent & { turn: number };

export function addLog(state: GameState, event: LogEvent): void {
  state.log.push({ ...event, turn: state.turn });
}

/** Notes that an Event helped the player. By name, because it may have been replaced just before. */
export function logEventEffect(state: GameState, id: string, to?: CardId): void {
  const event: LogEvent = { type: 'eventEffect', card: state.cards.indexOf(id) };
  addLog(state, to === undefined ? event : { ...event, to });
}

export function describeLog(state: GameState, entry: LogEntry): string {
  const opponent = opponentName(state.mode);
  const who = (side: Side) => (side === 'player' ? 'You' : capital(opponent));
  const name = (card: CardId) => definition(state, card).name;
  switch (entry.type) {
    case 'turn':
      return `Turn ${entry.turn}`;
    case 'play':
      return `${who(entry.side)} played ${name(entry.card)}`;
    case 'use':
      return `${who(entry.side)} used ${name(entry.card)}`;
    case 'acquire':
      return `${who(entry.side)} acquired ${name(entry.card)}`;
    case 'defeat':
      return `${who(entry.side)} defeated ${name(entry.card)}`;
    case 'banish':
      return `${entry.by === undefined ? 'You' : name(entry.by)} banished ${name(entry.card)}`;
    case 'discard':
      return `You discarded ${name(entry.card)}`;
    case 'event':
      return `New Event: ${name(entry.card)}`;
    case 'eventEffect':
      return `Event effect: ${name(entry.card)}`;
    case 'gainGem':
      return `You gained the Soul Gem ${name(entry.card)}`;
    case 'useGem':
      return `You used the Soul Gem ${name(entry.card)}`;
    case 'destroy':
      return `You destroyed ${name(entry.card)}`;
    case 'trophy':
      return `You used your ${name(entry.card)} Trophy`;
    case 'under':
      return `You put ${name(entry.card)} under Dreamer's Glass`;
    case 'fromVoid':
      return `You took ${name(entry.card)} from the Void`;
    case 'copy':
      return `You copied ${name(entry.card)}`;
    case 'toHand':
      return `You put ${name(entry.card)} into your Hand`;
    case 'toDeck':
      return `You put ${name(entry.card)} on top of your Deck`;
    case 'toPlay':
      return `You put ${name(entry.card)} into play`;
    case 'toBottom':
      return `You put ${name(entry.card)} on the bottom of the Center Deck`;
    case 'name':
      return `You named ${name(entry.card)}`;
    case 'reveal':
      return `You revealed ${name(entry.card)}`;
    case 'fate':
      return `Fate: ${name(entry.card)}`;
    case 'nemesisDiscard':
      return `${capital(opponent)} discarded ${name(entry.card)}`;
    case 'trigger':
      return `Trigger: ${name(entry.card)}`;
    case 'lose':
      return `You lost ${name(entry.card)} to your Discard Pile`;
    case 'steal':
      return entry.side === 'player'
        ? `You stole ${entry.amount} Honor from ${opponent}`
        : `${capital(opponent)} stole ${entry.amount} Honor from you`;
    case 'extraTurn':
      return 'You take an extra turn';
    case 'honor':
      return `${who(entry.side)} gained ${entry.amount} Honor`;
    case 'draw':
      return `You drew ${entry.amount} card${entry.amount === 1 ? '' : 's'}`;
    case 'reshuffle':
      return { deck: 'Your Deck was reshuffled', 'center deck': 'The Center Deck was reshuffled', 'Soul Gems': 'The Soul Gems were reshuffled', Events: 'The Events were reshuffled' }[entry.what];
    case 'end':
      return `Game over: you ${entry.result.player}, ${opponent} ${entry.result.opponent}. ${
        entry.result.winner === 'player' ? 'You win!' : `${capital(opponent)} wins.`
      }`;
  }
}
