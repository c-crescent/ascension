import type { CardDef } from '../data/types.ts';
import type { IconName } from './Icon.tsx';
import { Icon } from './Icon.tsx';
import { typeLine } from './text.ts';

const ICONS: Record<string, IconName> = { Rune: 'runes', Runes: 'runes', Power: 'power', Honor: 'honor' };

/** An amount with its icon. The word stays in the page for screen readers. */
export function Amount({ amount, unit }: { amount: number | string; unit: string }) {
  return (
    <span class="amount">
      {amount}
      <span class="sr"> {unit}</span>
      <Icon name={ICONS[unit]!} />
    </span>
  );
}

/** Card text with icons in place of "3 Runes", "1 Power" and "2 Honor". */
function Rules({ text }: { text: string }) {
  // Splitting on two groups gives: text, amount, unit, text, amount, unit, ..., text.
  const parts = text.split(/(\d+) (Runes?|Power|Honor)\b/);
  return parts.map((part, index) => {
    if (index % 3 === 0) return part;
    return index % 3 === 1 ? <Amount key={index} amount={part} unit={parts[index + 1]!} /> : null;
  });
}

/** Short texts are written larger, to fill the card. */
function sizeOf({ text }: CardDef): string {
  if (text.length <= 8) return 'tiny';
  if (text.length <= 45) return 'short';
  if (text.length <= 80) return 'medium';
  if (text.length <= 160) return 'long';
  return text.length <= 250 ? 'longer' : 'longest';
}

export function printedCost(card: CardDef): number | null {
  if (card.cost === null) return null;
  return 'runes' in card.cost ? card.cost.runes : card.cost.power;
}

export const costUnit = (card: CardDef, amount: number | null) =>
  card.type === 'monster' ? 'Power' : amount === 1 ? 'Rune' : 'Runes';

/** Everything written on a card, for when there is no scan. */
export function CardText({ card, price }: { card: CardDef; price?: number }) {
  const amount = price ?? printedCost(card);
  return (
    <>
      <span class="head">
        <span class={/\S{10}/.test(card.name) ? 'name long-word' : 'name'}>{card.name}</span>
        {amount !== null && (
          <span class="cost">
            <Amount amount={amount} unit={costUnit(card, amount)} />
          </span>
        )}
      </span>
      <span class="kind">{typeLine(card)}</span>
      <span class={`text ${sizeOf(card)}`}>
        <Rules text={card.text} />
      </span>
      {card.honor > 0 && (
        <span class="worth">
          <span class="sr">Worth </span>
          <Amount amount={card.honor} unit="Honor" />
        </span>
      )}
    </>
  );
}
