import { render } from 'preact';
import { CARDS } from '../src/data/cards.generated.ts';
import { Card } from '../src/ui/Card.tsx';
import { ImagesOn } from '../src/ui/Scan.tsx';

/** Replaces the page with every text card at one width. The browser test loads this. */
export function showCardSheet(width: number, cropped: boolean): void {
  render(
    <ImagesOn.Provider value={false}>
      <div class="cards" style={`--card:${width}px;--crop:${width}px;padding:10px;width:1300px`}>
        {CARDS.map((card) => (
          <Card key={`${card.set} ${card.id}`} card={card} onClick={null} cropped={cropped} />
        ))}
      </div>
    </ImagesOn.Provider>,
    document.body,
  );
}
