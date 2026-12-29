# How to play

A solo browser version of *Ascension: Fourth Edition*. You build a deck, defeat Monsters and
try to finish with more Honor than your opponent.

## Start the game

You need [Node.js](https://nodejs.org/) 22.12 or newer. From the main folder:

```
npm install
npm run dev
```

Open the address it prints. `npm install` is only needed the first time and after an update.

Run it on your own computer only. The card pictures come from another site and the art belongs to
the publisher, so please don't put the game on a public website.

## Choose an opponent

| Opponent | Each turn it |
|---|---|
| **Samael** | takes the two rightmost center row cards. These are the official solo rules |
| **Nemesis** | discards the two rightmost cards, then the newest card in the row decides what it does |
| **Nemesis, hard mode** | does the same, but can also steal your Honor tokens |

Nemesis is a fan-made variant, "MO's Realms Solo Variant" by mo7189. The new card is its trigger:

| Trigger | What the Nemesis does |
|---|---|
| Monster | Defeats the most expensive Monster in the row |
| Void | Gains 5 Honor, and you discard 2 random cards. In hard mode it takes the Honor from you |
| Enlightened | Takes the two rightmost cards |
| Lifebound | Acquires the most expensive Hero in the row |
| Mechana | Acquires the most expensive Construct in the row |
| Any Construct | Also makes you discard all your Constructs, before the action above |

If it has nothing to take, it gains 5 Honor instead. If cards are tied, you may be asked to pick
which one it takes.

The **seed** is optional. The same seed and opponent give the same shuffle, so you can replay a
game or share it.

## Your turn

You can do these in any order, as often as you like. Cards you can use have a gold border.

- **Play a card** from your hand by clicking it. Heroes give their effect at once. Constructs stay
  in play.
- **Use a Construct** with its button, once per turn. Some have two buttons.
- **Acquire** a Hero or Construct with Runes. It goes to your discard pile, so you draw it later.
- **Defeat** a Monster with Power to gain its reward.
- **Mystic, Heavy Infantry and Cultist** are always available beside the center row.

**Play all** plays your whole hand and stops if a card needs a choice.

**End turn** discards your hand and played Heroes, draws 5 new cards, and lets your opponent act.
Unspent Runes and Power are lost. The game reminds you if you can still do something useful.

When a card needs a choice, a message says what to pick and the possible cards light up. Choices
you may skip have a button for it.

## What the screen shows

- **Dashed red edge:** the two cards your opponent takes or discards next.
- **Line at the top:** what your opponent just did.
- **Worth:** the Honor a card gives you at the end of the game.
- **Mechana Constructs only:** Runes from cards like Watchmaker's Altar. They are spent first.
- **Side panel:** the game log, and what is in each deck and pile. Decks are listed by name, never
  in order.

**See a card up close:** hover over it, move to it with Tab, or press and hold it on a phone.
**Card images** in the top bar turns the pictures off and uses text cards.

## Undo and saving

- **Undo** goes back one move at a time, all the way to the start, even after the game ends.
- The game saves itself in your browser. It keeps one game, and a new game replaces it for good.

## Winning

The Honor Pool holds 50. When it runs out, the game ends at the end of that turn, yours or your
opponent's. Your score is your Honor tokens plus the worth of every card you own. You need **more**
Honor than your opponent, so a tie is a loss.

## If something goes wrong

- **Text instead of a picture:** the image site did not answer. The game still works, and reloading
  the page tries again.
- **"Your saved game could not be loaded":** an update changed the rules or cards. Start a new game.
- **"This browser is not saving your game":** storage is blocked or full. This can happen in private
  windows.

For the full rules, see the [rules summary](ascension_4th_edition_rules.md). Where the rulebook is
silent, the [handoff](SIMULATOR_HANDOFF.md) lists the rulings used, marked **[default]**.
