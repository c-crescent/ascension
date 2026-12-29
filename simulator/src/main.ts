import { CARDS } from './data/cards.generated.ts';
import type { CardDef } from './data/types.ts';

function describe(card: CardDef): string {
  const cost =
    card.cost === null
      ? 'no cost'
      : 'runes' in card.cost
        ? `${card.cost.runes} Runes`
        : `${card.cost.power} Power`;
  const kind = [card.faction, card.type].filter(Boolean).join(' ');
  return `${card.name} (${kind}, ${cost}, x${card.copies}): ${card.text}`;
}

// Placeholder page: shows that the import works. The real interface comes in step 4.
document.querySelector('#cards')!.replaceChildren(
  ...CARDS.map((card) => {
    const item = document.createElement('li');
    item.textContent = describe(card);
    return item;
  }),
);
