import type { CardDef } from '../data/types.ts';
import { usePreview } from './preview.tsx';
import { Scan } from './Scan.tsx';
import { typeLine } from './text.ts';

interface CardProps {
  card: CardDef;
  /** Null when the card cannot be clicked now. */
  onClick: (() => void) | null;
  /** What clicking does, for screen readers. */
  verb?: string;
  /** Rune price after discounts. */
  price?: number;
  /** A label that stays visible over the scan. */
  badge?: string | null;
  /** The opponent takes or discards this card next. */
  marked?: boolean;
  /** Shows only the top of the card: its name and art. */
  cropped?: boolean;
}

function printedCost(card: CardDef): number | null {
  if (card.cost === null) return null;
  return 'runes' in card.cost ? card.cost.runes : card.cost.power;
}

/**
 * Everything written on the text card sits under the scan. It shows only if there is no scan,
 * and screen readers can always read it.
 */
export function Card({ card, onClick, verb, price, badge, marked, cropped }: CardProps) {
  const preview = usePreview(card);
  const printed = printedCost(card);
  const amount = price ?? printed;
  const unit = card.type === 'monster' ? 'Power' : amount === 1 ? 'Rune' : 'Runes';
  const classes = ['card', card.faction ?? card.type];
  if (onClick) classes.push('live');
  if (marked) classes.push('marked');
  if (cropped) classes.push('cropped');
  return (
    <button
      type="button"
      class={classes.join(' ')}
      aria-disabled={onClick === null}
      aria-description={onClick ? verb : undefined}
      data-card={card.id}
      onClick={() => onClick?.()}
      {...preview}
    >
      <span class="face">
        <span class="name">{card.name}</span>
        {amount !== null && (
          <span class={`cost ${card.type === 'monster' ? 'power' : 'runes'}`}>
            {amount} {unit}
          </span>
        )}
        <span class="kind">{typeLine(card)}</span>
        <span class="text">{card.text}</span>
        {card.honor > 0 && <span class="worth">Worth {card.honor}</span>}
        <Scan key={card.id} card={card} />
      </span>
      {amount !== printed && (
        <span class="badge price">
          Now {amount} {unit}
        </span>
      )}
      {badge && <span class="badge">{badge}</span>}
      {marked && <span class="badge next">Next</span>}
    </button>
  );
}
