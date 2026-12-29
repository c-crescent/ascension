# Developer guide

TypeScript, Vite and Preact. There is no backend. Read the
[handoff](SIMULATOR_HANDOFF.md) for the rulings behind each card and the owner's decisions.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the game locally |
| `npm test` | Unit tests, including 1,000 random games per opponent |
| `npm run typecheck` | Checks types. `dev`, `build` and `test` do not |
| `npm run build` | Builds the site into `dist/` |
| `npm run test:browser` | Plays full games in Chromium with stand-in pictures. Add `-- <folder>` for screenshots |
| `npm run check-images` | Checks the 53 real image links. Run it by hand only, to go easy on the site |
| `npm run play-game -- 7 nemesis` | Prints an automatic game: seed, then `samael`, `nemesis` or `nemesis-hard` |

The browser test needs Chromium: `npx playwright-core install chromium`.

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
| `src/data/` | Card types and rulebook quantities. `cards.generated.ts` is built from the CSV |
| `src/session.ts` | Undo and saving |
| `src/ui/` | The screen. `images.ts` builds every image link |
| `src/ui/cardMoves.ts`, `motion.tsx` | Which cards moved where, and the animations |
| `src/ui/opponentTurn.ts` | What to show, step by step, when the opponent plays |
| `scripts/` | Card import, automatic player, browser test and image check |

## How it works

1. `scripts/import-cards.ts` turns the Fourth Edition rows of `ascension_all_sets_cards.csv` into
   `cards.generated.ts`. Every command above runs it first. To correct a card, edit the CSV.
2. `applyAction(state, action)` returns a new state and rejects illegal actions. `legalActions(state)`
   lists what is allowed.
3. A card effect is a list of steps kept in the state. When a step needs the player, `state.pending`
   holds the options, and `choose` is the only legal action.
4. The screen draws the state and sends actions. A save is only the seed, opponent and actions, and
   loading replays them.

## Rules to keep

- The engine stays pure: no page, network, clock or `Math.random`. Use `randomInt` and `shuffle`
  from `rng.ts`.
- State must survive being turned into JSON and back.
- Helpers in `moves.ts`, `zones.ts`, `steps.ts` and `opponents.ts` change the state they are given.
  Only call them on the copy made by `applyAction`.
- The screen never decides rules. It asks the engine.
- Automatic tests never contact the image site.
- Changing the order of random draws, or what is legal, breaks old saves. If you do, raise
  `SAVE_VERSION` in `session.ts`.

## Common changes

**A card effect:** edit its entry in `effects.ts`. Combine existing steps if you can. A new kind of
step goes in `steps.ts`, and one that asks the player also needs a prompt in `src/ui/text.ts`. Cards
whose text is not a plain gain or draw need a test in `SPECIAL` in `tests/effects.test.ts`; a check
fails if one is missing.

**An opponent:** add it to `OpponentMode` in `state.ts`, `OPPONENTS` in `opponents.ts`, `src/names.ts`
and the start screen in `App.tsx`. Then add it to `tests/random-games.test.ts`.

**A card set:** see "Adding other sets later" in the handoff.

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
