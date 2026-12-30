import type { ComponentChildren } from 'preact';
import type { CardDef } from '../data/types.ts';
import type { CardId } from '../engine/state.ts';
import { Amount, CardText, costUnit, printedCost } from './CardText.tsx';
import { usePreview } from './preview.tsx';
import { Scan } from './Scan.tsx';

interface CardProps {
  card: CardDef;
  /** Null when the card cannot be clicked now. */
  onClick: (() => void) | null;
  /** What clicking does, for screen readers. */
  verb?: string;
  /** Rune price after discounts. */
  price?: number;
  /** A label that stays visible over the scan. */
  badge?: ComponentChildren;
  /** The opponent takes or discards this card next. */
  marked?: boolean;
  /** The opponent is about to take this card. */
  targeted?: boolean;
  /** Its Fate is happening. */
  fate?: boolean;
  /** Shows only the top of the card: its name and art. */
  cropped?: boolean;
  tabIndex?: number;
  /** Which physical card this is, so animations can find it on the table. */
  instance?: CardId;
  /** The same, for a second copy on screen. */
  choice?: CardId;
}

/**
 * Everything written on the text card sits under the scan. It shows only if there is no scan,
 * and screen readers can always read it.
 */
export function Card({ card, onClick, verb, price, badge, marked, targeted, fate, cropped, tabIndex, instance, choice }: CardProps) {
  const preview = usePreview(card);
  const printed = printedCost(card);
  const amount = price ?? printed;
  const classes = ['card', card.faction ?? card.type];
  if (onClick) classes.push('live');
  if (marked) classes.push('marked');
  if (targeted) classes.push('targeted');
  if (fate) classes.push('fate');
  if (cropped) classes.push('cropped');
  if (card.type === 'event') classes.push('sideways');
  return (
    <button
      type="button"
      class={classes.join(' ')}
      aria-disabled={onClick === null}
      aria-description={onClick ? verb : undefined}
      data-card={card.id}
      data-instance={instance}
      data-choice={choice}
      tabIndex={tabIndex}
      onClick={() => onClick?.()}
      {...preview}
    >
      <span class="face">
        <CardText card={card} price={price} />
        <Scan key={card.id} card={card} />
      </span>
      {amount !== null && amount !== printed && (
        <span class="badge price">
          Now <Amount amount={amount} unit={costUnit(card, amount)} />
        </span>
      )}
      {badge && <span class="badge">{badge}</span>}
      {fate && <span class="badge fate-now">Fate</span>}
      {marked && !fate && <span class="badge next">Next</span>}
    </button>
  );
}
