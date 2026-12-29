# Sounds

The game has no sound files of its own. The sound effects belong to a publisher, so they are kept as the private
card pictures are: in the owner's Supabase storage, and heard only after signing in. **Never put a sound file in this
repository.** A test fails if there is one.

## Where the files go

In a folder named `sounds` at the top of the `card-images` bucket: `card-images/sounds/draw.mp3`. The rule that
lets the owner read that bucket covers its folders too.

- MP3 works in every browser. M4A, WAV and OGG are read too, but not everywhere.
- `draw-2.mp3` is another version of `draw.mp3`. They take turns. A name may have up to nine versions.
- To replace a sound, upload it under the same name. Devices fetch it again at the next visit.
- A moment without a file is silent. The owner chose to leave out `win`, `lose` and `extra-turn`, to match the Steam game.
  Uploading one of them is enough to hear it.
- The files should be equally loud, and start without a pause. `SOFTER` in `src/ui/sounds.ts` holds some of them back.

## Names

| Name | When it is heard |
|---|---|
| `play-card`, `play-construct` | You play a card. A Construct is heard when it lands |
| `acquire`, `acquire-construct` | A card becomes yours |
| `defeat-` and the card's ID | You defeat that Monster: `defeat-mephit`. The same ID as its picture |
| `banish` | A card is banished |
| `trophy` | You banish a Trophy for its effect |
| `draw` | Each card you draw |
| `discard` | Cards go to your Discard Pile, once |
| `shuffle` | A pile is shuffled into a deck |
| `honor`, `runes`, `power` | You gain some |
| `copy` | A card copies a Hero |
| `fate` | A card's Fate happens |
| `row-card` | A new card enters the Center Row |
| `event-enlightened`, `event-lifebound`, `event-mechana`, `event-void`, `event-monster` | A new Event. The last one is for Events without a faction |
| `event-helps-enlightened`, `event-helps-lifebound`, `event-helps-mechana`, `event-helps-void`, `event-helps-monster` | The current Event does something for you |
| `gem-arrives`, `gem-breaks`, `gem-fades` | A Soul Gem comes, is used, or was not used in time |
| `end-turn`, `extra-turn` | You end your turn, or take another |
| `opponent-takes` | Your opponent takes or discards a Center Row card |
| `nemesis-trigger` | The Nemesis' trigger card is shown |
| `lose-card` | The Nemesis makes you discard, or steals Honor from you |
| `win`, `lose` | The game is over |

## How it works

- `soundCues.ts` lists the sounds of a move and their times, from the same timetable as the animations (`timing.ts`).
  The engine knows nothing about it.
- `sounds.ts` plays them with the browser's Web Audio. Skipping drops the sounds that have not begun, and fades those
  longer than a second. Undo stops everything. Browsers allow sound only from the first click on.
- `soundStore.ts` downloads all of them after signing in, unless Sound or Animations is Off, and keeps them on the device.
- On an iPhone, the silent switch mutes the game.
