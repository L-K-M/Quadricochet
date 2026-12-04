# Quadricochet — analysis and future work

Quadricochet is a browser-delivered, four-player shared-table pinball game:
one landscape 16:9 machine, real 3D rigid-body physics, simultaneous local
play, and a practice mode. This document consolidates the design reviews of
2026-12-01, records what those passes completed or proposed, and lists the
remaining shovel-ready work. PLAN.md remains the specification. Line numbers
refer to `main` at `bb7be50` unless noted and may drift.

Status: the greybox is imported to `main` (`651a917`). The Codex pass adds the
startup/render-contract fix, deterministic browser harnesses, third-party
notices, an eight-ball pressure soak and the lobby/settings redesign (#3,
#4, #7), plus the watchdog-test stabilization (#38). Typecheck, lint, format,
unit, physics, development browser,
production browser, table validation and the baked drain check pass.
**The table does not yet play as pinball:** launched balls still collect
beside the shooter lanes instead of reaching the flippers (§1). Ramps, the
RETURN/CROSSFIRE diverter, the drop-bank lock, multiball and the eight-ball
cap are not installed; production art and audio are still draft.
Other concurrent Codex and LongCat PR sets remain documented below; their
statuses are a snapshot from those passes and should be rechecked before
merge.

## Read this first: the table does not play yet

In a 180 s unattended match, 98% of ball samples sit in the wall-side pocket
between the two shooter lanes of each long side, with zero drains and zero
pops. Opening launches knock down one of the launching player's own drop
targets (+250, the only score anyone gets) and roll back into the pocket. A
side kicker keeps re-kicking them, which also stops ball search from ever
rescuing them. Section 1 has the measurements, the failed parameter fixes and
a proposed redesign. Treat this as the highest priority: the eight-ball soak
can now exercise load, but it does not prove routing; ramps and multiball
cannot be reached, and features such as attract mode would only show stuck
balls.

## Completed and in-flight work

### On `main`

- Imported the playable baseline and repaired the release gate (other pass).
  The preserved collider filter used a `RAPIER.Collider` type predicate
  without importing the namespace, so `npm run typecheck` and `npm run build`
  failed; the baseline also carried temporary debug scripts and unformatted
  scaffolding. Main now contains the type fix and the formatting cleanup.
- Codex #3 fixes the normal game-start crash with a tested renderable-collider
  contract, refreshes the stale code-built asset digests, emits
  `dist/Third-Party-Notices.txt`, integrates the #4 eight-ball soak repair,
  and makes development/production browser tests deterministic on software
  WebGL while retaining a real-watchdog regression.
- Codex #38 starts the real-watchdog test under the deterministic fixture,
  waits for a live simulation, then switches to the real clock before the
  deliberate stall. This removes SwiftShader startup compilation from the
  assertion without weakening the production pause policy.
- Codex #7 adds the lobby/settings visual system, quick practice, explicit
  seat progress, compact settings tabs, a 720p no-scroll layout, favicon and
  browser metadata. It is the main visual direction for those screens;
  overlapping #14/#18 work should be reduced to distinct features.

### Corrections to earlier notes

- The normal startup crash was broader than the removed experimental overflow
  roof: collider-free midpoint sensors and triangle-mesh shooter floors also
  entered the cuboid-only rail/canopy path. #3 fixes the shared contract.
- The old eight-ball soak failure was a harness limitation: one practice
  shooter could not make eight extras live in 2,400 ticks. #4 uses all four
  competitive shooters for short pressure samples. This does not disprove the
  separate table-routing finding in §1.
- The Linux browser failures were dominated by SwiftShader timing and test
  races, not by a broken production watchdog. #3 makes the harness
  deterministic and keeps a real-wall-clock watchdog test; #38 moves the
  clock switch until after startup so that test is stable on slow runners.
- The original 1280×720 lobby scroll is fixed by #7: the page height is 720 px
  and both primary actions are fully in view.

### Open PRs from the Opus 5.5 pass (a stack; merge in order)

Each PR is based on the previous one, so each diff shows only its own change;
merging in order with branch deletion retargets the next PR automatically.

1. **#17 Restore main's CI.** Refreshes the stale code-built asset hashes,
   adds `npm run assets:refresh-code`, and generates
   `dist/Third-Party-Notices.txt` (required by CI and the release workflow).
   #3 already lands the hash refresh and notices; #17's refresh helper is the
   remaining distinct piece.
2. **#6 Fix the crash when a game starts.** `SideKicker.collider` was a
   type-cast `null` for collider-free kickers; the renderer dereferenced it
   and no game could start (32/43 browser tests failed on the imported
   snapshot). Replaces main's filter workaround: the field is honestly
   nullable, the rail list is a tested `staticRailColliders()`, and labs and
   scouts that crashed the same way are fixed. #3 overlaps this fix; compare
   the two contracts before merging additional lab/scout changes.
3. **#9 Prewarm shaders before the start countdown.** PLAN §5.4: placeholder
   maps so late artwork never recompiles a shader, `compileAsync` before the
   countdown (3 s cap), split shared plain/instanced materials (−17%
   `render()` CPU). Also cut CI browser failures under software rendering from
   18 to 11.
4. **#14 Give the lobby and settings a native app look.** Design system in
   `src/style.css`, lobby with seat cards in their screen corners around a
   live miniature of the table, preferences-style settings with keycaps, SVG
   app mark and favicon.
5. **#21 Redesign the HUD, pause and results.** Countdown and rematch start
   when every seat is ready (controller-only players could not resume or
   rematch before), identity-colored corner score badges, m:ss clock,
   practice-only HUD, frosted pause sheet, ranked results, owner-colored ball
   markers. Reads `preferences.reducedEffects` for its animations.
6. **#22 Float score changes where they happen.** "+250", "−1000 DRAIN",
   "+2000 ATTACK" at the ball or corner in the scorer's color;
   `ScoreLedger.entriesSince()`.

Superseded: #5 (baseline import; `main` gained the implementation directly).

### Open PRs from the other pass

- PR #18, "Polish lobby, settings and overlays": responsive four-up/two-up
  seat grid; the control-test line no longer orphans a key; two-column
  settings with a sticky footer and compact gamepad grid; readable key labels;
  explicit button and select styles; a solid overlay backdrop; a
  development-only greybox disclaimer.
- PR #26, "Show score breakdown and identity legend": per-player points
  breakdown on results; identity legend on pause and results; screen-reader
  group and timer labels; identity and ball-count tooltips.
- PR #18 also repairs the asset gate. The manifest hash-pinned
  `src/ui/lobby.ts` and `src/ui/game-view.ts` (`ui.wordmark`, `ui.numbers`,
  `ui.arrows`) with exact byte budgets and digests, so the baseline type fix and
  every later UI edit failed `assets:validate`. The per-file pins are removed;
  UI code identity is covered by the build fingerprint, which already hashes
  every source file.
- PR #18 also gates the "Development greybox ..." disclaimer to development
  builds, so a production build no longer tells the player the game is
  incomplete.

**Distinct findings from the other pass.**

- The code-built hash pins, not the artwork, were why `main` stayed red after
  the type fix. #18 removes them for UI code; the physics source pins remain
  and still need `npm run assets:refresh-code` (#17).
- Cradle detection exists (`CradleWatch`) but is not surfaced. A held cradle is
  a legal strategy under PLAN §2.3 and deserves a small HUD indicator.

**Overlap:** #7 is now the main lobby/settings direction. #14 and #18 should
be rebased and reduced to distinct features rather than replacing those
screens. #26 and #21 still overlap `game.css`/`game-view.ts`; choose one
direction per screen and port complementary features such as #26's points
breakdown and legend or #21's auto-resume and corner badges.

### Open PRs from the Claude pass

Independent pass on the same `651a917` baseline. All seven are based on
`main`, are mergeable, and refresh the `ui.numbers`/`ui.arrows` code-built
asset fingerprint so `npm run assets:validate` tracks their `game-view.ts`.
The B-numbers in this section are the Claude pass's local finding numbers.

1. **#11 Readable HUD status and quick mute.** Per-player identity chips and
   scores, a labeled `m:ss` elapsed/time clock, a mode and live-ball-count
   line, and a Mute/Unmute button plus `M` shortcut. Removes the ambiguous
   `2502s` score-plus-clock string (B2 below; complements #21).
2. **#13 Lobby first-run layout and branding.** Branded header with the four
   identity marks, a sticky primary-action bar (Start is on screen at 720p
   and above), and a two-column panel grid. Addresses B11 and the measured
   1013px lobby scroll at 1280x720; overlaps #14/#18.
3. **#19 Launch charge meter.** A per-seat meter that fills from the 65%
   automatic minimum to full while launch is held. Implements the shot-power
   gauge idea in Novel ideas; most useful once practice manual launch is
   fixed (see the practice finding below).
4. **#23 Results detail.** All seven feature counts plus drains and attacks,
   match length, the seeded opening order and the next match's opener;
   complements #21/#26.
5. **#25 In-game help from pause.** A How to play toggle in the pause panel
   with the ownership, drain and attack rules. Implements B5; overlaps #14's
   popover.
6. **#28 WebGL context teardown.** Removes the `webglcontextlost` listener,
   force-loses the context and disposes the renderer on view disposal, and
   routes an unexpected context loss through the fatal-frame path. Fixes the
   context accumulation that a rematch/reset per minute would otherwise
   cause (B7 below). Distinct from the other passes.
7. **#30 Honor reduced effects.** Toggles a `reduced-effects` class and skips
   the per-ball contact shadow sprites. Implements half of B2/B9; the other
   pass's #21/#22 read the same preference for HUD and score-pop animations.

**Distinct findings from this pass.**

- **B7. WebGL contexts accumulate across views.** `GameView.dispose()` called
  `renderer.dispose()` but never `forceContextLoss()`, and every rematch,
  practice reset and lobby return constructs a new `WebGLRenderer`. Browsers
  cap live contexts per page. #28 fixes it; a ten-reset browser run stayed
  error-free with a live context.
- **Practice manual launch is dead.** Every practice base ball is enqueued
  with `reason: "opening"` (`src/simulation/game.ts:498`), and `charge()`,
  `release()` and `autoDue()` all exclude `opening` serves
  (`src/core/shooter.ts:267,309,391`). The practice opening branch then
  auto-launches each occupant as soon as it loads (`game.ts:904-908`), so the
  launch control can never charge in practice; only competitive drain
  returns are chargeable. Fix by giving practice serves a chargeable reason
  or by adding an `allowOpening` path used only in practice, then update the
  shooter and game-core fixtures. This is a rules change, not a UI change.
- **B8. Escape is swallowed by a focused select.** The key handler returns
  early for select-navigation keys before the Escape branch
  (`src/ui/game-view.ts:174-200`), so a player who focused a pause-device
  picker cannot pause with Escape. Minor.
- **B3. Results omitted most features** and **B4. `reducedEffects` was a
  no-op**. The photoreal cabinet UI's ranked results close B3 with #23's
  feature counts. #42 closes B4 with #12's blanket motion opt-out; #30 was
  not merged.
- **B5. Music volume was a no-op** and the quality preset cannot change
  antialiasing without a new view. Music is now closed: a two-record CC0
  jukebox follows the master and music volumes. The antialiasing half is
  still open; see B14.

### Open PRs from the Codex pass (this review)

All four are based on `main` and are independent of the stacks above; they can
be merged in any order, but #20 and #34 both touch `src/ui/game-view.ts` and
the code-built asset manifest, so merge one and rebase the other.

1. **#20 Polish lobby, settings and game presentation.** Dark macOS-style
   design system (custom buttons, selects, sliders and checkboxes), identity
   accents and live control diagrams in the lobby, frosted pause/results
   panels, styled countdown, HUD chips, two-column settings that fits 720p.
2. **#27 Remove dead settings and misleading result stats.** Removes the
   music-volume slider and reduced-effects toggle (stored and exposed, never
   consumed) and their preferences; results now report drains and attacks
   instead of always-zero ramp and multiball counts.
3. **#31 Remove accidentally committed scratch scripts.** Deletes
   `tmp-debug.mjs` and `tmp-shots.mjs`, and refreshes the stale
   `game-view.ts` asset digests so `assets:validate` passes on `main`.
4. **#34 Reduce per-frame telemetry and marker writes.** Samples rolling
   contact telemetry every third frame and skips marker style writes when the
   projected position is unchanged.

### Open PRs from the Codex greybox pass (PRs #8, #12, #15, #24, #36)

A second Codex pass worked from the preserved baseline before `main` gained
the import, so each diff now shows only its own change. All five are based on
the previous one. The pass verified `npm run check` end to end and 45 browser
tests locally on Metal; the CI browser step still fails on the GPU-less
runner (§1.3).

1. **#8 Restore a green release gate.** Refreshes the `ui.numbers` and
   `ui.arrows` code-built digests, adds the missing Rapier import in
   `src/ui/game-view.ts`, formats the checked-in YAML and `CLAUDE.md`, and
   removes two scratch scripts. Overlaps #17 and #31.
2. **#12 Make reduced effects real.** `reducedEffects` disables the per-ball
   shadow sprites and the prefiltered environment reflections and caps the
   pixel ratio at 1; the unused Music slider is removed (the stored
   preference stays for compatibility). Alternative to #27, which removes the
   toggle instead of implementing it; the two conflict textually.
3. **#15 Color code player identity.** One shared glyph/name/color module
   tints the lobby seat legends, the score HUD, the ball ownership markers
   and the results rows. Overlaps #21.
4. **#24 Give the lobby a compact identity.** Header with the wordmark,
   tagline and player color legend; grouped control-check and practice
   panels; emphasized primary action; build version; favicon, theme color and
   description metadata. The lobby document height at 1280x720 drops from
   1013 px to 720 px with no scrolling. Overlaps #13, #14, #18 and #20.
5. **#36 Polish the countdown, results and practice HUD.** A labeled
   countdown replaces the bare number, the winner row is highlighted, ramp and
   multiball counts print only when nonzero, and idle seats are dimmed in
   practice. Overlaps #20, #21, #23 and #26.

**Distinct findings from this pass.**

- **The asset manifest hash-pins three UI sources,** `src/ui/lobby.ts`
  (`ui.wordmark`) as well as `src/ui/game-view.ts` (`ui.numbers`/`ui.arrows`).
  Any edit to either file breaks `assets:validate` until the digest and byte
  budget are refreshed; #8 hit both. `npm run assets:refresh-code` (#17) is
  the durable fix.
- **Mobile and short viewports are usable but wasteful.** `body` uses
  `place-items: center`, so at 390x844 the 390x425 game shell floats with
  about 209 px empty above and below; the playfield is only 374x210. At
  844x390 the shell is 429 px tall and overflows the viewport by 39 px
  because `.game-shell` reserves 11 rem for the HUD and actions. No horizontal
  overflow was found at any tested size. See B16.
- **The countdown overlay was rewritten every frame.** #34 fixed the marker
  and telemetry writes; #36 caches the countdown numeral so the overlay DOM
  changes only once per second.

### Open PRs from the LongCat pass (this review)

Independent of the stacks above, based on `main` (`651a917`), each carrying its
own code-built asset-manifest refresh. They overlap the Opus/Codex/Claude UI
passes; merge one visual direction per screen.

1. **#16 Fit the lobby on 720p.** Compact responsive grid, sticky primary
   actions and clearer ready/test states; the start button is on screen at
   1280×720 (previously y≈948 in a 1013 px page). Addresses the measured
   lobby-scroll finding around B11.
2. **#29 Corner score plates.** Identity shape/color chips, player names and
   tabular scores in the top/bottom HUD, a centered timer, a bottom wordmark,
   and a development-only greybox footer. Overlaps #21/#11.
3. **#32 Results polish.** Winner-first results with chips and a primary
   Rematch action; drains/attacks always shown, ramps/multiballs only when
   non-zero. Overlaps #21/#23/#26.
4. **#33 Pause polish.** Solid dimmed backdrop, full-width primary Resume and
   aligned device rows. Overlaps #21/#18.
5. **#35 Remove no-op settings.** Removes the music slider and reduced-effects
   checkbox (both were never read); keeps the stored preference fields for
   compatibility. Same ground as #27.
6. **#37 Launch power meter.** Per-seat corner meter filling from the 65%
   automatic minimum while launch is held. Complements #19.

**Distinct findings from the LongCat pass.**

- **Render-loop height lookup can throw.** `game-view.ts` computes ball-shadow
  ground height with `collaredHeight`, which throws outside the crown envelope
  (`src/table/crown.ts`). A ball that escapes the envelope would kill the
  session through the fatal-frame path. Guard or clamp it.
- **Spinner sample can throw.** `SpinnerRotor.sample()` throws when
  `|ω|·dt ≥ π`; Rapier currently clamps the extreme spins, but a hard hit that
  exceeded the bound would surface as a fatal frame error. Consider saturating.
- **Drain event id omits the seat.** `game.ts` builds the drain `eventId` from
  ball/tick/microstep and `EventReducer` dedupes on it, so a ball crossing two
  corner planes in one microstep would process only one. Include `seat`.
- **Lobby rAF poll loop can leak.** `showLobby()` starts a
  `requestAnimationFrame` poll per call; only the start/settings transitions
  cancel it. A second `showLobby` without an intervening transition leaves the
  old loop running against a detached root.
- **Vision critique.** A vision model reviewed the lobby, HUD, pause and
  results screens and asked for larger corner scores, a solid pause backdrop,
  winner emphasis and plainer rollover text; #16/#29/#32/#33 address these.

## Current capabilities

Implemented and tested: the shared four-corner crowned table; 16 flippers (two
sides, upper and lower, per corner); shooter lanes, plungers and flaps; pop
bumpers; slingshots; drop-target banks; spinner rotors; side kickers; the
hidden return sump; practice and competitive flows; a lobby with device
assignment, control testing and remapping; persistent settings; a diagnostic
replay recorder and verifier; fixed-tick physics with determinism and replay
fixtures.

Not implemented: ramps and the RETURN/CROSSFIRE diverter; the spinner route
toggle; the drop-bank lock and two-lock multiball; the eight-ball cap;
production art and audio; a replay playback UI; the eight-ball performance
gate; the human playtest. **Not working:** routing launched balls into play
(§1).

## Measured baseline

| Check                                               | Result                                                                                                        |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `npm run typecheck`                                 | pass                                                                                                          |
| `npm run lint`                                      | pass                                                                                                          |
| `npm run format:check`                              | pass                                                                                                          |
| `npm run test:unit`                                 | 216 tests pass                                                                                                |
| `npm run test:physics`                              | 94 files, 1038 tests pass                                                                                     |
| `npm run test:browser`                              | 44/44 development flows pass with software rendering; 47/47 after the UI branch                               |
| `npm run test:production`                           | 11/11 production flows pass                                                                                   |
| `npm run assets:validate`                           | pass after Codex #3 refreshed the code-built digests                                                          |
| `npm run table:validate`                            | pass                                                                                                          |
| `npm run table:bake -- --check`                     | pass                                                                                                          |
| `npm run soak -- --seed 144 --ticks 2400 --balls 8` | pass: peakLive 8, zero recoveries; this is a load fixture, not routing proof (§1.1)                           |
| `npm run bench:physics -- --ticks 2400 --seed 144`  | 1828 ticks/s, p95 0.73 ms/tick, 4-tick group p95 2.85 ms, 4 balls                                             |
| Browser frame sample                                | frame 1.48 ms, simulation 0.95 ms, render 0.41 ms, 156 draw calls, 44.8k triangles, 78 geometries, 8 textures |
| Production build                                    | 5.70 MB JS, 1.98 MB gzip; third-party notices emitted                                                         |

Second sample under heavy concurrent load (several review agents on one host):
756 ticks/s, p95 4.2 ms/tick, four-tick group p95 15.1 ms, 0 recoveries. Treat
the table above as the clean-room number.

The required eight-ball browser gate is not yet measured. CI runs an
eight-ball soak; treat a red soak as a release blocker, not a CI nuisance. The
pressure soak is green, but real eight-ball browser performance and table
routing remain open.

## 1. Make the table playable (highest priority)

### 1.1 Launched balls are trapped beside the shooter lanes

- **Evidence.** In a 180 s unattended match (`GameSimulation(null, 4, 144)`),
  98% of ball samples sit in the wall pocket at x≈±1.175, |z|<0.11; zero
  drains, zero pops; scores come only from each opening ball knocking one of
  its own drop targets. The ownership markers in the browser show the same.
- **Mechanism.** Opening serves always auto-launch at 65% compression
  (`src/core/shooter.ts`, charge ignored for `reason: "opening"`). The ball
  hits target 2 of its own bank at ~0.46 s (banks at u=0.49, s=0.15–0.24 in
  `src/physics/drop-bank.ts:27`, lane axis at s=0.26), rebounds and rolls
  through the 52 mm throat between the two lane ends into the pocket. Near the
  side midpoints the crown slopes ≈9.6% toward the wall but only ≈1.4% toward
  the corners; lanes, feeds and plunger housings enclose the pocket.
- **Lane exit.** A full-charge ball reaches 2.23 m/s on the lane floor, is
  thrown upward by the floor-end/exit-lip seam at u≈0.39 (1.39 m/s), then
  hits the underside of the _open_ flap at u≈0.41 and leaves at
  0.38–0.48 m/s (`src/physics/shooter-lane.ts:139-160`). Ablation by
  disabling colliders: no flap → 0.87 m/s; no lip or flap → 1.63 m/s; no lip,
  flap or targets → even the auto launch leaves. **But in no variant did a
  launched ball reach the table center; it went from the lane to a drain.** So
  fixing the lane exit alone is not enough.
- **Experiments that did not work** (seed 144, unattended):

  | Change                              | Pocket share | Drains | Outcome                                                                |
  | ----------------------------------- | -----------: | -----: | ---------------------------------------------------------------------- |
  | side kicker 0.12 N·s (shipped)      |          98% |      0 | permanent trap                                                         |
  | side kicker 0.20 N·s                |          86% |      8 | mostly trapped                                                         |
  | side kicker 0.28 / 0.36 N·s         |    82% / 45% |  1 / 5 | fatal "Shooter N feed stopped" (§1.2)                                  |
  | passive 20–30 mm post in the throat |        0–13% |     10 | balls wedge between post and lane stop; live search pauses every ~15 s |
  | auto-launch at 80–100%              |       92–93% |    2–3 | ball hits the lane canopy, falls back to the plunger                   |
  | targets disabled                    |            — |      — | 65% launch still rolls back into the pocket                            |

- **Why search never rescues it.** Each midpoint-kicker pulse raises speed
  above 0.03 m/s and adds path length, resetting the 5 s no-progress window
  (`src/core/ball-search.ts:56,67-71`). Do not "fix" this alone: a working
  search would pause the whole match with a fault every few seconds.
- **Approach.** Treat it as table design, in a branch with its own fixtures:
  (a) clear the lane exit (lip top strictly below the floor or merged into the
  floor mesh; real clearance for the open flap), (b) move each drop bank off
  the launch line, (c) re-contour or guard the side-midpoint region so it
  drains toward the corner basins with no concave corner facing up-slope,
  (d) recalibrate the auto-launch so a ball clears the crest, then (e) make
  search use net displacement. Keep PLAN's physical-hardware rules: no
  invisible forces.
- **Done when.** A new fixture runs an unattended 180 s match on all four
  rotations and asserts that launched balls leave the lanes, spend most of
  the match outside the pocket, reach every corner's flipper zone, and drain.
  `tests/match-lifecycle-physical.test.ts` and `match-batch-physical.test.ts`
  gain drain and launch-count assertions (today they pass _because_ nothing
  happens). The existing lane, clearance, backflow and guide-trap fixtures
  still pass, and `npm run soak -- --balls 8` reaches eight live balls.
- The review's scripts were throwaway: trace one ball every 0.25 s, sweep the
  kicker impulse through an environment override, and disable lane colliders
  at runtime (`collider.setEnabled(false)`). They are quick to recreate from
  the numbers here.

### 1.2 A stuck feed ends the session

- Once drains happen (seen with a 0.28–0.36 N·s side kicker), the service
  feed can stop with "Shooter N feed stopped: Feed did not make progress.
  Return to the lobby for service." and the match cannot continue. Likely a
  pocket ball interfering with the feed hardware inside the pocket.
- Approach: reproduce with the kicker override and seed 144, then make the
  feed recover (retry or re-serve) instead of blocking resume.
- Done when: a fixture with balls loitering near the feed completes its serve
  or recovers without a session-ending fault.

### 1.3 CI on `main`

Resolved by Codex #3/#4. The stale code-built asset digests are refreshed and
the build emits `dist/Third-Party-Notices.txt`. Development browser tests use
a fixed 60 Hz fixture clock, production smoke tests use a 50 ms rAF clock,
and the budgets are 60 seconds for development and 120 seconds for production
on software-rendered Linux runners. The real performance watchdog remains
covered by a dedicated low-quality, small-viewport test that starts under
the fixture clock and switches to real time only after the simulation is
live. The eight-ball
pressure smoke now reaches eight live balls across all four shooters.

This makes CI deterministic; it does not establish real-time performance on
a GPU-less runner or prove that balls route into play (§1.1). Keep a separate
GPU/browser performance gate for release.

## 2. Rules and correctness

- **Top/bottom midpoint kickers can never fire.** The collider-free z-axis
  kickers (`src/simulation/game.ts:336-351`) sense around y=0.06; a ball
  resting against those rails has its center near y=0.090, always >0.03 m from
  the line (sense radius 0.02). A ball stalled there (seen at rotation 3:
  (−0.124, 0.089, 0.6615)) triggers a live-search recovery that pauses all
  players. Fix: sense at `crownHeight(x, z) + BALL_RADIUS` and widen the span,
  or give them a real collider. Test with the rotation-3 stall.
- **Practice recoveries relaunch from an unattended corner.** Live-search
  recoveries requeue at the quadrant seat (`game.ts:2117-2118`); in practice
  they should go to `practiceSeat`. One-line fix; needs a deterministic
  stuck-ball fixture.
- **Recovery can revive a drained ball's attacker.** `recoverShooter` and
  `recoverTrough` (`src/core/session-rules.ts:137-142, 170-175`) reuse the
  pre-drain attribution for `normal-drain-return` serves, so a recovered ball
  can relaunch untouched and earn its old attacker another +2000.
  `tests/session-rules.test.ts:49` encodes this. PLAN §2.4 says recovery
  preserves its saved value but also that an untouched launch cannot earn an
  attack bonus: needs an owner ruling before changing.
- **Free +250 on every serve.** The lane exit aims at the player's own drop
  target, so each launch scores without skill (farmable in practice). Resolve
  together with §1.1(b).
- **Launch latency 100–310 ms.** The shooter flap closes after every launch
  and reopens only on release (`game.ts:1306, 2266-2267`); release-to-fire is
  ≥24 ticks, measured 74 ticks when another ball rolls nearby
  (`shooterPathClear` looks 0.25 s ahead). Players will feel an unresponsive
  plunger.
- **Pop/sling contacts during coil cooldown score nothing.** Scoring is
  first-contact only (`pop-bumper.ts:79-84`, `game.ts:442-454`).
- **Replay recording silently stops after ~86 min of practice.** One attempt
  event per tick, each `structuredClone`d and JSON-encoded, hits the 64 MB
  cap; only a note appears.
- **Locks, ramps and the diverter are logic only.** A completed bank lights a
  lock nothing can enter; `Diverter.step()` is never called; ramp, multiball
  and the 8-ball cap are reachable only through `debugExtra`.

## 3. Performance and frame pacing

Measured in Chromium (Metal) on an M4 Max: a frame costs ~2 ms of JS
(simulation 1.3, render 0.4) and draw calls are 156–162 of a 200 budget, so
there is headroom on a GPU.

### B1. Reduce per-microstep allocations

`src/simulation/game.ts` allocates two ball-state `Map`s, a `sweeps` array, a
`feedBalls` array, a fresh translation array per drop bank and a
`serviceOverflowWaiting` scan for every microstep (four per tick, four ticks
per frame). Drop banks, flaps and flippers also allocate THREE temporaries
every microstep, and `cornerFrame()` (pure; memoize) is recomputed 16× per
microstep in `drainPlane()`. Allocation totals ~65 MiB/s in practice and
102 MiB/s with four seats, 86–90% inside `game.step` (Rapier callbacks,
flipper `pose`, `collectFlipperImpulses`). In Node a tick is still fast (p50
0.50 ms, p99.9 0.94 ms, max 5.9 ms with four balls). Reuse maps and arrays
across microsteps. Risk: medium. Acceptance: `npm run test:physics` and the
determinism tests pass; `bench:physics` does not regress and improves with
eight balls.

### Other frame-pacing items

- **Pause policy needs a ruling.** Any single frame gap >250 ms forces every
  seat to re-ready (PLAN timing decision). Suspension gaps already pause via
  `blur`/`visibilitychange`; compositor or GPU stalls still say "could not
  keep up". Options: label suspension gaps separately; or let an isolated
  single-gap pause with all devices present resume through the countdown,
  keeping acknowledgement for the debt and 90% triggers.
- `capture()` allocates ~66 vectors per tick (reuse two snapshots). The
  countdown overlay text was rewritten every frame; #36 caches the numeral.
  Done in #34: `sync()` no longer rewrites marker `left/top` and the two
  custom properties when the projected position is unchanged, and
  `surfaceMotion` contact telemetry is sampled every third frame instead of
  every frame.
- PMREM environment rebuilt on every practice reset/rematch (100–117 ms gap);
  PNG decode on the main thread (use `ImageBitmapLoader`).
- The first frame of play costs about 6× a normal frame because the JIT is
  cold; at 8× CPU throttling the 250 ms debt cap trips 0.4 s into play.
  Consider warming the step path during the prewarm.
- Cheaper shaders: the playfield uses `MeshPhysicalMaterial` (the most
  expensive program to compile); `MeshStandardMaterial` may be enough. Create
  the WebGL context with `alpha: false`.
- 7 of 12 PNG textures in `public/assets/textures` (~14 MB: apron,
  cabinet-panel, corner-identity, cream-phenolic, slingshot-face,
  target-face, bumper-cap-v1) are never loaded but ship in `dist/`. Removing
  them requires updating their manifest entries. The JS bundle is 5.7 MB
  (2.0 MB gzip), mostly Rapier's inlined WASM.

## 4. Shovel-ready backlog (features and UX)

Each item is independent, bounded and testable. Order is rough priority.
Items that need balls in play are marked "after §1".

### B2. Make reduced effects real and add ball trails

#27 removes the dead `reducedEffects` toggle and preference from `main`
(nothing consumed it). #21 and #22 read it for their HUD, countdown and
score-pop animations. Still to do: the trails it gates, a short
controller-colored trail per ball, disabled when the preference is on. Risk:
low to medium. Acceptance: a browser test toggles the preference and asserts
the trail is absent; reduced-motion users get no transitions. #12 is the
alternative to removing the toggle: it implements the render path (shadows,
reflections, pixel ratio) and is the natural home for the trail gate.

### B3. Add score callouts

Big events (bank complete, attack drain, multiball, ramp) currently produce
only audio. Show a brief, non-interactive callout so players can read what
happened without watching the score. #22 floats every score change at its
location with "DRAIN", "ATTACK" and "BANK" captions; a larger, centered
callout for multiball and ramp (after §1) remains. Risk: low. Acceptance: a
browser test triggers a score event and asserts the callout text; the
callout never blocks input.

### B4. Practice statistics

PLAN §2.1 asks practice to show training points and statistics. Add
per-feature hits, shots, drains and saves to the practice HUD or a practice
summary. Practice drains are deliberately absent from the competitive ledger,
so count them in the simulation or a practice-only accumulator. Risk: medium.
Acceptance: a practice session shows the counters and they match the physical
events. Related: persist best scores and a head-to-head record across
sessions.

### B5. In-game help overlay

Done, from #25: the pause panel has a How to play toggle that shows the
same rules text as the lobby (`src/ui/rules-text.ts`) and stays open while
seats ready. The simulation is paused while it is shown.

### B6. Gamepad button prompts

The lobby test line always shows keyboard codes. When a gamepad is assigned,
show its button labels instead. Risk: low. Acceptance: assigning a gamepad
changes the prompt; the keyboard prompt remains for keyboard seats.

### B7. Replay theater and shot of the match

The recorder and verifier exist, but there is no playback flow. Add a local
playback view that drives a recording through a fresh simulation and renders
it from the overhead camera, with play/pause and a timeline. Once that exists,
replay the 3 s around the biggest score swing on Results ("shot of the
match"). Risk: high. Acceptance: the production browser replay fixture plays
a recording to the same final state.

### B8. Accessibility: colorblind palette and high contrast

Identity uses color plus shape, which is good, but there is no
colorblind-safe palette and no high-contrast mode. Add a palette preference
and verify contrast. Risk: medium. Acceptance: a palette toggle changes the
identity colors and contrast checks pass.

### B9. Settings cleanup: music and reduced effects

Done. #27 and #35 proposed removing both controls, but neither was merged.
Reduced flashes and trails now has real behavior (#42, from #12): it turns
off DOM flashes and motion, while render quality stays with the Quality
preset. The music slider now sets the volume of the jukebox, which plays
two CC0 instrumental records in turn while a match is live.

### B10. Terminology consistency

The app mixes "Exit to lobby", "Abandon match", "Return to lobby" and "Reset
practice". Pick one vocabulary and update tests. Risk: low. Acceptance:
labels are consistent and browser tests pass.

### B11. Title screen and branding

#7 adds the lobby wordmark, seat-color hierarchy, quick practice, favicon and
a 720p fit with no scrolling. A separate title/start moment and an attract
mode remain open. Risk: low to medium. Acceptance: the title screen renders,
is keyboard-accessible and leads into the lobby. Attract mode is worthwhile
only after §1.

### B12. Ready and join by pressing launch

In the lobby a seat must test left, right and launch and then click Ready, and
gamepads are assigned with a select. Treat a launch press after both flippers
were seen as Ready, and let an unassigned keyboard layout's launch key or a
gamepad's south button claim the next free seat, so gamepad-only groups need
no pointer. Keep the buttons for mouse users. Risk: low to medium.
Acceptance: browser tests ready and assign seats with key and pad presses
only (tests that press q/w/e then click Ready need adjusting).

### B13. Results insights

A rivalry matrix (who drained whom, from the attack ledger) and a photo
finish highlight when the top two are within one feature's value in the
final 5 s. Complements #26's points breakdown and #21's ranked results.
Risk: low. Acceptance: browser tests with a seeded ledger show the matrix and
the highlight.

### B14. Presentation polish

Tone mapping (ACES or AgX) and output color checks; subtle bloom on lit
inserts; contact shadows; real models or textures for the shooter lanes and
feeds, which still render as grey boxes; a drain flash at the defending
corner; toolbar icons for Pause, Fullscreen and Exit with keyboard shortcuts
in tooltips. Risk: medium (performance on low-end GPUs). Acceptance: frame
budget and draw-call budget hold; screenshots reviewed.

### B15. Surface a held cradle

`CradleWatch` already detects a legal held cradle for ball-search suppression,
but the HUD never shows it. Add a small indicator on the defending player's
score while a cradle is held, so the strategy is visible to everyone. Risk:
low. Acceptance: a browser fixture holds a cradle and asserts the indicator;
the indicator clears when the ball moves.

### B16. Mobile and short-viewport layout

The game is playable at 390x844 and 844x390 with no horizontal overflow, but
the shell does not use the space well. `body` centers the shell, leaving about
209 px empty above and below a 390x425 shell at 390x844 (playfield 374x210),
and `.game-shell` reserves 11 rem for the HUD and actions, so the shell is
429 px tall at 844x390 and overflows by 39 px. Top-align or scale the shell,
let the HUD wrap on narrow screens, and reduce the reserve on short
viewports. Risk: low. Acceptance: the shell fits the viewport at 390x844
and 844x390 and the playfield is as large as the aspect ratio allows.

### B17. Harden the render loop against out-of-envelope state

`sync()` calls `collaredHeight()` for every visible ball shadow, but that
helper throws outside the crown envelope. A future service route, escaped
ball or geometry change can therefore turn a recoverable presentation state
into a fatal frame error. `SpinnerRotor.sample()` also throws when one step
would rotate through π or more. Clamp or skip shadow-height lookup outside
the supported envelope, and make the spinner safety case explicit with a
saturating fallback or a proven bound. Risk: low. Acceptance: fixtures with a
ball outside the crown and an extreme spinner step render or recover without
a fatal error, while normal alignment tests remain exact.

### B18. Include the seat in drain event identity

Drain event ids omit the seat. The reducer deduplicates by id, so a ball that
crosses two corner drain planes in one microstep could lose the second
event. Include the seat in the id and add a two-plane, one-microstep reducer
fixture. Risk: low. Acceptance: both drain events are processed in stable
order and replay hashes remain deterministic.

### B19. Cancel every lobby polling loop

`showLobby()` starts a `requestAnimationFrame` poll loop. Start and settings
callbacks cancel it, but a second lobby shown from an error path can leave
the previous loop polling a detached root. Tie the frame id to the lobby
instance and cancel it in `dispose()`/every replacement path. Risk: low.
Acceptance: repeated lobby-error-lobby cycles leave one active poll loop and
do not retain detached roots.

### B20. Remove production-facing placeholder copy and empty stats

The game view always shows the development greybox disclaimer, the lobby
hard-codes the missing-features note, and results print zero-value ramp and
multiball counters for features that are not installed. Gate development copy
on `import.meta.env.DEV`, describe current rules without promising future
hardware, and omit stats for absent features. Risk: low. Acceptance:
production DOM contains no greybox disclaimer or empty feature columns;
development diagnostics remain available.

### B21. Add canvas semantics and first-run control reminders

The WebGL canvas has no accessible name or text alternative, and new players
get no in-game reminder of their launch control after the lobby. Add a
concise `aria-label`/offscreen summary for the shared table and a brief
countdown hint per active seat, then fade it without blocking play. Risk:
low. Acceptance: accessibility inspection names the canvas, the hint is
keyboard/screen-reader safe, and it does not obscure the playfield.

### B22. Split the startup bundle and prune unused runtime art

The production build is a single 5.7 MB JavaScript chunk (about 2.0 MB
gzipped), mostly Three.js and Rapier's inlined WASM. Seven shipped PNGs are
never loaded. Move heavy renderer/physics imports behind a lazy game-start
boundary where the static shell can paint first, and remove unused runtime
textures only after updating the manifest. Risk: medium; replay identity and
offline loading must remain intact. Acceptance: the initial JS payload drops
measurably, the game starts without remote assets, `assets:validate` passes,
and the production replay/browser suites stay green.

## Larger efforts

- **L1. Ramps and the RETURN/CROSSFIRE diverter.** The laboratory route work
  is extensive but not integrated. Needs a route, defendability and energy
  pass. Depends on §1.
- **L2. Locks and multiball.** Drop-bank lock, two-lock multiball, reservoir
  feed and the free-ball cap. The core state machine and laboratory hardware
  exist. Depends on §1.
- **L3. Production art and audio.** Replace draft textures and sounds,
  complete the asset manifest, and run the visual and listening review.
- **L4. Eight-ball performance and soak.** Measure the browser at eight
  balls and remove the per-microstep allocations (B1). The CI pressure soak
  now reaches eight live balls, but it is a load fixture, not evidence that
  the table routes balls correctly (§1.1).
- **L5. Human playtest.** Use `docs/validation/control-sheet.md` and
  `docs/validation/human-playtest.md` with a release candidate.

## Novel ideas

- Corner mascots that celebrate scores and flinch on drains.
- A shot power gauge in the shooter while charging (implemented for the
  scoreboard by the Claude pass's #19 and at the screen corner by the LongCat
  pass's #37; a world-anchored version at the shooter remains open).
- An auto-launch countdown in the HUD, and a live lobby control diagram that
  lights the held flippers for ghosting diagnosis.
- An attack-incoming edge glow when an opponent's attributed ball is projected
  toward your drain.
- A results podium with medals and a points breakdown (#21 ranks players and
  highlights the winner; #26 adds a breakdown).
- Dynamic table lighting that sweeps with the ball.
- Haptic patterns for score, drain and attack.
- Practice drills with highlighted targets and a shot counter.
- Generative ambient music tied to match intensity, giving the music slider a
  purpose.
- Screen shake on hard hits, gated by reduced effects.
- A small RETURN/CROSSFIRE lamp above each spinner, wired to the real diverter
  state, so the current route is legible before ramps arrive.
- A brief center "GO" at match start and a soft winner-corner glow on results,
  both suppressed by reduced effects.
- An etched crown emblem at the playfield center that catches the light but
  adds no collider or gameplay force.
- Thin player-color rings around numbered ball markers, preserving the
  number/shape ownership signal while improving scanability.

## Risks

- The table does not route balls into play (§1); every gameplay feature
  downstream of the launch is untested in real play.
- The eight-ball pressure harness now reaches eight live balls, but it does
  not prove that balls route into play (§1); the eight-ball browser
  performance gate is still unverified and the frame budget is measured with
  four balls.
- The experimental mechanism laboratories are large and mostly uninstalled. Do
  not let them drift into the shipped path without a route and defendability
  pass.
- The asset manifest hash-pins code-built assets: `src/ui/lobby.ts`,
  `src/ui/game-view.ts` and eight physics sources (`src/physics/*` and
  `src/simulation/physics/crownWorld.ts`) by SHA-256 and byte budget. A source
  edit breaks `assets:validate` unless `npm run assets:refresh-code` (#17) is
  run. Longer term, prefer the build fingerprint for source identity.
  run. Codex #3 refreshes the current entries directly; the #17 helper remains
  useful. Longer term, prefer the build fingerprint for source identity.
  Every UI PR that touches `game-view.ts` or `lobby.ts` must currently refresh
  those entries. PR #18 proposes removing the per-file pins for the UI
  sources (`ui.wordmark`, `ui.numbers`, `ui.arrows`) in favor of the build
  fingerprint; the physics pins remain.
- Determinism and replay identity are only as strong as the table, rules and
  asset fingerprints; keep them wired into the release build.

## Non-goals

- Changing the physical rules or scoring table; PLAN.md is the contract.
- Replacing the draft art and audio in this pass; that is a production
  pipeline.
- Online play, accounts, matchmaking and mobile touch controls. (Computer
  players for any seat landed later, outside this analysis.)
- Two- and three-player competitive balance (PLAN lists it as later work).

## Process notes

- **The GLM reviewer does not run.** The review job skips with "ZAI_API_KEY
  is not configured", so PRs get no automated review until the secret exists.
- **Concurrent agents.** Several review passes ran concurrently on
  2026-12-01; at least one pushed directly to `main`, and their PR sets
  overlap (see above).
  The Claude pass ran in the same worktree, pushed `main` to the shared
  `651a917` baseline so its PRs would be reviewable, and opened the seven
  independent PRs listed above; its UI PRs overlap #14/#18/#21/#22/#26 and
  need one visual direction per screen when merged.
  The Codex greybox pass worked in a separate worktree on the same repo and
  opened five PRs; another process briefly checked a different branch into
  its checkout, so confirm `git status` and the current branch before
  committing in a shared repository.
  The LongCat pass worked in an isolated worktree off the same baseline, ran
  its own 180 s trap trace and 43/43 browser suite, and opened six independent
  UI PRs (#16, #29, #32, #33, #35, #37) that overlap the other UI passes.
- **Testing tips.**
  - Run Playwright with a private copy of the config on a unique port when
    several checkouts run at once. Vite refuses a second dev server for the
    same directory unless started with `--bypass-lock`.
  - The Codex browser harness opts development tests into a fixed 60 Hz
    fixture clock through `localStorage["quadricochet:fixture"]`. The real
    watchdog test uses low quality at a small viewport, then calls the
    development-only `useRealClock()` fixture after startup.
    Production smoke tests install a 50 ms rAF clock, exactly the simulator's
    twelve-tick frame cap. These harnesses test behavior on software WebGL;
    they do not weaken the production watchdog.
  - Headless screenshots at device scale factor 2 freeze
    `requestAnimationFrame` for 300–367 ms and trigger the intentional
    performance pause; take in-play screenshots at scale 1 or while paused.
  - The dev fixture `state()` reads tick/phase without resetting the
    accumulator. Use it for observations; `advance(0)` resets the scheduler
    and is appropriate only when intentionally re-synchronizing the fixture.

## Appendix: review evidence

The reviews inspected the full source, tests, scripts and validation docs, and
ran the checks listed above. Key source locations:

- Render loop, HUD, results, pause and input: `src/ui/game-view.ts`.
- Lobby and device assignment: `src/ui/lobby.ts`.
- Settings and preferences: `src/ui/settings.ts`, `src/settings/preferences.ts`.
- Simulation step and mechanism scheduling: `src/simulation/game.ts`.
- Rules, ledger, match clock and attribution: `src/core/`.
- Physics hardware: `src/physics/`; table data: `src/table/`.
- Asset gate: `scripts/validate-assets.ts`, `assets/manifests/assets.json`.
- Browser fixtures: `tests/browser/flow.spec.ts`.

Evidence gathered:

- Headless Chromium captures at 1280×720, 1024×768 and 390×844, plus an
  independent vision-model critique of the lobby, settings, gameplay, pause
  and results screens.
- Headless simulations of unattended matches that traced ball positions over
  time, and runtime collider ablation of the shooter lanes.
- An independent render-loop profile in Chromium (Metal): rAF gaps, shader
  program counts, allocation rates.
- An independent rules review of the default game path (scoring, inventory,
  results boundary, determinism, recovery).
- A concurrent Codex pass: `npm run test:browser` 43/43 locally (Metal),
  `npm run test:unit` 211, `npm run assets:validate` after refreshing the
  code-built entries, `npm run bench:physics` clean and under load, and a
  vision-model critique of the polished lobby, settings, gameplay and pause
  screens at 1280×720.
- The Codex greybox pass measured DOM geometry, document overflow and
  per-region pixel averages at 1280x720, 1440x900, 1920x1080, 1024x768,
  768x1024, 844x390 and 390x844, sampled FPS and frame timings in Chromium,
  and ran the full `npm run check` and 45 browser tests on Metal.
- A concurrent LongCat pass: an independent 180 s unattended trace (2–3 of 4
  balls in the wall pocket at every sample, zero drains, scores only from
  drop targets), `npm run test:browser` 43/43 locally (Metal), `npm run
test:unit` 211, `npm run test:physics` 1038, `npm run bench:physics`
  ~1874 ticks/s, `npm run assets:validate` after refreshing the code-built
  entries, and a vision-model critique of the lobby, HUD, pause and results
  screens.
- Codex pass: 44/44 development browser flows under software rendering and
  47/47 after the UI branch,
  11/11 production flows, 216 unit tests, 1,038 physics tests, the full
  eight-ball pressure sample and exact match boundary, plus fresh 1280×720,
  1440×1000 and 390×844 lobby measurements/screenshots.
