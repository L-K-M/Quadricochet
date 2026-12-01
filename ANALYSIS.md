# Quadricochet — analysis and future work

Quadricochet is a browser-delivered, four-player shared-table pinball game:
one landscape 16:9 machine, real 3D rigid-body physics, simultaneous local
play, and a practice mode. This document consolidates the design review, records
what the current pass completed, and lists the remaining shovel-ready work.

Status: the playable greybox is imported to `main` (`651a917`). Typecheck, lint,
format, unit, physics, browser, table validation and the baked drain check pass.
Ramps, the RETURN/CROSSFIRE diverter, the drop-bank lock, multiball and the
eight-ball cap are not installed; production art and audio are still draft.

## Completed in this pass

- Imported the playable baseline and repaired the release gate. The preserved
  collider filter used a `RAPIER.Collider` type predicate without importing the
  namespace, so `npm run typecheck` and `npm run build` failed; the baseline also
  carried temporary debug scripts and unformatted scaffolding. Main now contains
  the type fix, the formatting cleanup and refreshed code-built asset hashes.
- PR #18, "Polish lobby, settings and overlays": responsive four-up/two-up seat
  grid; the control-test line no longer orphans a key; two-column settings with a
  sticky footer and compact gamepad grid; readable key labels; explicit button and
  select styles; a solid overlay backdrop; a development-only greybox disclaimer.
- PR #26, "Show score breakdown and identity legend": per-player points breakdown
  on results; identity legend on pause and results; screen-reader group and timer
  labels; identity and ball-count tooltips.

## Current capabilities

Implemented and tested: the shared four-corner crowned table; 16 flippers (two
sides, upper and lower, per corner); shooter lanes, plungers and flaps; pop
bumpers; slingshots; drop-target banks; spinner rotors; side kickers; the hidden
return sump; practice and competitive flows; a lobby with device assignment,
control testing and remapping; persistent settings; a diagnostic replay recorder
and verifier; fixed-tick physics with determinism and replay fixtures.

Not implemented: ramps and the RETURN/CROSSFIRE diverter; the spinner route
toggle; the drop-bank lock and two-lock multiball; the eight-ball cap; production
art and audio; a replay playback UI; the eight-ball performance gate; the human
playtest.

## Measured baseline

| Check                                              | Result                                                                                                        |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                | pass                                                                                                          |
| `npm run lint`                                     | pass                                                                                                          |
| `npm run format:check`                             | pass                                                                                                          |
| `npm run test:unit`                                | 211 tests pass                                                                                                |
| `npm run test:physics`                             | 94 files, 1038 tests pass                                                                                     |
| `npm run test:browser`                             | 43 tests pass                                                                                                 |
| `npm run table:validate`                           | pass                                                                                                          |
| `npm run table:bake -- --check`                    | pass                                                                                                          |
| `npm run bench:physics -- --ticks 2400 --seed 144` | 1828 ticks/s, p95 0.73 ms/tick, 4-tick group p95 2.85 ms, 4 balls                                             |
| Browser frame sample                               | frame 1.48 ms, simulation 0.95 ms, render 0.41 ms, 156 draw calls, 44.8k triangles, 78 geometries, 8 textures |

The required eight-ball browser gate is not yet measured. CI runs an eight-ball
soak; treat a red soak as a release blocker, not a CI nuisance.

## Shovel-ready backlog

Each item is independent, bounded and testable. Order is rough priority.

### B1. Reduce per-microstep allocations

`src/simulation/game.ts` allocates two ball-state `Map`s, a `sweeps` array, a
`feedBalls` array, a fresh translation array per drop bank and a
`serviceOverflowWaiting` scan for every microstep (four per tick, four ticks per
frame). Reuse maps and arrays across microsteps. Risk: medium. Acceptance:
`npm run test:physics` and the determinism tests pass; `bench:physics` does not
regress and improves with eight balls.

### B2. Make reduced effects real and add ball trails

`preferences.reducedEffects` is stored and rendered but never read. Implement it
and add the trails it gates: a short controller-colored trail per ball, disabled
when the preference is on. Risk: low to medium. Acceptance: a browser test toggles
the preference and asserts the trail is absent; reduced-motion users get no
transitions.

### B3. Add score callouts

Big events (bank complete, attack drain, multiball, ramp) currently produce only
audio. Show a brief, non-interactive callout so players can read what happened
without watching the score. Risk: low. Acceptance: a browser test triggers a
score event and asserts the callout text; the callout never blocks input.

### B4. Practice statistics

PLAN §2.1 asks practice to show training points and statistics. Add per-feature
hits, shots, drains and saves to the practice HUD or a practice summary. Practice
drains are deliberately absent from the competitive ledger, so count them in the
simulation or a practice-only accumulator. Risk: medium. Acceptance: a practice
session shows the counters and they match the physical events.

### B5. In-game help overlay

The rules live in a lobby `<details>`. Add a pause-menu or keyboard-triggered help
panel that shows the controls, ownership rules and scoring table without leaving
the match. Risk: low. Acceptance: the panel opens and closes, traps focus
correctly and does not advance the simulation.

### B6. Gamepad button prompts

The lobby test line always shows keyboard codes. When a gamepad is assigned, show
its button labels instead. Risk: low. Acceptance: assigning a gamepad changes the
prompt; the keyboard prompt remains for keyboard seats.

### B7. Replay theater

The recorder and verifier exist, but there is no playback flow. Add a local
playback view that drives a recording through a fresh simulation and renders it
from the overhead camera, with play/pause and a timeline. Risk: high. Acceptance:
the production browser replay fixture plays a recording to the same final state.

### B8. Accessibility: colorblind palette and high contrast

Identity uses color plus shape, which is good, but there is no colorblind-safe
palette and no high-contrast mode. Add a palette preference and verify contrast.
Risk: medium. Acceptance: a palette toggle changes the identity colors and
contrast checks pass.

### B9. Settings cleanup: music and reduced effects

The music slider has no track and the reduced-effects toggle does nothing (see
B2). Either implement a generative ambient loop and the reduced-effects path, or
remove both controls and their preferences. Risk: low. Acceptance: every visible
setting has an effect.

### B10. Terminology consistency

The app mixes "Exit to lobby", "Abandon match", "Return to lobby" and "Reset
practice". Pick one vocabulary and update tests. Risk: low. Acceptance: labels are
consistent and browser tests pass.

### B11. Title screen and branding

The lobby is the first screen; there is no wordmark treatment or start moment.
Add a title panel using the retained wordmark direction, with a clear start
affordance. Risk: low to medium. Acceptance: the title screen renders, is
keyboard-accessible and leads into the lobby.

## Larger efforts

- **L1. Ramps and the RETURN/CROSSFIRE diverter.** The laboratory route work is
  extensive but not integrated. Needs a route, defendability and energy pass.
- **L2. Locks and multiball.** Drop-bank lock, two-lock multiball, reservoir feed
  and the free-ball cap. The core state machine and laboratory hardware exist.
- **L3. Production art and audio.** Replace draft textures and sounds, complete
  the asset manifest, and run the visual and listening review.
- **L4. Eight-ball performance and soak.** Measure the browser at eight balls,
  remove the per-microstep allocations (B1) and make the CI soak green.
- **L5. Human playtest.** Use `docs/validation/control-sheet.md` and
  `docs/validation/human-playtest.md` with a release candidate.

## Novel ideas

- Corner mascots that celebrate scores and flinch on drains.
- A shot power gauge in the shooter while charging.
- An attack-incoming edge glow when an opponent's attributed ball is projected
  toward your drain.
- A results podium with medals and a points breakdown.
- Dynamic table lighting that sweeps with the ball.
- Haptic patterns for score, drain and attack.
- Practice drills with highlighted targets and a shot counter.
- Generative ambient music tied to match intensity, giving the music slider a
  purpose.
- Screen shake on hard hits, gated by reduced effects.

## Risks

- The eight-ball soak and browser performance gate are unverified; the current
  frame budget is measured with four balls.
- The experimental mechanism laboratories are large and mostly uninstalled. Do not
  let them drift into the shipped path without a route and defendability pass.
- The asset manifest has historically hash-pinned UI source files; a source edit
  can break `assets:validate`. Prefer the build fingerprint for source identity.
- Determinism and replay identity are only as strong as the table, rules and asset
  fingerprints; keep them wired into the release build.

## Non-goals

- Changing the physical rules or scoring table; PLAN.md is the contract.
- Replacing the draft art and audio in this pass; that is a production pipeline.
- Online play, accounts, matchmaking, AI opponents and mobile touch controls.

## Appendix: review evidence

The review inspected the full source, tests, scripts and validation docs, and ran
the checks listed above. Key source locations:

- Render loop, HUD, results, pause and input: `src/ui/game-view.ts`.
- Lobby and device assignment: `src/ui/lobby.ts`.
- Settings and preferences: `src/ui/settings.ts`, `src/settings/preferences.ts`.
- Simulation step and mechanism scheduling: `src/simulation/game.ts`.
- Rules, ledger, match clock and attribution: `src/core/`.
- Physics hardware: `src/physics/`; table data: `src/table/`.
- Asset gate: `scripts/validate-assets.ts`, `assets/manifests/assets.json`.
- Browser fixtures: `tests/browser/flow.spec.ts`.

The review also used headless Chromium captures at 1280×720, 1024×768 and
390×844, plus an independent vision-model critique of the lobby, settings,
gameplay, pause and results screens.
