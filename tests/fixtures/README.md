`synthetic-tone.opus` is a short, mono 440 Hz sine wave generated for the
container-validation and browser-decoding tests. It is not a game asset.
It was created with FFmpeg 9.0.2 using:

```sh
ffmpeg -f lavfi -i 'sine=frequency=440:sample_rate=48000:duration=0.08' \
  -map_metadata -1 -c:a libopus -b:a 24k -application audio synthetic-tone.opus
```
