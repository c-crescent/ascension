# Roadmap: version 0.2

**Goal:** make the game clear and pleasant to play. You should be able to *see* what happened, above
all on your opponent's turn, instead of reading it in the log.

0.2 changes how the game looks and feels. The cards and opponents stay the same. Free
Construct effects now happen by themselves, so games saved in 0.1 cannot be continued.

Status: steps 1 and 2 are built. The rest is proposed.

## What 0.1 gets wrong

| Problem | Fixed in |
|---|---|
| Your opponent's whole turn happens in an instant, explained by one line of text | Steps 3 and 4 |
| Cards jump between places, so it is hard to follow where one went | Step 3 |
| The center row is small, and a side panel uses space the cards need | Step 1 |
| With several Constructs in play, a laptop screen has to scroll to reach your hand | Step 1 |
| Costs and gains are words, which are slow to scan | Steps 1 and 2 |
| The log repeats lines like "You played Apprentice" | Step 2 |
| Undoing a whole turn takes many clicks, and there is no redo | Step 5 |
| Starting a new game destroys the old one for good | Step 5 |

## Build order

Each step is useful by itself, so 0.2 can ship early if a later step is dropped.

### 1. New layout

Modelled on the official digital game: a full-width table instead of a page with a side panel.

```
+--------------------------------------------------------------------------------+
| NEMESIS  Honor 26   cards 2   discards 14  | what it just did      | Log | Menu |
+--------------------------------------------------------------------------------+
| [Mystic][Infantry][Cultist]   POOL 23   RUNES 4 (+1)  POWER 7   [Deck 52][Void] |
|                               Turn 8                                           |
|  +--------+  +--------+  +--------+  +--------+  +--------+  +--------+        |
|  |        |  |        |  |        |  |        |  |  NEXT  |  |  NEXT  |        |
|  |  full  |  |  scan  |  |        |  |        |  |        |  |        |        |
|  +--------+  +--------+  +--------+  +--------+  +--------+  +--------+        |
|  CONSTRUCTS [Altar][Voidthirster]   |   PLAYED [Wolf][Dhartha][Arha][Arha]     |
|  ------- You may banish a card from your hand or discard pile. ------ [Skip]   |
|  YOU 39   [Militia][Apprentice][Apprentice][Oziah][Infantry]        [Play all] |
|  [Deck 9]                                               [Discard 0] [End turn] |
+--------------------------------------------------------------------------------+
```

Taken from the official game:
- The center row and the hand show whole cards.
- Runes, Power and the Honor Pool are large and in the middle, as icons drawn for this project.
- Everywhere else, cards are cropped to their name and art.
- Decks, discard piles and the Void are objects on the table with a number. Click one to look inside.
- The question for the player sits right above the hand, and the possible cards glow.
- The log is behind a button.

Improved for solo play:
- **Constructs get their own place.** In the official game they overlap the hand. Here they share the
  middle band with played cards, and get narrower when there are many. Free effects
  happen by themselves. A Construct with a paid effect gets a gold border and is clicked to use it.
- **Buttons have words:** Skip, Play all and End turn, not only symbols.
- **Your opponent's next two cards** are marked on the cards themselves.
- **Cards you can use have a gold border.** Nothing says why the others can't be bought: the Runes
  and Power are easy to see. Card text shows only when the scan is missing or off. A changed price
  shows as a badge on the card.
- **Choosing from the discard pile** opens it as a row of cards above the hand.
- The large preview, text cards and keyboard play all stay.

Cards keep the shape of the scans (590 x 830) and grow with the window. Center row cards are 1.3
times the size of hand cards: about 180 px wide at 1366 x 768, and up to 247 px on a large screen.

This layout is for wide screens. A phone held sideways shows the same table, scaled down.

**Done when** every part of a turn, with 6 Constructs in play and 8 cards in hand, fits 1366 x 768
without scrolling, and the browser games pass with images working, blocked and off.

### 2. Clearer details

- The log groups repeats ("You played Apprentice x4") and separates turns more clearly.
- Icons replace the words Runes, Power and Honor on text cards too, with text for screen readers.
- Text cards have larger text, bigger still when there is little of it.

**Done when** a text card can be read as quickly as a scan.

### 3. Card movement

**Groundwork: done.** `cardMoves` in `src/ui/cardMoves.ts` lists every card's journey between two
positions, in the order to show it. Each physical card and pile on the table can be found by its own
mark (`data-instance`, `data-place`). The experiment this step needed is settled: the engine does
not have to report the positions in between.

What each move looks like, with times for one card and the wait before the next one starts:

| Move | Look | Time | Next |
|---|---|---|---|
| Draw | Flies from your deck to its place in the hand, turning face up | 260 ms | 70 ms |
| Reshuffle | A few card backs hop from the discard pile to the deck | 300 ms in all | |
| Play | Slides from the hand up to the played cards or Constructs | 220 ms | 40 ms |
| Acquire | Flies to your discard pile, or on top of your deck | 320 ms | 60 ms |
| Defeat | Flashes red, then flies to the Void | 380 ms | |
| Banish | Turns purple and shrinks into the Void | 420 ms | |
| Discard | The hand and played cards sweep to the discard pile | 260 ms | 25 ms |
| Consume | As now | 650 ms | 180 ms |
| Lose | Constructs and hand cards drop to your discard pile | 320 ms | 60 ms |
| Slide | Row cards glide right to close the gaps | 260 ms | together |
| Refill | New cards fly from the center deck, turning face up | 300 ms | 90 ms |

- Slides start while the leaving card is still fading, and refills while the row still slides. A
  usual turn's end against Samael should take about 2 seconds.
- Draws and the opponent's turn overlap, since they happen in different parts of the table.
- Any click or key finishes everything at once. Undo is instant.
- Runes, Power and your own Honor briefly light up when they change.
- A setting: **Normal**, **Fast** (half the time) or **Off**. It starts as Off if the device asks for
  less motion.

**Done when** every move in the table is animated, and one full game per opponent with animations on
ends in exactly the same position as with them off.

### 4. Opponent's turn, step by step

- **Samael: done.** The cards he takes are consumed where they are, then his numbers count up. The
  project owner decided this is enough.
- **Nemesis:** the two discards, then the trigger card is shown large with what it means, then the
  action. Lost Constructs and cards visibly move to your discard pile.
- A **Skip** button, and a **Replay** button to watch the last turn again.

**Done when** someone who has not read the rules can say what the Nemesis did and why.

### 5. Comfort

- **Undo turn** and **Redo**.
- Keyboard shortcuts, listed in a small help panel. **Done.**
- A new game keeps the previous one, so you can go back to it.
- A better end screen: Honor by source (tokens, Heroes, Constructs), your most valuable cards, and
  **Play the same seed again**.
- Short hints during a first game, which can be turned off.

**Done when** each of these has a browser test.

## How to build it

Rules to keep:
- The engine stays pure and knows nothing about animation. Results must be the same with it on or off.
- The real position updates at once. Animation only shows how it got there, so saving, undo and
  reloading never wait for it.
- Use the browser's built-in animation features first. Add a library only if they
  turn out not to be enough.
- Animate position and transparency only, to keep phones smooth.
- Keyboard focus must land in the right place even while something is moving.

## Tests

- The current browser games run with animations off, so they stay fast and reliable.
- One full game per opponent runs with animations on, and must end in exactly the same position.
- Clicking quickly during animations never loses or repeats a move.
- Reduced motion, Skip, Replay, undo during an animation, and reloading during an animation.
- Screenshots at laptop, large and sideways phone sizes are checked by eye after each step.

## To consider later

- **Replace in place, as a house rule.** In the multiplayer rules (rulebook page 8) a card taken from
  the center row is replaced in the same spot. The solo rules (page 14) say the row slides "whenever
  a card leaves", so the game does that for now, as the project owner decided. The house rule would
  refill the same spot after the player's own moves and slide only on the opponent's turn. It
  changes strategy, because cards on the left stay safe for longer, so it should be a choice for a new
  game. Saves need to record it.

## Not in 0.2

Upright (portrait) screens: dropped by the project owner.

The official game's artwork, icons or backgrounds: only its arrangement is a model.

New card sets, multiplayer, stronger automatic players, sound, accounts and a public website.

## Decisions for the project owner

The suggestion is used unless you say otherwise.

1. **How fast should Normal be?** Suggestion: about a quarter of a second per card, and 2 to 4
   seconds for a Nemesis turn.
2. **Should your opponent's turn play automatically or wait for a click at each part?** Suggestion:
   automatically, with Skip and Replay.
