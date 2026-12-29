# Changelog

## 0.3.0 (unreleased)

The first expansion: Return of the Fallen.

- All 31 Return of the Fallen cards (65 copies), with their rules enforced
- Choose the card sets for a new game. Fourth Edition is always in; the expansion is on for a first game,
  and then your last choice is remembered
- Fate: effects that happen when a card enters the center row, also on the opponent's turn and before the
  first turn. The card glows purple, and Replay shows it
- Acquire and defeat cards in the Void
- Samael the Fallen stays in front of you, and lets you keep and play the Monsters you defeat
- Private card pictures: their owner can sign in and see them on every device. Each is downloaded once and
  kept in the browser. Nothing changes for anyone else
- Choices can have named buttons, also picked with the number keys
- The log and the end screen name the card sets
- Long card texts are smaller, so they fit
- Games saved in 0.2 can be continued
- Fixed two typos in the card list: Snapdragon and Great-Omen Raven

## 0.2.0 (2026-12-29)

A new table, animations for every move, and a Nemesis turn you can follow.

- New full-width table layout: whole cards, large resource counts, and piles you click to open
- Card text shows only when the scan is missing or turned off
- Cards you can use have a gold border, without a reason on the others
- Free Construct effects happen by themselves. A Construct with a paid effect gets a gold border;
  click it to use it
- Games saved in 0.1 cannot be continued, because of the Construct change
- Choose an Honor Pool of 50, 100, 150 or 200 for a new game
- Text cards use icons for Runes, Power and Honor, and much larger text
- The log counts repeats on one line and separates turns more clearly
- Keyboard shortcuts for the hand, Play all, End turn, Undo, Skip and the log. Press ? for the list
- Cards move: drawing, playing, buying, defeating, banishing, discarding, and the center row sliding
  and refilling. Set Animations to Normal, Fast or Off. Off if your device asks for less motion
- Samael visibly consumes the cards he takes, then his numbers count up
- The Nemesis's turn stops at its trigger card and explains what it does. Skip it with any click or
  key, or watch the opponent's last turn again with Replay
- Constructs and played cards no longer shrink when there are many: they scroll
- Defeating the Cultist and copying a Hero have their own animations
- Decks show a card back drawn for this game, and the discard pile shows its newest card
- The Void is a purple whirl that pulls cards in, and Samael's Pool (or Nemesis' Pool) a red one
- Space ends the turn, like E
- Hold Undo or R for a second to undo your whole turn
- Fixed keyboard focus getting lost when the Nemesis asks you to break a tie
- Samael's Pool sits next to the Void. Both open as a carousel of cards, newest first
- Restyled turn buttons beside the hand. End turn asks "End anyway?" on the button itself
- Made for wide screens. Upright phones are no longer supported; turn the phone sideways

## 0.1.0 (2026-12-29)

The first playable version: a solo browser game with the full Fourth Edition card set.

### Game
- All 53 Fourth Edition cards, with their rules enforced
- Three opponents: Samael (official solo rules), Nemesis (fan-made variant by mo7189) and Nemesis
  in hard mode
- Card scans from the Ascension Game Database with a large preview, and text cards as a fallback
- Unlimited undo, automatic saving and replayable seeds
- Works with a mouse, by keyboard only, and on phone-sized screens

### Card data
- 1,188 card entries across 26 sets, theme packs and promos

### Known limits
- For private use only: there is no permission yet to show the card images publicly
- Solo play and Fourth Edition cards only
- The browser keeps one saved game at a time
- The Cultist's picture is the Eternal version, because no Fourth Edition scan was found
- Some rulings are our own choice where the rulebook is silent. They are marked **[default]** in
  the [handoff](docs/SIMULATOR_HANDOFF.md)
