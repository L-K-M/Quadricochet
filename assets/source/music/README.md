# Jukebox music sources

Two instrumental recordings dedicated to the public domain under CC0 1.0,
played in turn by `src/audio/music.ts` like a jukebox in a 1960s arcade.
Each license was read on the item's own page on 2026-12-04. The files here
are the unmodified downloads; the runtime Opus and WAV derivatives and their
hashes are recorded in `assets/manifests/assets.json`.

| File                         | Title         | Artist                  | License page                                                      |
| ---------------------------- | ------------- | ----------------------- | ----------------------------------------------------------------- |
| `rhapsody-rock-and-roll.mp3` | Rock and Roll | Rhapsody (Jason Thomas) | https://freemusicarchive.org/music/rhapsody/single/rock-and-roll/ |
| `doge-catchy-swing.mp3`      | Catchy Swing  | Doge                    | https://opengameart.org/content/catchy-swing                      |

Both were loudness-matched to about -19 LUFS with FFmpeg 9.0.2. The rockabilly
track was mastered very loud (-5.3 LUFS integrated), so its derivative is
14.7 dB quieter; the swing track needed 2.4 dB. Attribution is not required
but is kept here and in the manifest as provenance.
