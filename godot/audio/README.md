# Sounds

Copies of the web build's draft mechanical sounds. Godot cannot import the
24-bit extensible-format WAVs of `flipper-recording.wav` and
`rolling-noise.wav`, so those two were converted to 16-bit PCM with FFmpeg
9.0.2 (`ffmpeg -i <source>.wav -map_metadata -1 -fflags +bitexact -c:a
pcm_s16le <file>.wav`; SHA-256
`1798a9a808e9113de6d1bd5258bb8f1515ebde24f35fa7a8fabbcf9c10e2f214` and
`26662b76c725796a97bb8a2deca3afba8f1f976251034718478976e05af3c13b`). The
others are unchanged. Their
provenance, licenses (CC0 1.0 for the foleykit renders and the
BigSoundBank flipper recording; the project's Unlicense for the generated
rolling noise), render recipes and SHA-256 values are recorded in
[`assets/draft-audio/README.md`](../../assets/draft-audio/README.md). None
has been approved as a production sound.

| File                    | Used for                                     |
| ----------------------- | -------------------------------------------- |
| `flipper-recording.wav` | Flipper coil                                 |
| `launch-click.wav`      | Plunger release                              |
| `ratchet.wav`           | Plunger draw                                 |
| `metal-clank.wav`       | Pop bumpers                                  |
| `mech-click.wav`        | Slingshots                                   |
| `target-tap.wav`        | Drop targets                                 |
| `bank-chime.wav`        | Completed bank, made ramp                    |
| `drain-drop.wav`        | Drain                                        |
| `rolling-noise.wav`     | Rolling, looped per ball and scaled by speed |
