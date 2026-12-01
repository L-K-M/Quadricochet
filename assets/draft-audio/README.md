# Draft mechanical sounds

These are unapproved draft source candidates, temporarily integrated into the development greybox. The seven sounds in the table were rendered with [foleykit](https://github.com/rudqlsdla/foleykit) commit `22d71fec0e99d98b115f41df50bf71e63ff66574`. Its [sound license](https://github.com/rudqlsdla/foleykit/blob/22d71fec0e99d98b115f41df50bf71e63ff66574/LICENSE-SOUNDS.md) dedicates rendered audio under CC0 1.0. Those WAV files are 44.1 kHz, 24-bit stereo PCM. The other candidates and their provenance are described below.

| File               | Render recipe                             |
| ------------------ | ----------------------------------------- |
| `mech-click.wav`   | `ui.mech_click`, seed 17                  |
| `metal-clank.wav`  | `mecha.pipe_clank`, seed 19, duration 0.5 |
| `ratchet.wav`      | `mecha.ratchet`, seed 23, duration 0.6    |
| `launch-click.wav` | `ui.mech_toggle_on`, seed 31              |
| `target-tap.wav`   | `ui.mech_tap`, seed 37                    |
| `drain-drop.wav`   | `mecha.pipe_drop`, seed 41, duration 0.6  |
| `bank-chime.wav`   | `ui.mech_success`, seed 43                |

Audition and select suitable cues before calling these production assets. The
greybox maps distinct draft candidates to flipper, launch, impact, target,
spinner, drain and completed-bank cues. Gates, target reset and trough
travel still need coverage, and the final mix remains unverified.

`rolling-noise.wav` is a separately authored, unapproved procedural prototype
generated locally from FFmpeg's seeded pink-noise source, with a band-limited
texture and short fades to avoid hard loop seams. Its input is generated noise,
not a third-party recording. The project dedicates this original output under
its Unlicense terms. It was generated with FFmpeg 9.0.2:

```sh
ffmpeg -f lavfi -i 'anoisesrc=color=pink:sample_rate=48000:duration=3:seed=53' -af 'highpass=f=180,lowpass=f=2200,volume=0.32,afade=t=in:st=0:d=0.015,afade=t=out:st=2.985:d=0.015' -ac 1 -ar 44100 -c:a pcm_s24le rolling-noise.wav
ffmpeg -i rolling-noise.wav -map_metadata -1 -c:a libopus -b:a 64k -application audio -ar 48000 rolling-noise.opus
```

WAV SHA-256: `e448b7b5b57d430b801990bcfb1eae22169a5d825be9f55d2abdc951f39e03e9`.
Opus SHA-256: `a31ce0fd24b439b31ec4ff10374c7d6dda12a82fc8707fdb51712a0662a7a618`.
It has not been auditioned, mixed or approved for release.

`flipper-recording.wav` is an unapproved candidate extracted from Joseph
Sardin and Axeline T.'s [BigSoundBank recording 3607](https://bigsoundbank.com/lord-of-the-rings-pinball-flipper-without-glass-6-hits-s3607.html),
which identifies this exact recording as CC0. The downloaded original is
retained at `assets/source/sounds/bigsoundbank-3607.wav`. The publisher describes
it as six flipper hits recorded without the glass or music. The first isolated
hit was trimmed and gently faded with FFmpeg 9.0.2:

```sh
ffmpeg -ss 0.34 -t 0.44 -i bigsoundbank-3607.wav -af 'highpass=f=40,afade=t=in:st=0:d=0.005,afade=t=out:st=0.405:d=0.035' -ac 1 -ar 44100 -c:a pcm_s24le flipper-recording.wav
```

Original SHA-256: `f82f1ed4cd7d7579f617e903d64a01ce315059c208b500257fb3de0095331b46`.
WAV SHA-256: `be51c1c2b68e84c77cab8bcd689520cc2b430bc50ec6379f004174a48cb3d4be`.
Opus SHA-256: `595859b83baae8570c71b815318c71cf33d8482720eebb7b93a7953586d35cd2`.
It replaces the synthetic flipper cue in the greybox, but still requires
listening and mix approval.

Each WAV also has a draft `.opus` derivative encoded with FFmpeg 9.0.2 using
`-map_metadata -1 -c:a libopus -b:a 64k -application audio -ar 48000`. The
greybox tries the compressed version first and retains the WAV as a decode
fallback. Each derivative carries the same provenance and license as its WAV
source. None has been approved as a production sound.

Two additional publisher-original candidates are retained for later audition;
no derivative has been selected or added to the mix:

- `assets/source/sounds/bigsoundbank-3610.wav`, SHA-256
  `27ae06eb5ec9592929a044118225c5b0ede11a257d46a1461612e7ce7eb219c2`:
  Joseph Sardin and Axeline T.'s [recording 3610](https://bigsoundbank.com/pinball-free-game-sound-electronic-knocker-s3610.html),
  a sampled electronic free-game knock recorded from a pinball machine without
  music. The publisher marks this exact recording CC0. It is not a recording
  of a mechanical coil, and its suitability for a score cue is unreviewed.
- `assets/source/sounds/bigsoundbank-3614.wav`, SHA-256
  `6080f73f4994e8f0ea761f7a1a2f1da10217983f3bfc4b8d0cc3c995c4bbe156`:
  the same authors' [recording 3614](https://bigsoundbank.com/theater-of-magic-pinball-without-glass-gameplay-sounds-1-s3614.html),
  a 22-second, no-music recording of multiple pinball mechanisms. The publisher
  marks this exact recording CC0. It contains mixed events, so no segment is
  treated as a specific mechanism until it has been auditioned.

Both WAVs were downloaded through the publisher's ordinary download form on
2026-11-29. They are retained as original sources, not production approvals.

For audition only, `pinball-knock-v1.wav` and `.opus` isolate the main impulse
from recording 3610. FFmpeg's silence detector found the main sound from about
0.264 to 0.456 seconds; these files include a short lead and tail. This is a
publisher-recorded electronic speaker knock, not an electromechanical coil,
and it is not in the game mix. FFmpeg 9.0.2 commands:

```sh
ffmpeg -ss 0.24 -t 0.32 -i bigsoundbank-3610.wav -af 'highpass=f=40,afade=t=in:st=0:d=0.005,afade=t=out:st=0.285:d=0.035' -ac 1 -ar 44100 -c:a pcm_s24le pinball-knock-v1.wav
ffmpeg -i pinball-knock-v1.wav -map_metadata -1 -c:a libopus -b:a 64k -application audio -ar 48000 pinball-knock-v1.opus
```

WAV SHA-256: `4405fa9c092d611fb0c5ccf88cbc4d4eced93d05bf21b3f01ef22a5bb223b5f7`.
Opus SHA-256: `beead5607e81690d679ad583403286f2f36a925ec5b6ee6f8679578363af777f`.
Audition, event selection and mix approval remain open.
