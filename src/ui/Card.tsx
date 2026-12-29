import type { CardDef } from '../data/types.ts';
import { useContext } from 'preact/hooks';
import { PreviewContext, usePreview } from './preview.tsx';
import { Scan } from './Scan.tsx';
import { typeLine } from './text.ts';

interface CardProps {
  card: CardDef;
  /** Null when the card cannot be clicked now. */
  onClick: (() => void) | null;
  /** Short line at the bottom, such as why it cannot be bought. */
  note?: string | null;
  /** Why it cannot be clicked, if the note says something else. */
  blocked?: string | null;
  /** What clicking does, for screen readers and the tooltip. */
  verb?: string;
  /** Rune price after discounts, if different from the printed one. */
  price?: number;
  marked?: boolean;
  compact?: boolean;
}

function Cost({ card, price }: { card: CardDef; price?: number }) {
  if (card.cost === null) return null;
  const isRunes = 'runes' in card.cost;
  const printed = 'runes' in card.cost ? card.cost.runes : card.cost.power;
  const amount = price ?? printed;
  return (
    <span class={`cost ${isRunes ? 'runes' : 'power'}`}>
      {amount} {isRunes ? (amount === 1 ? 'Rune' : 'Runes') : 'Power'}
      {amount !== printed && <s> {printed}</s>}
    </span>
  );
}

export function Card({ card, onClick, note, blocked, verb, price, marked, compact }: CardProps) {
  const reason = blocked ?? note ?? null;
  const imagesOn = useContext(PreviewContext) !== null;
  const withScan = imagesOn && !compact;
  const preview = usePreview(card, onClick ? null : reason);
  const classes = ['card', card.faction ?? card.type];
  if (withScan) classes.push('with-scan');
  if (onClick) classes.push('live');
  if (marked) classes.push('marked');
  if (compact) classes.push('compact');
  return (
    <button
      type="button"
      class={classes.join(' ')}
      aria-disabled={onClick === null}
      aria-description={onClick ? verb : (blocked ?? undefined)}
      title={imagesOn ? undefined : onClick ? verb : (reason ?? undefined)}
      data-card={card.id}
      onClick={() => onClick?.()}
      {...preview}
    >
      <span class="name">{card.name}</span>
      <Cost card={card} price={price} />
      <span class="face">
        <span class="kind">{typeLine(card)}</span>
        <span class="text">{card.text}</span>
        {withScan && <Scan key={card.id} card={card} />}
      </span>
      <span class="foot">
        {card.honor > 0 && <span class="worth">Worth {card.honor}</span>}
        <span class="note">{note}</span>
      </span>
    </button>
  );
}
