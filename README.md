# Quadricochet

This repository contains a playable development greybox, not a completed game
or release candidate. The shared table, flippers, launchers and several scoring
mechanisms work; ramps, locks, multiball, final presentation and release
validation remain incomplete. See [PLAN.md](PLAN.md) for the full requirements.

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
release it. Escape or the gamepad menu button pauses. Each player needs to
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
