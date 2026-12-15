# Guide packs

A guide pack is one folder under `packages/starter-games/guides/<id>/`. Games load it from `/games/guides/<id>/` and do not hard-code Tumble, Wren, Juniper, Bramble, or Pebble. Drop in another folder with the same files and add its id to `GUIDE_IDS` in `packages/starter-games/_sdk/guide-pack.js` and `packages/shared/src/games.ts`.

## Files

| File | Role |
| --- | --- |
| `guide.json` | Name, creature, catchphrase, theme presence, and the line text. |
| `portrait.jpg` | Still portrait. Used when the sheet is missing, and in the parent guide picker. |
| `sheet.png` | Sprite sheet the game draws. |
| `atlas.json` | TexturePacker JSON hash: `frames`, `animations`, and `meta`. |
| `voices/voices.json` | Line id to recorded clip. |
| `voices/<id>.ogg` | Mono Opus clip for that line. |

`guide.json` points at the sheet and the voice manifest:

```json
{
  "sprites": { "sheet": "sheet.png", "atlas": "atlas.json" },
  "voices": { "manifest": "voices/voices.json" }
}
```

## Sheet

The source sheets are a 6 by 6 grid of 512px cells (3072px square) plus a half-size sheet of 256px cells. The game shows the guide at about 112px in the panel and 128px on the valley map. On a 2015 Retina MacBook Pro that is roughly 224 to 256 device pixels, so the 256px cells are the ones we ship. The 512px sheets and the preview GIFs stay out of the bundle. A decoded 1536px sheet is about 9MB; the 3072px sheet is about 36MB.

`atlas.json` lists `idle`, `talk`, `wave`, `cheer`, `think`, and `walk`. Each animation has `frames` (names into the TexturePacker `frames` hash, or `{x,y,w,h}` rects), `fps`, and `loop`. Feet sit on the anchor in `meta.anchor` (centered, y = 480 of a 512 source cell, including on the half-size sheet). Walk faces right. The hub flips the sprite when the guide walks left.

The renderer plays `idle` by default, `talk` while a line is playing, `cheer` on a successful round, `think` while a puzzle is waiting, `wave` for a greeting and when a guide is picked, and `walk` while the hub selection moves. If the child has reduced motion on, the stage holds the first frame and the walker jumps to the new place. A missing sheet, or an animation with no frames, draws `portrait.jpg`.

## Voices

Line ids are the position of the string in `guide.json`:

- Arrays: `<bucket>-<NN>` with a zero-based index (`greet-00`, `cheer-03`, `comingSoon-00`).
- Places: `places-<key>` (`places-barn`).
- Subjects: `subjects-<subject>-<NN>` (`subjects-typing-02`).

`voices.json` maps each id to `file`, `template` (the `guide.json` text), `spoken` (the words in the clip), and `duration`. `greet-00` and `comingSoon-00` contain `{name}` and `{place}`. Those clips say the generic lines ("Hi there", "That place"). The game plays the clip when the line has no slot, when the slot was not filled, or when the filled text is exactly `spoken`. If a name or place was substituted and the words differ, it uses the shell's existing speech path (`speechSynthesis`, and piper when the shell is running). A missing file uses that same path.

Parent volume and mute are the shell's device controls. On the appliance the system sink already carries that volume, so clips play at element volume 1 and the sink mute silences them. In the browser demo, where the sink is not wired, the game scales the clip and the fallback utterance to `volumePercent` and skips both when muted.

## Checks

`packages/xploreos-agent/src/services/content.test.ts` loads every pack and checks that each atlas animation frame exists in the hash and that every voice-line id maps to a file on disk.
