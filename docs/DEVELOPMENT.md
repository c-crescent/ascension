# Developer guide

TypeScript, Vite and Preact. The game has no backend; only the owner's private card pictures and sounds come from one. Read the
[handoff](SIMULATOR_HANDOFF.md) for the rulings behind each card and the owner's decisions.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game locally |
| `npm test` | Unit tests, including thousands of random games with every opponent and every choice of packages |
| `npm run typecheck` | Checks types. `dev`, `build` and `test` do not |
| `npm run build` | Builds the site into `dist/` |
| `npm run test:browser` | Plays full games in Chromium with stand-in pictures. Add `-- <folder>` for screenshots, and a test's name after it to run only that one |
| `npm run check-images` | Checks the 95 real image links. Run it by hand only, to go easy on the site |
| `npm run play-game -- 7 nemesis` | Prints an automatic game: seed, then `samael`, `nemesis` or `nemesis-hard`, then `base` for Fourth Edition only. Without it, every set is on |

The browser test needs Chromium: `npx playwright-core install chromium`. To use one you already have, set
`CHROMIUM` to its path.

## Where things are

| Path | Contents |
|---|---|
| `src/engine/game.ts` | Setup, legal moves and `applyAction` |
| `src/engine/state.ts` | The game state |
| `src/engine/steps.ts` | Effect steps and player choices |
| `src/engine/moves.ts`, `zones.ts` | Acquiring, defeating, banishing, drawing and the center row |
| `src/engine/opponents.ts` | Samael and Nemesis |
| `src/engine/score.ts`, `log.ts`, `rng.ts` | Scoring and game end, the log, and the seeded shuffle |
| `src/cards/effects.ts` | What each card does |
| `src/data/` | Card types, rulebook quantities and the list of card sets (`sets.ts`). `cards.generated.ts` is built from the CSV |
| `src/session.ts` | Undo and saving |
| `src/ui/` | The screen. `images.ts` builds every image link |
| `src/ui/account.ts` | The owner's login, and requests to the private storage |
| `src/ui/pictureStore.ts`, `Pictures.tsx` | The owner's private card pictures, and the sign-in window |
| `src/ui/soundStore.ts`, `sounds.ts`, `soundCues.ts` | The private sounds: loading, playing, and which to play when. See [Sounds](SOUNDS.md) |
| `src/ui/Settings.tsx` | The Settings menu |
| `src/ui/cardMoves.ts`, `timing.ts`, `motion.tsx` | Which cards moved where, when, and the animations |
| `src/ui/opponentTurn.ts` | What to show, step by step, when the opponent plays or a Fate banishes cards |
| `src/sw.js` | The copy of the game that the Android app keeps |
| `android/` | The Android app |
| `scripts/` | Card import, automatic player, browser test and image check |

## How it works

1. `scripts/import-cards.ts` turns the rows of every set in `src/data/sets.ts` from
   `ascension_all_sets_cards.csv` into `cards.generated.ts`. Every command above runs it first. To correct a card, edit the CSV.
2. `applyAction(state, action)` returns a new state and rejects illegal actions. `legalActions(state)`
   lists what is allowed.
3. A card effect is a list of steps kept in the state. When a step needs the player, `state.pending`
   holds the options, and `choose` is the only legal action.
4. The screen draws the state and sends actions. A save is only the settings and actions, and
   loading replays them.
5. `state.event` is the current Event, and `state.trophies` the cards in front of the player. `useCard` uses a Trophy or a Soul Gem.
6. A card that enters the center row adds its Fate to `state.fates`. `runSteps` does them once the current
   action is finished. A choice between things that are not cards is a `chooseOne` step, answered with `pick`.

## Rules to keep

- The engine stays pure: no page, network, clock or `Math.random`. Use `randomInt` and `shuffle`
  from `rng.ts`.
- State must survive being turned into JSON and back.
- Helpers in `moves.ts`, `zones.ts`, `steps.ts` and `opponents.ts` change the state they are given.
  Only call them on the copy made by `applyAction`.
- The screen never decides rules. It asks the engine.
- Automatic tests never contact the image site or the picture storage.
- The storage's secret key never goes in the game or the repository. Neither do card pictures or sounds.
- Changing the order of random draws, or what is legal, breaks old saves. If you do, raise
  `SAVE_VERSION` in `session.ts`. `tests/sets.test.ts` loads games saved in 0.2, 0.3 and 0.4 to catch this.

## Common changes

**A card effect:** edit its entry in `effects.ts`. Combine existing steps if you can. A new kind of
step goes in `steps.ts`, and one that asks the player also needs a prompt in `src/ui/text.ts`. Cards
whose text is not a plain gain or draw need a test in `SPECIAL` in `tests/effects.test.ts`; a check
fails if one is missing.

**An opponent:** add it to `OpponentMode` in `state.ts`, `OPPONENTS` in `opponents.ts`, `src/names.ts`
and the start screen in `App.tsx`. Then add it to `tests/random-games.test.ts`.

**A card set:** add it to `SET_IDS` in `types.ts` and to the end of `SETS` in `sets.ts`. Then put it in one of the
`PACKAGES` there, or give it one of its own with a note in `App.tsx`. The start screen, saves and center deck follow from
that. A package starts switched off unless it is `suggested`. A saved game may have a mix of sets that no package gives. Then add an effect and a test for
each card. See "Adding other sets later" in the handoff. A new set must not change the deck of a saved game that does not
use it.

**A set that reprints cards**, such as Eternal: two sets can have a card with the same ID, and `CARDS` then holds both
versions. `printing()` in `state.ts` picks the one to use from the sets in play, and `definition()` is how
everything else reads a card. Effects belong to the ID, so all versions share them.

**An Event:** what it does while it is current is wherever `currentEvent()` is asked for. Call `logEventEffect` there, so
the screen can show that it did something. What the Fanatic does with it is the Event's `trophy` in `effects.ts`.
`state.eventPile` is null unless the Events have their own pile.

**A Soul Gem:** its card type is `soul gem`, and its ID starts with `gem-`, because the Hero of the same name is another
card. `gainGems` in `zones.ts` takes them from the pile.

## Private card pictures

They are in the private `card-images` bucket of a Supabase project, and only its one user can read them.
`account.ts` talks to it with plain requests. The project address and publishable key in that file are
meant to be public: access is decided by the bucket's policy (`SELECT` on `storage.objects` for signed-in
users, that bucket only), and sign-ups are off.

- Files sit at the top of the bucket, named after the card's ID: `lunar-stag.png`. PNG, JPG and WebP work.
  Soul Gems start with `gem-`: `gem-wolf-shaman.png`. Eternal's versions end in `-eternal`: `shadow-star-eternal.png`. Without one, the other set's picture of the card shows.
- Pictures of Events are sideways. The strip on the table shows a band from the middle.
- To replace a picture, upload it under the same name. Devices fetch it again at the next visit.
- Order: private picture, linked scan (not in the public build), text card. The game never waits.
- The tests use a stand-in. Signing in to the real project has to be checked by its owner.

## Releases

1. Set the version in `package.json` and `package-lock.json`: `npm version <version> --no-git-tag-version`.
2. Add the changes to `CHANGELOG.md`.
3. Run `npm test`, `npm run typecheck`, `npm run build` and `npm run test:browser`.
4. Commit, then tag it: `git tag -a v<version> -m "Version <version>"`.

## Putting the game on GitHub Pages

`.github/workflows/pages.yml` tests, builds and publishes the game on every push to `main`. If the
type check or a unit test fails, the site stays as it was. The browser games are not part of it, so run them
before pushing. To set it up once: repository **Settings > Pages > Source: GitHub Actions**. To publish
without a push: **Actions > Deploy to GitHub Pages > Run workflow**.

That build sets `VITE_SCANS=off`, which leaves out the card scans and their switch, so visitors only see
text cards. There is no permission to show the scans publicly. A normal build still has them.

## The Android app

`android/` is one screen that shows the GitHub Pages site. A push to `main` therefore updates the app too, without a new APK.
So that it starts without a connection, the page registers `sw.js` when the browser calls itself `AscensionApp`. The build writes
that file from `src/sw.js`, with the page and the list of its files in it. Visitors with a browser never get it. `androidApp` in
the browser test covers this.

Only a change in `android/` needs a new APK, installed by hand. Raise `versionCode` in `android/app/build.gradle`, then, with the
Android SDK, JDK 17 or newer and Gradle 8.14:

```
cd android
ASCENSION_KEYSTORE=<file> ASCENSION_KEYSTORE_PASSWORD=<password> gradle assembleRelease
```

The signing key is the owner's and never goes in the repository. Android only accepts an update signed with the same key. Without it,
the app has to be removed first, which also deletes the saved game.

## Claude design skill

`.claude/skills/ui-ux-pro-max/` is a copy of [UI/UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill)
2.15.0 (commit `c5bf3c9`, MIT license), without its own tests. Claude Code loads it for interface work. It needs Python 3
and is not part of the game. To update it, copy the same folder from a newer release and keep the `LICENSE` file.
