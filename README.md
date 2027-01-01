# ascension

Two things for the *Ascension* deckbuilding game:

- **A solo browser game** with the Fourth Edition, Return of the Fallen, Storm of Souls, Immortal Heroes and Eternal cards (version 0.6)
- **Card data:** 1,189 card entries across 26 sets, theme packs and promos

## Files

| File | Contents |
|---|---|
| `ascension_all_sets_cards.xlsx` | All cards, plus tabs for a per-set summary, website errors fixed, and editions not included |
| `ascension_all_sets_cards.csv` | The same card list as plain CSV |
| `ascension_4th_edition_cards.csv` | Fourth Edition only (53 cards) |
| `docs/ascension_4th_edition_rules.md` | Short summary of the Fourth Edition rulebook, written for AI agents |
| `docs/return_of_the_fallen_rules.md` | What the Return of the Fallen expansion adds, with every ruling |
| `docs/storm_of_souls_rules.md` | The same for Storm of Souls: Events, Trophies and the Fanatic |
| `docs/immortal_heroes_rules.md` | The same for Immortal Heroes: Soul Gems, Ongoing Trophies and the Event pile |
| `docs/eternal_rules.md` | How the Eternal add-on fits in with the other sets |
| `docs/PLAYING.md` | How to play the browser game |
| `docs/DEVELOPMENT.md` | How the browser game is built, tested and released |
| `docs/SOUNDS.md` | The names of the private sound files, and when each is heard |
| `docs/SIMULATOR_HANDOFF.md` | The original plan for the browser game, with every card ruling |
| `docs/ROADMAP.md` | What version 0.2 set out to do, and ideas for later |
| `CHANGELOG.md` | What changed in each version |
| `src/`, `scripts/`, `tests/` | The browser game's code |
| `android/` | The Android app that shows the published game |

## Simulator

A browser game for solo play against Samael (official solo rules) or the Nemesis ([fan-made variant by mo7189](docs/SIMULATOR_HANDOFF.md#nemesis-mode), with a hard mode), with three packages of cards to switch on or off: Fourth Edition with Return of the Fallen, Storm of Souls with Immortal Heroes, and Eternal. The first and the last are on by default. Card pictures load from the Ascension Game Database; a switch in the game turns them off.

With [Node.js](https://nodejs.org/) 22.12 or newer:

```
npm install
npm run dev
```

Then open the address it prints. See [how to play](docs/PLAYING.md) and the [developer guide](docs/DEVELOPMENT.md).

## How values were chosen

Cards were reprinted with changed values, so evidence from the matching printing wins:

1. A scan of the card from that printing
2. A scan of a later printing of the same set (used only for Chronicle of the Godslayer)
3. Typed data for the same set

Values are not carried over from another edition.

The `Confidence` column shows which applies:

| Confidence | Cards |
|---|---|
| Scan of the printed card | 549 |
| Scan of a later printing | 53 |
| Two or more typed sources agree | 391 |
| One typed source only | 193 |
| Sources conflict | 3 |

## Reading the columns

- **Honor Value** is the star at the bottom left of the card. Monsters have none, so what they award is in **Monster Honor Reward**.
- **Copies in Center Deck** comes from the dots at the bottom right of the card.
- A cost such as `3+2` with type `Runes + Power` means both must be paid. Other cost types include `Insight`, `Reputation` and keystones.
- A blank means the value does not apply or was not found. Check the `Notes` column.

## Known gaps

- The 2nd and 3rd Editions are left out. The only data found was a copy of the original set, with no scans.
- Chronicle of the Godslayer was checked against a reprint marked ©2013, not a 2010 card.
- Rise of Vigil and Realms Unraveled are missing most copy counts. Chronicle of the Godslayer has them for 34 of 53 cards.
- The Rat King, Rat Queen and Leprechaun theme packs and the promos have no copy counts.
- Promos have no cost, honor value or faction. Seven of the 47 have a monster honor reward.
- The Fourth Edition cards are marked ©2020. The Cultist is the only one without a scan, but the official rulebook pictures it with the same cost and reward. The card files still list it under typed sources. The source site calls the set the 10th Anniversary Edition.
- Years for sets without matching scans are unchecked release years.
- Legends, Curse of the Golden Isles, the theme packs and the promos have no year, because none could be confirmed.

## Sources

- [Ascension: Fourth Edition rulebook](https://stoneblade.com/rules/Ascension_4th_Edition_Rulebook.pdf) (rules summary and Cultist check only)
- [Ascension Game Database](https://www.ascensiongamedb.com/) (called "website" in the `Source` column)
- [Ascension wiki on Fandom](https://ascensionthegame.fandom.com/)
- [kyle-ip/ascension-zh-cn](https://github.com/kyle-ip/ascension-zh-cn) (called "digital game")
- [Fiefens/Ascension-Emulator](https://github.com/Fiefens/Ascension-Emulator) (Fourth Edition only)

This is an unofficial fan project. Ascension and its card text belong to their publisher. Card images are not included; the simulator links to them, so keep it for private use. The GitHub Pages build shows text cards only.
