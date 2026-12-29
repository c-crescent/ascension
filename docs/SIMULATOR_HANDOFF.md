# Handoff: browser-based Ascension simulator

This is the original plan, kept for its rulings and decisions. To play, see [PLAYING.md](PLAYING.md).
To work on the code, start with [DEVELOPMENT.md](DEVELOPMENT.md).

Status: every step of the build order is done. Full games against Samael, Nemesis and Nemesis in
hard mode can be played in the browser with card scans.

Run from the repo root (all paths here are relative to it): `npm install`, then `npm run dev`, `npm test`, `npm run typecheck` or
`npm run build`. `npm run play-game -- 7` plays seed 7 with a simple automatic player and prints the log;
add `nemesis` or `nemesis-hard` for another opponent.
`npm run test:browser` plays whole games in a real browser; it needs Chromium, installed with
`npx playwright-core install chromium`. It uses stand-in pictures and never contacts the image site.
`npm run check-images` checks the 53 real image links; run it by hand only.
Each one re-imports the cards from the CSV first.

Decided by the project owner: solo play only, two separate opponent modes (Samael and Nemesis), private use (not public), built in this repo.

## Goal

A solo browser game (one player against an automated opponent) that enforces the rules of Ascension:
Fourth Edition, using card scans
hotlinked from the Ascension Game Database (ascensiongamedb.com). Later sets come after
the Fourth Edition core works.

Items marked **[default]** are choices made in this handoff, not by the project owner or
the rulebook. Follow them unless told otherwise, and keep them easy to change.

## Read first

| File | Use |
|---|---|
| `docs/ascension_4th_edition_rules.md` | Rules, setup, timing, edge cases, solo variant |
| `ascension_all_sets_cards.csv` | Source of the 53 card definitions: rows where `Edition` is `Fourth Edition`. Imported by `scripts/import-cards.ts` |
| `README.md` | Column meanings and known data gaps |

## Scope of the first version

In:
- Two modes, chosen when starting a game (see "Solo rules"):
  - **Samael**: the official solo variant
  - **Nemesis**: the fan-made "MO's Realms Solo Variant" by mo7189, with a hard mode switch
- All 53 Fourth Edition cards, fully rules-enforced
- End-of-game scoring, a readable game log, and a seeded shuffle so games can be replayed

Out: any multiplayer (shared-screen or online), opponents beyond these two, accounts, public hosting.
Out for now: other sets, deck editing.

## Architecture **[default]**

TypeScript + Vite, static site, no backend. The code sits at the repo root
next to the card data. The build reads the CSV from there; do not keep a second copy.

- `engine/`: pure rules code. No DOM, network, clock or `Math.random`.
  `applyAction(state, action) -> state`, plus `legalActions(state)`. State is plain JSON
  and includes the random generator's state.
- `data/`: a build script turns the CSV into typed card definitions. Do not hand-copy
  card values. If a value looks wrong, fix the CSV and say so.
- `cards/`: one effect per card, keyed by a stable ID and built from shared primitives.
  Do not parse card text at runtime.
- `ui/`: renders state and sends actions. It contains no rules.

Two engine needs that are costly to add later:

1. **Pending decisions.** Many effects stop to ask the player something, sometimes in the
   middle of another effect. Keep a queue of decisions in the state and block other actions
   until it is empty.
2. **Card instances.** Every physical card needs its own ID, separate from its definition.
   "Once per turn" is tracked per Construct in play, and tests must be able to prove no card
   is lost or duplicated.

## Solo rules

The modes differ only in the opponent's turn and in which pile refills an empty center deck.
Put those behind one opponent interface and share everything else.

### Shared rules and Samael mode

From the rulebook (p14). In Nemesis mode, "Samael" below means the Nemesis, and the
"takes the two rightmost" step is replaced by the Nemesis turn:
- Honor Pool of 50 by default; the player can choose 100, 150 or 200 instead (added by the project
  owner). The center row slides right to fill gaps and refills on the left whenever a card
  leaves it, on the player's turn too (rulebook page 14; the multiplayer rules on page 8 differ).
- After each player turn, Samael takes the two rightmost center row cards.
- Heroes and Constructs he takes are set aside and count for his score. Monsters go to the
  Void and give him only their Honor; every other part of the reward is ignored.
- The game ends at the end of the turn in which the last token is taken. This can be the
  player's turn or Samael's. The player needs *more* Honor than Samael, so a tie is a loss.

Where the rulebook is silent:
- The player goes first **[default]**.
- Samael has no hand and controls no Constructs, so the opponent parts of Corrosive Widow,
  Sea Tyrant and Xeron do nothing. The player still gains the Honor **[default]**.
- Tablet of Time's Dawn: the extra turn comes before Samael's next turn **[default]**. If the
  pool is already empty, the game ends and the extra turn is lost **[default]**.
- Samael's Honor comes from the same pool, so he can end the game **[default]**.

Row order matters: the player can see which two cards Samael will take next (or the Nemesis
will discard). Mark them in the UI, and make sure every removal slides the row correctly.

### Nemesis mode

Setup, the player's turn, game end and winning are the same as above. After each player turn:

1. Move the two rightmost center row cards to the Nemesis discard pile. This is a separate
   pile, not the Void, and nobody scores these cards. Slide right and refill on the left.
2. Look at the leftmost card, the newest one ("the trigger"). If it is a Construct of any
   faction, the player discards all Constructs they have in play.
3. The trigger's type or faction then picks one action. The trigger itself is still in the
   row and can be taken.

| Trigger | Nemesis action |
|---|---|
| Monster | Defeats the highest-cost Monster in the row; gains only its Honor |
| Void | Gains 5 Honor from the pool; player discards 2 random cards from hand |
| Enlightened | Acquires or defeats the two rightmost cards |
| Lifebound | Acquires the highest-cost Hero in the row |
| Mechana | Acquires the highest-cost Construct in the row |

- **No valid target:** the Nemesis gains 5 Honor from the pool instead. This matters for
  Lifebound with no Hero in the row and Mechana with no Construct.
- **Ties on cost:** it takes the card worth the most Honor. If still tied, the player chooses,
  so the opponent's turn can also raise a pending decision.
- **Hard mode:** on Void, the Nemesis steals 5 Honor from the player's tokens instead of
  gaining it from the pool. The player still discards 2 cards.
- Slide and refill the row after every card the Nemesis takes. Taken cards score as they do
  for Samael; defeated Monsters go to the Void.

Where the variant is silent:
- The player has already drawn their next hand, so a Void trigger usually leaves 3 cards
  **[default]**. With fewer than 2 cards in hand, discard what is there **[default]**.
- Empty center deck: shuffle the Nemesis discard pile into a new deck. If that is empty too,
  use the Void **[default]**.
- Hard mode with 1 to 4 Honor tokens: steal what the player has. With none, take 5 from the pool
  as in normal mode (both confirmed by the project owner).
- Identical cards tied: take the rightmost copy without asking (confirmed by the project owner).
- "Unbanishable" does not protect Avatar of the Fallen from step 1, which is a discard, not a
  banish **[default]**.
- Hedron Link Device does not change the trigger's faction **[default]**.

The author tested this with other sets, not Fourth Edition. Here 21 of the 100 center deck
cards are Constructs, so expect the player to lose all their Constructs on about one Nemesis
turn in five. That is how the variant works, not a bug.

For a rough idea of difficulty, the automatic player from `scripts/random-player.ts` ("saver")
won 15.2% of 3,000 games against Samael, 22.8% against Nemesis and 19.1% in hard mode. It plays
badly and does not protect its Constructs, so this says little about a skilled player.

## Card pool

- 53 definitions: 2 starter, 3 always available, 48 in the center deck.
- The copy counts of the 48 add up to 100. Assert this in a test.
- `Copies in Center Deck` says `starter` or `always available` for the other five. Their
  quantities are in `src/data/quantities.ts`: Apprentice 8 and Militia 2;
  Mystic 20; Heavy Infantry 20; Cultist 1, which never leaves.
- Monsters have no end-game Honor value. Their reward is in `Monster Honor Reward`.
- `ascension_4th_edition_cards.csv` has the same values but lacks that column and the
  `starter` / `always available` labels, so the simulator does not use it.

## Card images

Hotlink the scans; do not download, commit, proxy or re-host them.

Pattern: `https://www.ascensiongamedb.com/static/card_images/10AE/<Name>-10AE.jpg`

Take the CSV name, replace spaces with hyphens, keep commas and apostrophes, and URL-encode
anything else. This works for 50 of 53 cards. The other three need explicit entries:

| CSV name | Path under `/static/card_images/` |
|---|---|
| Oziah, The Peerless | `10AE/Oziah,-the-Peerless-10AE.jpg` |
| Two-fold Askara | `10AE/Twofold-Askara-10AE.jpg` |
| Cultist | `ET/Cultist-ET.jpg` (scan from the Eternal set; no Fourth Edition scan exists there) |

Requirements:
- Put all URL building in one function, with one switch to turn remote images off.
- Always have a text-rendered card (name, cost, faction, type, text, Honor). Show it while
  loading, on error, and when images are off. The game must be playable with no images.
- Scans are about 590 x 830 px. Reserve the space so the layout does not jump.
- Load each image only when needed. Do not preload the full set or add cache-busting
  parameters: this looks like a small hobby site.
- The image responses had no CORS header. Use plain `<img>` without `crossorigin`; canvas
  reads and WebGL textures will not work.
- Tests must not call the live site. Keep any link check as a separate, manual script.
- Do not swap in Fandom wiki images: it returned 404 for requests from other sites.

**The scans are for private use only:** do not deploy them to a public URL. The GitHub Pages build leaves
them out (see DEVELOPMENT.md). The images load
from other origins, but no policy allowing it was found, and the art belongs to the
publisher. If the owner later wants to show them publicly, they should ask the site and Stone Blade
Entertainment first.

## Effects that need care

The rules brief covers general timing. These cards test the engine most:

| Card | What to handle |
|---|---|
| Watchmaker's Altar, The Grand Design | Runes usable only to acquire Mechana Constructs. Track them separately and spend them first when legal **[default]**. They cannot pay for Yggdrasil Staff |
| Hedron Link Device | Its controller treats all Constructs as Mechana. Applies to costs, triggers and counts, so use `isMechanaConstruct` everywhere. Constructs also keep their printed faction for Avatar Golem **[default]** |
| Reactor Monk | 1 Rune off the next Construct this turn. Several stack on that one purchase, minimum 0. Getting a Construct for free uses them up **[default]** |
| Burrower Mark II | Triggers on playing a Mechana Construct, including itself, once per turn |
| Rocket Courier X-99 | Optional: an acquired Mechana Construct goes to hand instead of discard |
| Voidthirster | Honor only for the first *center row* Monster each turn, so the Cultist does not count. Nothing if that Monster fell before Voidthirster was played **[default]** |
| Two-fold Askara | Copies the effect of a Hero played this turn. With no other Hero played, nothing happens. It cannot copy another Askara **[default]** |
| Runic Lycanthrope, Snapdragon | Unite. "Play or have played" means the bonus can arrive after the card is played. Lycanthrope does not count itself, but one copied by Two-fold Askara counts **[default]** |
| Tablet of Time's Dawn | Banish it for an extra turn directly after this one |
| Arha Templar, Oziah | Defeat for free, within the cost limit. The reward still applies, and the Cultist is a legal target **[default]** |
| Cetra, Druids of the Stone Circle | The acquired Hero goes on top of the deck. Mystic and Heavy Infantry are legal targets **[default]** |
| Seer, Mephit, Mistake of Creation | Banishing from the center row is not defeating: no reward |
| Avatar of the Fallen | "Unbanishable": effects cannot banish it from the row, but defeating it still sends it to the Void **[default]**. Its reward takes any center row card for free |
| Corrosive Widow, Sea Tyrant, Xeron | Honor only in solo; see "Solo rules" |
| Arbiter of the Precipice | The banish is mandatory. Compare Void Initiate and Shade of the Black Watch, where it is optional |

More defaults where the rulebook is silent:
- **Honor pool:** never goes below 0. Honor gained beyond it still counts.
- **Nothing left to refill the center deck:** leave the row slot empty **[default]**.

How the engine handles effects:
- An effect is a list of steps (`src/engine/steps.ts`). When a step needs a choice,
  `state.pending` holds the options and `choose` is the only legal action.
- Bonuses that react to something are automatic, and so are free "once per turn" gains. The player
  uses paid effects with `useConstruct`.

How the interface works (`src/ui/`, Preact):
- `src/session.ts` keeps every position, so undo is unlimited, back to the start of
  the game (decided by the project owner). Saves in the browser hold only the settings and moves,
  and loading replays them. A rules change can make an old save unloadable; the page says so.
- The interface asks the engine what is legal and never decides rules itself.
- `src/ui/images.ts` builds every image link. Every card on the table shows its
  scan, cropped to the top in small places. A large preview opens on hover, keyboard focus, or press and hold.
- Each card's text sits under its scan, so a missing scan needs no special handling. The browser
  test checks that every card's text fits there.

Construct effects (decided by the project owner):
- Free effects happen by themselves (`everyTurn` in `effects.ts`): at the start of the turn, when
  the Construct is played, or once their condition is met. They wait for the current effect.
- Hedron Cannon also gives 1 Power for each Mechana Construct that enters play later in the turn.
- Only effects with a cost (`abilities`) are used by hand: Yggdrasil Staff's Honor and Tablet of
  Time's Dawn. (Return of the Fallen adds Black Hole, Project Alpha, Reclamax and Serpentcall.)

## Build order

1. **Done.** Project setup, CSV import, card definitions, data tests.
2. **Done.** Engine: zones, setup, turn flow, resources, acquire, defeat, row slide and refill,
   reshuffles, Samael's turn, game end and scoring. Vanilla cards only.
3. **Done.** Pending decisions, then all remaining card effects.
4. **Done.** UI: center row, always-available piles, hand, played cards, Constructs, resources,
   Honor for both sides, the opponent's next two cards, log, and decision prompts. Use text cards.
5. **Done.** Hotlinked images with the text fallback.
6. **Done.** Nemesis mode: opponent turn, hard mode switch, mode choice on the start screen, and a
   clear display of the trigger card and what it did.

Finish and test each step before starting the next.

## Done when

- [x] Data tests pass: 53 definitions, 100 center deck cards, and every card has an effect.
- [x] Every card has at least one engine test, and every row in the effects table has its own.
- [x] Rulebook FAQ cases are tests: 8 Power defeats the Cultist 4 times; two Mystics pay for
      a 3-cost and then a 1-cost Hero; a played card cannot be banished from hand; Heroes
      played this turn stay out of a mid-turn reshuffle.
- [x] Solo rules are tests: sliding after removals in any position, Samael's two picks, his
      Honor-only rewards, the pool emptying on either side's turn, and a tie as a loss.
- [x] Nemesis rules are tests: each of the five triggers, a Construct trigger doing both steps,
      the 5 Honor fallback, both tie-breaks, hard mode, and the discard pile reshuffle.
- [x] In both modes, many seeded games with random legal moves finish without errors, and no card is ever
      lost or duplicated.
- [x] The same seed and actions always give the same result.
- [x] A full game of each mode can be played in a browser, with images on and with images blocked.

## Return of the Fallen (0.3)

Added as an optional set on top of Fourth Edition. Its rules and every ruling are in
[return_of_the_fallen_rules.md](return_of_the_fallen_rules.md). Decided by the project owner: Fourth Edition
is always in, the expansion is on for a first game, and all cards use their original art and text until the
whole 15th Anniversary Edition is available.

The automatic player ("saver", 1,000 games each) wins less often with the expansion: 10.9% against Samael
(14.8% without), 16.5% against Nemesis (25.9%) and 14.4% in hard mode (24.2%). It ignores what the new
cards are good for, so this says little about a skilled player.

## Adding other sets later

- Add them to `src/data/sets.ts`. The import reads their rows from `ascension_all_sets_cards.csv` by `Edition`.
- Image paths vary by set, and some scans are missing. Sample links for Return of the Fallen,
  Storm of Souls, Rise of Vigil, Realms Unraveled and Dawn of Champions returned 404.
- Some sets lack copy counts, so their center decks cannot be built from this data yet. See
  "Known gaps" in the README.
- Later sets add new resources and card types (for example Insight, keystones, Events and
  Soul Gems). Keep resources and zones extensible, but do not build these now.
