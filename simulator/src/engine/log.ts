import type { CardId, GameResult, GameState, Side } from './state.ts';
import { definition } from './state.ts';

export type LogEvent =
  | { type: 'turn' }
  | { type: 'play' | 'use' | 'acquire' | 'defeat'; side: Side; card: CardId }
  | { type: 'banish' | 'discard' | 'copy' | 'toHand'; card: CardId }
  | { type: 'extraTurn' }
  | { type: 'honor'; side: Side; amount: number }
  | { type: 'draw'; amount: number }
  | { type: 'reshuffle'; what: 'deck' | 'center deck' }
  | { type: 'end'; result: GameResult };
export type LogEntry = LogEvent & { turn: number };

export function addLog(state: GameState, event: LogEvent): void {
  state.log.push({ ...event, turn: state.turn });
}

export function describeLog(state: GameState, entry: LogEntry): string {
  const who = (side: Side) => (side === 'player' ? 'You' : 'Samael');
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
      return `You banished ${name(entry.card)}`;
    case 'discard':
      return `You discarded ${name(entry.card)}`;
    case 'copy':
      return `You copied ${name(entry.card)}`;
    case 'toHand':
      return `You put ${name(entry.card)} into your hand`;
    case 'extraTurn':
      return 'You take an extra turn';
    case 'honor':
      return `${who(entry.side)} gained ${entry.amount} Honor`;
    case 'draw':
      return `You drew ${entry.amount} card${entry.amount === 1 ? '' : 's'}`;
    case 'reshuffle':
      return `The ${entry.what} was reshuffled`;
    case 'end':
      return `Game over: you ${entry.result.player}, Samael ${entry.result.opponent}. ${
        entry.result.winner === 'player' ? 'You win!' : 'Samael wins.'
      }`;
  }
}
