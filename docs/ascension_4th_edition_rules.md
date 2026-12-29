# Ascension: Fourth Edition (©2020), rules brief

Source: https://stoneblade.com/rules/Ascension_4th_Edition_Rulebook.pdf (printed page numbers cited)

Items marked [inferred] are not stated in the rulebook. Card text overrides these rules (p7).

## Goal

Deck-building game for 2-4 players (up to 6 with expansions). Most total Honor wins:
Honor tokens gained + Honor value of every card you own.

## Terms

- Runes: spent to acquire Heroes and Constructs. Power: spent to defeat Monsters.
- Honor: victory points. A card's bottom-left number is its end-game value only.
  Honor gained during play is always stated in the card's text.
- Factions: Enlightened (blue), Lifebound (green), Mechana (brown), Void (purple).
- "The Void" (zone for banished cards) is different from the Void faction.

## Components

- Center deck: 100 cards. Dots on a card = its copies in the center deck.
- Always available: 20 Mystic, 20 Heavy Infantry, 1 Cultist.
- Starter cards: 4 decks of 8 Apprentice + 2 Militia.
- Honor tokens: 25 worth 5, 25 worth 1.

| Card | Cost | Effect | End-game Honor |
|---|---|---|---|
| Apprentice | starter | +1 Rune | none |
| Militia | starter | +1 Power | none |
| Mystic | 3 Runes | +2 Runes | 1 |
| Heavy Infantry | 2 Runes | +2 Power | 1 |
| Cultist (Monster) | 2 Power | Reward: 1 Honor | none |

## Setup (p3)

1. Each player shuffles their 10-card starting deck and draws 5.
2. Put out the Mystic, Heavy Infantry and Cultist piles.
3. Shuffle the center deck; deal 6 face up as the center row.
4. Honor Pool: 60 / 90 / 120 Honor for 2 / 3 / 4 players. The text says "30 tokens"
   per player, but this must mean 30 points: the box has only 50 tokens [inferred].
5. Random first player; play goes clockwise.

## Turn (p7-10)

Any order, any number of times:

- Play a Hero: gain its effect. It stays in front of you until end of turn.
- Play a Construct: it stays in play across turns.
- Use a Construct you control. "Once per turn" effects work only on your own turn,
  and can be used at any point in it once their conditions are met.
- Acquire a Hero or Construct: pay Runes; it goes to your DISCARD PILE.
- Defeat a Monster: pay Power, gain its reward.

End of turn: discard played Heroes and your remaining hand, lose unspent Runes and
Power, draw 5. Constructs stay in play.

## Timing and edge cases

- Refill the center row immediately whenever a card leaves it; it should always be full
  when a decision is made or an effect happens.
- Defeating a center-row Monster: (1) banish it to the Void, (2) refill the row,
  (3) gain the reward.
- The Cultist never leaves. Defeat it as often as you can pay.
- Partial spending is fine; leftovers last until end of turn.
- Choices are made when a card is played; conditions for extra effects are checked after.
- Your deck is empty and you must draw or reveal: shuffle your discard pile into a new
  deck. Heroes played this turn are not included.
- Center deck is empty: reshuffle the Void into it. It should contain no Apprentice,
  Militia, Mystic or Heavy Infantry.
- Mystic and Heavy Infantry piles can run out. Banished copies return to their pile.
- Banish: card goes to the Void. Exceptions: Apprentice and Militia go to the game box;
  Mystic and Heavy Infantry go to their piles.
- Banishing a center-row Monster is not defeating it: no reward.
- A card already played this turn is not in your hand, so "banish from hand" can't hit it.
- Destroy: card goes from play to its owner's discard pile. Usually Constructs.
- Control: you control a Construct only while it is in play in front of you.
- Unite: extra effect if played in the same turn as other Heroes of the same faction.
- Xeron, Duke of Lies: you keep the taken card for the rest of the game. The victim
  does not draw a replacement.
- Sea Tyrant: an opponent with only one Construct keeps it.

## Game end (p10)

- Taking the last Honor token triggers the end. Finish the round, so everyone has had
  the same number of turns. Keep gaining Honor with spare tokens.
- Score tokens + Honor values of all cards in hand, deck, discard pile and play.
- Tie: the player who went last wins. (Written for "both players"; applying it to 3-4
  players as latest in turn order among those tied is [inferred].)

## Solo variant (p14)

- Honor Pool of 50. When a card leaves the row, slide the rest right and refill on the left.
- After each of your turns, Samael takes the two rightmost cards. Acquired cards are set
  aside for his score. Monsters go to the Void and he gains only their Honor.
- The game ends at the end of the turn when the last token is taken. You win with more
  Honor than Samael.

## Card data

`ascension_4th_edition_cards.csv` in this repo has all 53 Fourth Edition cards.
Its copy counts add up to 100, matching the rulebook.
