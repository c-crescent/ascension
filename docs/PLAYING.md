# How to play

A solo browser version of *Ascension: Fourth Edition*, with the *Return of the Fallen*,
*Storm of Souls* and *Immortal Heroes* expansions and the *Eternal* add-on. You build a deck, defeat Monsters and try to finish with more Honor than your opponent.

## Start the game

You need [Node.js](https://nodejs.org/) 22.12 or newer. From the main folder:

```
npm install
npm run dev
```

Open the address it prints. `npm install` is only needed the first time and after an update.

The table needs a wide screen. On a phone, hold it sideways; the game reminds you if it is upright.
There, cards show only their name, cost and Honor: press and hold one to read it. Log, Replay and New game are in Settings.

With the linked card pictures, run it on your own computer only. They come from another site and the art
belongs to the publisher. A public copy should use text cards only, as the GitHub Pages build does.

### The Android app

It needs Android 11 or newer. Open the APK file on the phone, and allow the app you opened it from to install apps if Android
asks. The app is always sideways and has no browser bars. Every start loads the newest published game, so there is nothing to
update by hand. If you come back to it after half an hour, it does that too. Without a connection it shows the newest
version it has. Your game and sign-in are kept in the app, separate from your browser's. The back button closes an
open window, or leaves the game.

## Choose an opponent

| Opponent | Each turn it |
|---|---|
| **Samael** | takes the two rightmost Center Row cards. These are the official solo rules |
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

## Choose the card sets

The sets come in three packages, each with a switch. Choose at least one:

| Package | For a first game | What it has |
|---|---|---|
| **Fourth Edition + Return of the Fallen** | On | 165 cards, some with Fates |
| **Storm of Souls + Immortal Heroes** | Off | 170 cards, with Events, Trophies and Soul Gems |
| **Eternal** | On | Up to 77 cards, mostly simple ones |

After that the game remembers your choice. If you chose sets in version 0.4, a package is on when any of its sets
was. A saved game always keeps the sets it started with. Your first deck and the cards that are always available are
the same with every choice.

Each package makes the Center Deck longer. A card that Eternal shares with another set is not added twice: you get
Eternal's version of it.

### Return of the Fallen

- **Fate:** an effect that happens when a card enters the Center Row, even on your opponent's turn. The card
  glows purple. If you get to choose something, the game asks.
- **The Void:** some cards let you acquire or defeat cards that are in the Void, at their normal cost.
- **Samael the Fallen:** defeat him and he stays in front of you. From then on you can keep the
  Monsters you defeat, and play them for Power equal to their cost.

### Storm of Souls

- **Events:** an Event is a rule that applies until the next Event comes. It never sits in the Center Row. The
  current one shows as a strip above your Runes: hover over it or tap it to see the whole card. Events help only
  you. There are ten in the whole deck. With every package on, about one short game in six sees none.
- **Trophy Monsters:** defeat one and it stays in front of you, beside your Constructs. Click it on your turn to
  banish it for its effect, now or later.
- **The Fanatic:** a fourth card that is always available, at the top left. You can hold one. What its Trophy does
  depends on the current Event, and without an Event you keep it.

Some of its cards have a Fate too.

### Immortal Heroes

- **Soul Gems:** some cards give you the top card of the Soul Gem pile. It has the effect of a Hero. It waits beside the
  cards in your Hand, with a pink glow: click it to use it. Those you have not used are gone at the end of your turn. A
  Soul Gem is not a card in your Hand, so Play all leaves it, and you cannot discard or banish it for other effects.
- **Ongoing Trophies:** they stay in front of you and keep working. Click Akam, the Genie once a turn to use a Wish.
- **Event pile:** a switch below the package, off at first. All Events then have a pile of their own, and New Event
  cards in the Center Deck turn them up. With the first package on too, you see about twice as many Events. A label
  on the Event strip shows how many are left.

Every ruling is listed for [Return of the Fallen](return_of_the_fallen_rules.md),
[Storm of Souls](storm_of_souls_rules.md), [Immortal Heroes](immortal_heroes_rules.md) and [Eternal](eternal_rules.md).

## Other settings

The **Honor Pool** can be 50, 100, 150 or 200. The solo rule is 50; bigger pools make longer
games, and usually easier ones because your Deck has more time to grow.

The **seed** is optional. The same seed and settings give the same shuffle, so you can replay a
game or share it.

## Your turn

You can do these in any order, as often as you like. Cards you can use have a gold border.

- **Play a card** from your Hand by clicking it. Heroes give their effect at once. Constructs stay
  in play.
- **Constructs work by themselves.** Free effects happen at the start of each turn, or as soon as you
  meet their condition. If an effect costs something, the Construct gets a gold border
  when you can use it: click the card. It works once per turn.
- **Acquire** a Hero or Construct with Runes. It goes to your Discard Pile, so you draw it later.
- **Defeat** a Monster with Power to gain its reward.
- **Mystic, Heavy Infantry and Cultist** are always available, at the top left.
- **Use a Trophy or a Soul Gem** by clicking it, if you have one.

**Play all** plays your whole hand and stops if a card needs a choice.

**End turn** discards your Hand and played Heroes, draws 5 new cards, and lets your opponent act.
Unspent Runes and Power are lost. If you can still do something useful, the button asks
**End anyway?** Click it again to confirm.

When a card needs a choice, a message says what to pick and the possible cards light up. Choices
you may skip have a button for it. Cards in your Discard Pile, your Deck or the Void open in a row above
your Hand. A choice between two effects shows two buttons.

## What the screen shows

- **"Next" label:** the two cards your opponent takes or discards next.
- **Line above your Hand:** what your opponent just did, or what you need to choose.
- **Your Constructs** are on the left above your Hand, then your Trophies. The Heroes you played are on the right.
- **Gold star at the bottom of a card:** the Honor it gives you at the end of the game.
- **For Mechana Constructs:** Runes from cards like Watchmaker's Altar. They are spent first.
- **Samael's cards** (or Nemesis' cards, "Its cards" where there is little room) holds the cards your opponent owns, and **the Void** the cards
  that were banished or defeated. Click one to scroll through its cards, newest first.
- **Your Deck and Discard Pile** are beside your Hand. The Discard Pile shows its newest card. Click
  one to scroll through its cards: the Discard Pile newest first, and your Deck by name, so you never see the
  order you will draw in. "×3" on a card means there are three. The Center Deck shows only its size.
- **Log:** everything that has happened, turn by turn. "×3" means it happened three times in a row.

**Many Constructs or played cards** scroll sideways: use the wheel, drag, swipe, or click the arrows. An
arrow lights up when a card you can use is out of sight on that side.

**See a card up close:** hover over it, move to it with Tab, or press and hold it on a phone.

**Settings** in the top bar holds everything below, a short **How to play**, and the keyboard shortcuts on a computer. The New game screen has it too.
Its Close button, Esc or a click outside closes it.

**Animations** can be Normal, Fast or Off. You never have to wait for them: any click or
key finishes them at once and still counts.

**A new Event** is shown large for a moment before it takes its place. When the current Event does something
for you, its strip lights up and sparks fly to what it helped.

**The Nemesis' turn** stops for a moment at its trigger card, to explain what it will do. The cards it
will take from the row or from you have a red outline. Any click or key skips to the end. **Replay**, beside the
summary, shows the opponent's last turn again. With Animations off, you only get the summary.

**Sound** can be Off, Quiet, Normal or Loud. It is only there for the owner of the private sounds, after signing in.
Press M to turn it off and back on. With Animations Off the game is silent. Browsers allow sound only after your first
click or key press, and an iPhone's silent switch mutes it.

**Card images** turns the pictures off and uses text cards. Text also appears by
itself if a picture is missing.

## Private pictures and sounds

**Private pictures and sounds**, in Settings, is for the owner of this project's private
storage. The game needs no account, and visitors who are not signed in see what they always did.

After you sign in with your email and password, your browser stays signed in. Each picture is downloaded the
first time you see its card and then kept on that device, so it also shows without a connection. A
card without a private picture shows its linked scan, if this copy of the game has them, or its text.
The sounds are all downloaded after signing in, unless Sound or Animations is Off.
**Sign out** removes the pictures and sounds from the device.

## Keyboard shortcuts

| Key | Action |
|---|---|
| 1 – 9 | Play that card from your Hand, or choose it when a card asks. Soul Gems come after your cards. Also picks the first, second, ... button |
| A | Play all |
| E or Space | End turn. Press again to confirm |
| R | Undo. Hold for a second to undo the whole turn |
| S | Skip an optional choice |
| L | Open or close the log |
| M | Sound off, or back on |
| ? | Show this list in the game |

Tab, Enter and Esc work too, so you can play without a mouse. While you move around with Tab, Space
presses the selected button instead of ending the turn.

## Undo and saving

- **Undo** goes back one move at a time, all the way to the start, even after the game ends.
- **Hold Undo** for a second, or R, to go back to the start of your turn. The button fills up while you
  hold it. Hold again for the turn before. There is no redo.
- The game saves itself in your browser. It keeps one game, and a new game replaces it for good.

## Winning

When the Honor Pool runs out, the game ends at the end of that turn, yours or your
opponent's. Your score is your Honor tokens plus the worth of every card you own. You need **more**
Honor than your opponent, so a tie is a loss.

## If something goes wrong

- **Text instead of a picture:** the image site did not answer. The game still works, and reloading
  the page tries again.
- **"The private storage cannot be reached":** you may be offline, or the storage was paused after a week
  without use. Its owner can wake it in the Supabase dashboard. Pictures already on the device still show.
- **"Your saved game could not be loaded":** an update changed the rules or cards. Start a new game.
- **"This browser is not saving your game":** storage is blocked or full. This can happen in private
  windows.

For the full rules, see the [rules summary](ascension_4th_edition_rules.md). Where the rulebook is
silent, the [handoff](SIMULATOR_HANDOFF.md) lists the rulings used, marked **[default]**.
