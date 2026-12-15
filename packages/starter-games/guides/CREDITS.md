# Guide art and voices

The portraits and sprite sheets for Tumble, Wren, Juniper, Bramble, and Pebble were generated for XploreOS.

The spoken lines were generated with ElevenLabs. Voice names and ids, from `VOICES.md`:

# XploreOS guide voices

Generated 2026-12-15 with the ElevenLabs connector (creative_generate_speech), model `eleven_v4`, 1 take per line, plain text (no audio tags).
Source lines: goldsziggy/XploreOS @ cursor/games-phase-1-4f3a, packages/starter-games/guides/<guide>/guide.json (53 lines per guide, 265 total).

## Voices
| Guide | ElevenLabs voice | voice_id | Notes |
|---|---|---|---|
| Tumble (badger) | Daniel - Mature & Friendly | DMdYGDPmtQNI1J80ZQ6j | warm mid-pitch adventure/story voice |
| Wren (songbird) | Emmaline - young British girl | nDJIICjR9zfJExIFeSCN | light, quick, inquisitive; British accent |
| Juniper (otter) | Lulu Lollipop - Sweet & Bubbly Girl | ocZQ262SsZb9RIxcQBOj | bright, energetic, playful |
| Bramble (dragon) | Aaron - Conversational American Male | B6uUx2p7cRgxseOUyP6P | youthful, earnest; not very gravelly (closest clean option) |
| Pebble (tortoise) | Michael Moody - Grandfatherly and warm | PerZoH0r6nxBZXCoIPpv | low, warm; slowed 8% (ffmpeg atempo 0.92, pitch kept) |

All library voices, none cloned or celebrity. Runner-ups auditioned (see _audition/): Jacob L (Tumble), Ayla (Wren), Teddy Twinkle (Juniper), VALF (Bramble), Grandfather Joe (Pebble).

## Settings
- Same for every guide: model eleven_v4, generations_count 1, no audio tags. The connector does not expose stability/similarity/speed, so those are ElevenLabs defaults.
- Post-processing (ffmpeg): trim leading/trailing silence (-45 dB, keep 40 ms head / 120 ms tail), gain to -16 LUFS integrated, peak limiter at -2 dBFS, mono, 48 kHz, Opus 48 kbps VBR in Ogg.
- Result: integrated loudness lands between about -16 and -18 LUFS per clip (Bramble's voice is peaky; a few clips sit near -19). Peaks max out around 0 dBFS after Opus encode.
- Raw unprocessed MP3s are kept in _raw/<guide>/<id>.mp3 (44.1 kHz, 128 kbps) in case you want to re-process.

## Line ids and files
Ids follow the line's position in `guide.json`:
- `<bucket>-<NN>`, NN = zero-based index in lines[bucket] (greet, cheer, hint, think, timeup, mistake, comingSoon), e.g. cheer-02.ogg
- `places-<key>`, e.g. places-verse.ogg
- `subjects-<subject>-<NN>`, e.g. subjects-math-01.ogg
Each guide ships 53 ogg files and a `voices/voices.json` mapping id to file, spoken text, duration, and loudness. The game plays those clips and falls back to speech synthesis when a file is missing or a `{name}` / `{place}` line was filled in with different words.

## Placeholder lines (10 clips)
greet-00 and comingSoon-00 in each guide contain {name} / {place}. The clips say "Hi there" / "That place" instead (see voices.json "template" vs "text"). Use the clip only when you don't need the name, or fall back to speechSynthesis.
