# Quadricochet

> [!IMPORTANT]
> LLM disclosure: This codebase was written with substantial help from large language models: AI coding agents working from the [`AGENTS.md`](AGENTS.md) brief in this repo.

**Latest release:** v<!-- version -->0.1.0<!-- /version --> · [Download](https://github.com/L-K-M/Quadricochet/releases/latest)

This repository contains a playable development greybox, not a completed game
or release candidate. The shared table, flippers, launchers and several scoring
mechanisms work; ramps, locks, multiball, final presentation and release
validation remain incomplete. See [PLAN.md](PLAN.md) for the full requirements.

## Godot port (Steam Deck)

The game is being ported to Godot 4.7 in [`godot/`](godot/), with the Steam
Deck as the primary target; [PLAN.md §0](PLAN.md) records the decision and
what is left. Run `scripts/godot.sh test` for the headless rules and physics
tests and `scripts/godot.sh export` for the Linux x86_64 build
(`godot/build/linux/quadricochet.x86_64`). `scripts/godot.sh telemetry`
plays four-computer matches on every table and reports the measures that
[docs/design/plan.md](docs/design/plan.md), the plan for making the game
fun, sets targets for. Open `godot/project.godot` in the
Godot editor to play on a desktop; add `-- --demo` to the command line to
watch four computer players. Use `-- --table=<id>` to open a specific table.

| Straight                                  | Diagonal                                  |
| ----------------------------------------- | ----------------------------------------- |
| Midnight Salvage (`midnight_salvage`)     | Solar Observatory (`solar_observatory`)   |
| Temple of the Jade Jaguar (`jade_jaguar`) | Jade Jaguar (`jade_jaguar_centre`)        |
| Iron Colossus (`iron_colossus`)           | Switchback Express (`switchback_express`) |
| Ravenhollow Manor (`ravenhollow`)         | Ravenhollow (`ravenhollow_centre`)        |

In the lobby, use the D-pad or arrow keys. Left and Right cycle through
all eight tables. Up and Down switch between the two rows. On diagonal
tables all four pairs of lower flippers aim at the centre rosette. The
cabinet remembers your choice and keeps a separate Score Attack record
for each table.

Press A on any controller in the lobby to take the next free corner (a Deck
takes its built-in controller and external pads at once), B to leave, Menu to
start a three-minute match, X for the 90-second solo Score Attack, and Y to
practise alone. Empty corners are played by the computer in a match. The
shoulder buttons or triggers work the flippers, hold and release A to plunge,
and Menu pauses. On keyboard, X starts Score Attack and P starts practice.
The keyboard sets below work in both builds.

In Score Attack, your two flipper buttons work all four corners. Two balls
cycle back through your home shooter. Complete three of the four shot goals
for a 2,000-point jackpot. Four times a run, amber arrows light beside a
called shot. Hit it to collect the value on the lower rail before it counts
down to zero. Your best completed run is saved locally.

**Midnight Salvage** is the adventure on the native table. Spin the sonar to find the wreck, drop a target to wake the kraken, then shoot a ramp to raise the bell for 3,000 points. In a match, the shot below each score shows what that player needs next. Each corner keeps its own progress.

## Web build

Quadricochet is a browser-delivered four-corner multiplayer pinball game: one
shared 16:9 machine, real 3D rigid-body physics, four simultaneous local
players, and a one-person practice mode. The first release runs as a static web
build with no backend or network dependency after loading.

Use Node 24.22.2 and npm 11.19.1. Install dependencies with `npm ci`, then run
`npm run dev` and visit the local URL printed by Vite. Run
`npm run check` for the strict release checks: typecheck, lint, formatting, the
unit and physics suites, asset validation, table validation, the baked drain
mesh check and a production build. `npm run check:foundation` runs the same
foundation checks without asset/table validation. `npm run table:validate`
checks the canonical table data. Run
`npx playwright install chromium` once and `npm run test:browser` for the
automated Chromium flows.

The lobby tests each assigned device, illustrates its flippers and launcher,
and provides a simultaneous flipper check. Settings lets each seat remap
keyboard actions and select primary and alternate gamepad buttons; the same
mappings are used in the lobby and game. A flipper held when a new game starts
stays held. Release a launch control carried over from the previous screen
before pressing it again in the new game.

| Seat | Left flippers | Right flippers | Launch |
| ---- | ------------- | -------------- | ------ |
| 1    | Q             | W              | E      |
| 2    | U             | I              | O      |
| 3    | J             | K              | L      |
| 4    | A             | S              | D      |

On a standard gamepad, use the left and right shoulders or triggers for the
flippers and the south face button to launch. Hold launch to charge, then
release it. A seat set to "Touch screen" gets left, right and launch buttons
beside the table: one touch seat splits them between both thumbs, and several
get a cluster on their own side. A seat set to a computer player (Easy, Normal
or Hard) plays itself; a match needs at least one person. Escape or the
gamepad menu button pauses. Each player needs to
confirm readiness before resuming. Tab and Enter are reserved for menu
navigation. Practice is untimed and returns drained base balls to the chosen
corner; a competitive match runs for three minutes and awards points to the
most recent qualifying controller of each ball.

`npm run assets:validate` is a strict release-asset check. It checks
mono/stereo Ogg Opus with a separately hashed WAV fallback and a limited,
non-interlaced PNG subset; unsupported image or audio formats fail validation.
The browser suite decodes a synthetic Opus fixture and the draft sounds, not
approved production audio. `npm run assets:validate -- --draft` checks the
retained draft sources without treating them as approved release assets.
The experimental
`npm run bench:crossover-symmetry` compares reflected laboratory routes across
several entry positions and currently fails. For one case, set
`CROSSOVER_INLET_OFFSET` (in metres) and run
`npm run bench:crossover-symmetry:case`. Passing its centered case does not
establish a playable or verified crossover.

`npm run test:routing-experiment` runs the broader physical routing fixtures
and currently fails 16 laboratory cases: crossfire outlet energy, extension
and defendability, the crossover follower/fork-router arbitration fixtures,
and midpoint recirculation. These are uninstalled experimental mechanisms, not
the shipped game; see `docs/validation/phase-5.md`. `npm run bench:ingress-scan`
is a bounded exploratory scan of candidate inlet height profiles, not a
release or balance test.

`npm run test:service-experiment` exercises the opt-in service hardware and
currently includes a failing 480 Hz sequential handoff. The draft
[control sheet](docs/validation/control-sheet.md) and
[human-playtest form](docs/validation/human-playtest.md) are ready for a real
release-candidate session; they do not contain participant results.

`npm run bench:physics -- --ticks 2400 --seed 144` measures the current
four-base-ball headless simulation and emits a JSON report. It is a development
sample, not the required eight-rolling-ball release performance benchmark.

## Build, test and release

Use Node 24.22.2 and npm 11.19.1, then:

```sh
npm ci
scripts/build.sh
```

`scripts/build.sh` runs the project's typecheck, lint, tests and production build. `scripts/release.sh X.Y.Z --push` keeps the npm version and README marker in step, tags the release, and triggers the tag workflow that publishes the static web artifact.

The complete PR gate is `npm run check`, `npm run test:browser`,
`npm run test:production`, and
`npm run soak -- --seed 144 --ticks 2400 --balls 8`.

### Android

`scripts/android.sh` (or `npm run android:apk`) wraps the production web
build in a [Capacitor](https://capacitorjs.com/) shell and builds a debug APK at
`android/app/build/outputs/apk/debug/app-debug.apk`. It needs JDK 21 and an
Android SDK, found through `ANDROID_HOME` or `android/local.properties`. The
game runs offline from files inside the APK, in landscape and full screen. CI
builds the same APK on every push and uploads it as the `quadricochet-debug-apk`
artifact. Install it with `adb install` or by sideloading. The APK is
debug-signed. Release signing and store publishing are not set up.

`scripts/build.sh --install` runs the normal build, then builds the APK and
installs it on every Android phone or tablet that `adb devices` lists as
connected and authorized. Connect the phone over USB with USB debugging
enabled, and accept the authorization prompt on the phone. Emulators are
skipped; set `ANDROID_SERIAL` to install on one specific device or emulator.
With no phone connected, the script says so and leaves the APK in place. It
finds `adb` in the SDK's `platform-tools` or on `PATH`.

The APK carries two notice files: `assets/public/Third-Party-Notices.txt`
for the npm packages, including Capacitor, and `assets/Android-Notices.txt`
for the AndroidX and other Maven libraries packaged with it. The Android
build generates the second file and fails if a packaged library does not
declare the Apache License 2.0, so a new dependency with another license
needs its notice added first.

On a phone or tablet the lobby starts with Player 1 on the touch screen
against three computer players. Any seat can switch to touch, a keyboard, a
gamepad or a computer player.

## License

Quadricochet's own code, rules, documents and original game data are released into the public domain under the [Unlicense](LICENSE). Runtime dependencies, generated or authored production assets, and engine components keep their own licenses and notices; release artifacts must carry those notices.
