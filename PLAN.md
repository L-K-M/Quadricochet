# Quadricochet — end-to-end implementation plan

Status: implementation specification; no game has been implemented by this planning task.
Prepared: 27 November 2026. Working title: **Quadricochet**. Tagline: **Four corners. One machine.**

## 1. Purpose, provenance, and repository baseline

This document gives a coding agent enough design, technical decisions, task boundaries, and verification criteria to implement the complete first release without needing the original chat. Read the whole document before starting. Requirements marked **must** are release requirements. Numeric values described as starting values are deliberate design defaults, subject to measured tuning rather than arbitrary replacement.

Inspected checkout: `/Users/lmathis/Documents/GitHub/Quadricochet`, branch `main`, initial commit `6a63728` (`Initial commit`), remote `https://github.com/L-K-M/Quadricochet.git`. At inspection it contained only the existing `LICENSE` (the Unlicense); there was no engine, source code, package manifest, build system, README, plan, or applicable repository/ancestor `AGENTS.md`. Preserve the license and any files added by the user after inspection. Do not initialize another Git repository or replace the checkout with a generated template.

Source discussion: ChatGPT conversation **Four Player Pinball**, ID `6b089420-4608-83eb-bb53-e9bffb3ee152`. The available history contains the naming discussion, an explicitly preliminary name check, the request for an LLM-executable plan, the local checkout location, and the requirement to generate realistic pinball assets using Codex's image skill. Its earliest concept exchanges were not returned by the history reader. Consequently this is a complete implementation specification of the requirements restated in the current request, not a purported verbatim transcript of unavailable turns. Newly chosen rules and dimensions below are labeled as design decisions.

The prior naming discussion considered CrossTilt, Pinball Junction, QuadStrike, Steel Circuit, Flipper Frenzy, Crossfire Pinball, Tiltworks, Flipper Royale, Quadricochet, and Drain Wars. Quadricochet is the selected working title. The earlier preliminary search was inconclusive; this plan asserts no trademark clearance or domain availability and requires no new branding registration.

### 1.1 Non-negotiable concept

- One shared, landscape **16:9**, four-corner multiplayer pinball machine, visible together on one screen.
- A physically contoured, continuous playfield with a raised center and downhill corner basins. Balls can cross the center and travel between all corners.
- Real three-dimensional rigid-body physics, real elevations and gravity, and a fixed overhead camera.
- Convincing physical pinball hardware: rails, ramps, lower and upper flippers, pop bumpers, slingshots, inlanes, outlanes, drains, diverters, drop targets, ball locks, kickers, spinners, launchers, and multiball.
- Mechanical scoring and attacks: aim and time real ball shots; actuate visible gates, coils, and routes. Local simultaneous couch multiplayer is the primary experience.
- Realistic materials and artwork, with **Codex's image skill required for production raster pinball assets**. Production art and collision geometry are separate systems.
- **No magical abilities**, homing balls, spells, invisibly redirected trajectories, per-corner gravity, remote flipper disabling, or arbitrary opponent debuffs.
- **No separate quadrant tables**, quadrant walls, split screen, turn-taking substituted for simultaneous play, or four isolated copies of a conventional table.

### 1.2 First-release boundary and assumptions

The first complete release is a browser-delivered local game requiring no backend or network after the current document and runtime assets have loaded, with exactly four human seats in competitive play and a one-person practice/debug mode. Offline reload/relaunch caching is not promised. Four gamepads are the preferred setup; shared keyboard or mixed keyboard/gamepad assignments are supported. Two- and three-player competitive balance, AI opponents, online play, accounts, matchmaking, servers, mobile/touch controls, native installers, cabinet electronics, a table editor, and additional tables are later work. Automated test drivers are not shipped AI opponents. A successful static build runs without an application backend; installable PWA caching is not a first-release requirement.

Design assumptions introduced here: a 180-second score match, no elimination, four baseline balls and an eight-ball cap, the physical dimensions and scoring values below, and an industrial electromechanical art direction. These were not verified as prior chat decisions. Human testing may change tuning values while preserving the concept and acceptance gates. The machine is plausible virtual engineering, not a build-ready physical cabinet or a manufacturer-certified simulation.

## 2. Player experience and complete rules

### 2.1 Session flow

`Boot → asset loading → title → lobby/input check → ready → 3-second countdown → 180-second match → results → rematch/lobby`.

The lobby shows four numbered corners, device assignments, an illustrated control test, and a ready state. A device cannot control two seats accidentally. Each keyboard seat is explicitly assigned and tested. All four seats must be ready for a competitive match. Practice can start with one seat and a chosen corner; unattended corners retain the same physical geometry, without pretending this is a balanced four-player match.

Practice is untimed, defaults to one base ball, and optionally starts with two to four for mechanism training. Every practice drain returns the same base token to the selected player's shooter, regardless of drain corner; unattended flippers rest. Show training points/statistics without rankings or drain penalties. All physical mechanisms and ordinary lock safety conditions remain the same, so the two-lock multiball path requires at least four available balls. Extra tokens still retire on drain and the cap remains eight. Practice has pause/reset/exit and an elapsed clock, with no automatic result boundary. Competitive rules always use four base tokens; practice is an explicit rules preset, not a physics fork.

In competitive play, one ball starts in each corner's visible shooter trough. Initial launches are staggered by 29 simulation ticks (about 121 ms), in a seeded order rotated between rematches. Start the match clock on the first launch, with all launch paths unobstructed before the countdown. Automatic opening launches use the same calibrated physical launcher as manual releases. No seat can indefinitely withhold the opening ball. In practice, queue the preset's one to four base balls at the selected seat's trough, physically launching one at a time as its shooter clears; start the elapsed clock on the first launch. The competitive four-corner opening sequence does not apply to practice.

The objective is the highest score at the end of 43,200 simulation ticks (180 × 240). Defend the drain at your corner, return balls to the shared center, score on real features, steal ball ownership with your flippers, and send dangerous shots toward opposing corners. Everyone plays continuously. Scores may be negative; there is no elimination. Equal highest scores produce a shared win; no extra sudden-death mode is required for release.

Automatic launches use a calibrated 65% spring-compression setting initially, then a fixture-validated fixed value in the rules configuration. Manual charge ranges from the minimum reliable lane-clear power to full compression. Record spring constant, compression, mechanical losses and resulting exit speed; no unspecified random launch strength is allowed.

Competitive active tick indices are exactly `0…43199`, the half-open interval `[0,43200)`. Opening launches occur at ticks 0, 29, 58 and 87 in the selected order. Finish tick 43199's ordered events, then enter Results before any tick-43200 gameplay events can occur; freeze the ledger, disable new launches/scoring and allow up to three seconds of cosmetic physical rundown. Cosmetic rundown cannot change results. Load balls before countdown with launch **paths** unobstructed; a ball correctly occupying its shooter is not an obstruction. Pause freezes all match, mechanical, and recovery timers.

### 2.2 Seats and orientation

| Seat | Screen corner | World signs `(x,z)` | Identity |
|---|---|---|---|
| P1 | Northwest/top left | `(-,-)` | amber, number 1, triangle |
| P2 | Northeast/top right | `(+,-)` | cyan, number 2, square |
| P3 | Southeast/bottom right | `(+,+)` | magenta, number 3, diamond |
| P4 | Southwest/bottom left | `(-,+)` | green, number 4, circle |

Colors are tentative presentation choices. Numbers and shapes must carry the same information without color. HUD text stays upright for viewers facing the screen. Left and right flipper actions mean the player's left and right when looking inward from their corner; show this with moving flipper highlights in the lobby. Mirror transforms must account for handedness.

### 2.3 Ball ownership and credit

Every ball has `lastController: PlayerId | null`. This is scoring attribution, not a physical force or exclusive control of the ball.

1. A physical serve establishes attribution to the serving player when the launcher releases the ball. A new multiball ball uses the player credited with triggering that release. A recovery replacement preserves the previous attribution.
2. A qualifying lower or upper flipper contact transfers attribution to that flipper's player. It must have an actual contact and a positive normal impulse above a calibrated noise threshold; mere sensor overlap or being near a flipper does not qualify. Held-flipper saves can qualify if the ball actually rebounds from the flipper.
3. Neutral rails, bumpers, slingshots, spinners, targets, ball-ball impacts, and automatic kickers preserve attribution. Entering another corner does not transfer it. Captures also preserve it.
4. If different players' flippers hit the same ball in the same exact event timestamp bucket (§4.4), the largest positive contact impulse wins; an exact impulse tie uses stable player ID. Contacts in later timestamp buckets supersede earlier contacts normally.
5. Features award points to the ball's current controller when their eligible scoring event occurs, except spinner turns, which use the rotor's latched driver as specified below. A neutral ball triggers physical devices but produces no player score until attributed.

An unobtrusive numbered marker beside the steel ball communicates attribution. Do not paint the ball into a glowing fantasy projectile. Short trails are optional readability aids and must have a reduced-effects setting.

A failed defensive flipper save still transfers attribution if its contact qualifies, so that defender's subsequent own drain removes the incoming attack bonus. This is intended; add no hidden assist window. A held cradle is legal and can run down the clock, with other shared balls remaining threats. Detect a cradle only with a raised held flipper, supporting contacts in its cradle region, speed below 0.10 m/s and less than 5 mm travel for at least 500 ms; do not label any nearly stationary trapped ball a cradle merely because a button is held.

### 2.4 Initial score table

All values live in a versioned rules configuration, never scattered through rendering or physics callbacks.

| Physical event | Points | Eligibility / debounce |
|---|---:|---|
| Pop bumper activation | 100 | One coil firing, not every contact frame; 100 ms minimum coil interval |
| Slingshot activation | 25 | One switch/coil cycle; 120 ms minimum interval |
| Spinner full revolution | 100 | Accumulated signed angular travel crosses a full turn; no jitter farming |
| Drop target knocked down | 250 | Only the up-to-down transition |
| Complete three-target bank | 1,000 additional | Credited to the completing ball; reset cycle must finish before another completion |
| Complete ramp route | 750 | Ordered entry/crest/exit sequence, correct height and direction; once per traversal |
| Second lock starts multiball | 1,000 | Once per successful two-ball release transaction |
| Ball drains at your corner | −1,000 | One drain transaction, regardless of which ball it was |
| Your attributed ball drains at another player's corner | +2,000 | Award only if attribution is an opponent of the defending seat |

Own-attributed and neutral drains award no attacker points. Lock captures and ball searches have no standalone score. There are no score multipliers or hidden rubber-band bonuses in v1. Features have a shared physical state: a down target is down for everyone. A player does not have a private virtual copy of the same target bank.

Attack-drain credit additionally requires `attackEligible = true`, established by a qualifying flipper contact since the last ordinary/new-ball serve. Opening, normal return and new multiball serves clear this flag; neutral contacts preserve it, and recovery preserves its saved value. Launcher attribution still credits ordinary feature points, but an untouched auto-launch cannot earn an attack-drain bonus. A subsequent opposing flipper contact both transfers controller and establishes that player's attack eligibility. Neutral is valid in imported diagnostic/recovery state even though normal competitive opening balls are attributed.

### 2.5 Mechanical strategy and attacks

The simplest attack is an aimed, timed flipper shot across the crown toward any other corner. Strong clean shots should crest the hill; weak shots can roll back. Ball-ball collisions create shared-table chaos through ordinary physics.

Each corner also has a ramp assembly with a real two-way diverter: **RETURN** feeds its own inlane; **CROSSFIRE** feeds the opposite corner. Opposite mapping is P1↔P3 and P2↔P4. Adjacent corners remain reachable through open-play shots; no route selector or magic aim button is needed.

A crossfire exit must offer a defendable arrival through the receiver's upper/lower flipper region, never discharge directly behind the flippers or into an outlane/drain. Start the mouth around 0.60 m inward from the receiving drain, offset around 0.08 m laterally in its local frame, with a downward/table-tangent discharge around 2 m/s. Tune the actual route to provide at least 200 ms from visibly exiting the route to the last meaningful defensive contact at its maximum legal arrival speed. Achieve that through geometry, passive losses and calibrated mechanical launch energy, not invisible velocity clamping. In paired recorded arrival tests, correctly timed receiving inputs must save/redirect at least 70% of the selected defendable arrivals and improve the rate by at least 30 percentage points over resting flippers. This is a controlled defendability gate, not a promised live-match save rate.

The first full revolution of that corner's physical spinner during a passage toggles the requested route through a visible relay/motor animation. Ignore further toggles until the spinner has been idle for 500 ms, while continuing eligible revolution scoring. A route change is deferred until the junction occupancy sensor is empty. A ball already admitted keeps the latched route. Lamps and small physical arrows show actual and pending route states. A requested motor transition takes an initial 100 ms; the gate cannot move through a ball.

Each spinner latches `driverPlayerId` and source ball ID on a qualifying positive-impulse rotor contact, copying attribution at contact time rather than reading that ball later. Largest impulse wins simultaneous contacts; stable ball ID breaks an exact tie. A subsequent neutral contact latches neutral. Coasting can score for that stored driver after the source ball drains or changes owner. Unwrap rotor angle, accumulate travel in one direction, and subtract a full turn for each awarded boundary. Reversal beyond a 5° noise band resets incomplete angular progress, preventing back-and-forth jitter from farming turns. Idle means speed below 0.2 rad/s for 500 ms; it clears driver/progress and rearms the single route toggle. Test coasting, two different drivers, neutral contacts, reversal, and multiple turns within a microstep.

Completing a corner's three-drop-target bank lights its two-well lock and opens the lock spur for 20 seconds. A valid lock admission takes precedence over the selected ramp output; if capture is unsafe or unavailable, the ball continues along the selected ordinary route. Reset targets after 750 ms only when the bank's moving envelope is clear. Lock admission closes on timeout; already captured balls remain subject to their separate stale-lock timeout. This is a shared physical opportunity that another player can exploit; scoring follows the ball, not the corner label.

Close the mechanism rules as follows. The physical shot order is approach spinner → ramp-entry switch → crest switch → metering pocket/route-commit switch → lock spur or the ordinary RETURN/CROSSFIRE diverter → exit switch. The commit switch latches lock eligibility and route together. Size the protected upstream stopping distance for the maximum permitted entry speed and the gate's complete actuation/settling time, plus a ball diameter; a junction-only occupancy sensor is too late. A physically held ball must be released before a full metering pocket admits another.

Per-lock state machine: `Dark → Lit → OneHeld → Releasing → Cooldown → Dark`. Bank completion in `Dark` starts the 20-second admission window. Further bank completions still score but do not extend or rearm `Lit`, `OneHeld`, `Releasing` or `Cooldown`. `OneHeld` retains the original admission deadline and starts a 12-second first-ball timer; the earlier applicable deadline closes new admissions. A valid second reservation pins its cycle as described below. If no second capture completes, close admission and eject the first ball, then enter the same 15-second cooldown. An empty expired `Lit` returns directly to `Dark`. A successful second capture enters `Releasing` and then cooldown. A lock capture does **not** earn the 750-point ramp-exit award; a normal RETURN/CROSSFIRE exit can earn it once. A later lock ejection cannot retroactively complete the original ramp transaction.

Cooldown is per corner; a single global lock/inventory manager enforces free-ball counts and reservations across all four. Two different corners may each hold a first ball, leaving two free; neither can capture another until a stale ejection or normal return restores capacity. That temporary denial is intended, bounded by the stated timers, and must have a two-concurrent-lock fixture. It is not permission to relax the free-ball rule independently in each lock.

Represent reserved-but-not-captured balls as explicit pending-admission substates. Expiry closes **new** admissions; it never changes a committed physical gate path underneath an incoming ball. An expired, empty `Lit` can return to `Dark` only with no pending admission. Finish or abort a pending first admission safely, then evaluate the expired-window release transition before accepting anything else.

Two captures at the same lock start multiball: the two physically stored balls eject, and two additional balls enter through visible reservoir-fed launcher/kicker paths. The opposite-corner crossfire feed and subsequent free shots supply the attack. A lock must never be represented as disappearing a ball and spawning one elsewhere on the exposed playfield.

No action alters an opponent's controls, changes global gravity, grants invulnerability, moves a ball without an identified mechanical contact, or creates invisible walls. Mechanical impulses are allowed only at real coil/contact regions with recorded activation events.

### 2.6 Ball inventory, drains, lock transactions, and recovery

Use a central inventory manager, separate from point ownership. Competitive play has four persistent **base tokens**, each with at most one associated physical ball or pending serve, and at most four temporary **extra tokens**. Practice uses its explicit base-count preset and may allocate extras only within the same total cap. Tokens identify inventory, not the scoring owner or a permanent home corner. The eight-token hard cap counts rolling balls, shooter balls, captured balls, trough balls, and pending reserved serves. Never refill based only on the number of currently moving bodies.

Ball lifecycle: `Trough → Shooter → Live → Capturing → Locked → Ejecting → Live`, or `Live → Draining → Trough/Retired`. Each token has one state and one stable ball ID; pending serves have no duplicate body. State transitions are idempotent and happen through one inventory API.

- A drain is a crossing into the physical aperture below the playfield at that corner. Main gap and outlanes feed the same corner sump. Above-ramp flyovers are not drains.
- One `DrainConfirmed` transaction first appends the defending seat's penalty, then the eligible opposing controller's attack bonus, if any. Both entries can occur for the same drain and share its stable transaction ID, with distinct reason/recipient keys; neither can repeat. A base return deliberately changes normal-launch attribution to the defending/serving seat, with attack eligibility cleared. This differs intentionally from exceptional recovery, which preserves attribution and eligibility.
- A base ball drains once, gets its points settled once, enters the visible/under-apron return system, and is scheduled after two seconds into the defending corner's shooter in competitive play, or the selected player's shooter in practice. Occupied shooter lanes queue instead of overlapping balls.
- A temporary extra ball retires on drain. It does not schedule a replacement. Inventory therefore returns to four baseline tokens naturally.
- Manual launch: hold launch to compress a spring for up to one second, release to launch; a waiting shooter auto-launches after three seconds. Only one ball occupies a shooter channel at a time. The opening launch is automatic as described above.
- Make lock admission at an upstream decision switch while a real metering pocket can still hold the ball or send it down the open bypass. In one transaction, reserve a free well, the incoming ball's admission, and its contribution to the minimum-live-ball constraint. At least two unreserved freely rolling balls must remain after all pending captures; shooter, reserved, and locked balls do not count. Rejected admissions continue along the physically open bypass.
- For a second admission at one lock, atomically reserve the two extra tokens required for multiball **before changing the gate**. If the total would exceed eight, bypass that ball; do not award a start bonus. Requests follow §4.4's full event timestamp order; capacity reserved earlier in that order is unavailable to later requests. Earlier confirmed drains reduce inventory before later admissions; exact simultaneous admission/drain conflicts use the same documented event-type priority.
- Latch the admitted ball and route through the complete gate/well passage. Move the gate only when its swept envelope is empty, hold the upstream ball physically during the motor stroke, and release only after the selected exit is confirmed. Reserve no longer than two seconds without physical progress. A pre-commit failed/expired admission releases reservations and mechanically returns through the bypass; a post-commit jam follows the watchdog/recovery rule below. Pending extras cannot spawn on an aborted transaction. At capture, consume the existing reservation, never perform a new independent capacity check. Cancel reservations safely on result, disposal, rollback or recovery; pause preserves safe held states and freezes reservation timers.
- Each lock has a cycle ID. Serialize admissions while its first ball is still in transit, so a second cannot be misclassified as another first capture. A second admission accepted strictly before the first ball's 12-second deadline pins that same cycle until the second captures or aborts; the first ball cannot eject into an incoming reserved ball. At the exact deadline, timeout takes precedence over a new admission. If the second aborts, resume the first-ball timeout and eject when due and physically clear. Before the physical commit point an abort uses the open bypass; after that point a jam uses the blocked-mechanism watchdog and same-token recovery, never a fictitious reverse teleport. Test success and abort immediately before/at/after the deadline.
- On a successful second capture, release both stored balls at least 250 ms apart, then the two reserved balls through their physical feeders. Attribute the start bonus and new balls to the second captured ball's controller; existing captured balls retain their controllers. Close the lock admission, clear the bank award state, and run a 15-second cooldown after release. Extra balls have no fixed lifetime; they retire when drained.
- A first lock waiting 12 seconds ejects its stored ball with no bonus unless its cycle is pinned by an accepted second admission; then follow the pinned-cycle completion/abort rule. Every shooter, metering pocket, lock and ejector has its own progress watchdog, including balls in `Capturing`, `Locked` and `Ejecting`. A blocked exit waits for its swept envelope to clear, retries its calibrated coil at most once per second, and enters mechanical search after five seconds without progress. After ten additional seconds, pause for the same-token service recovery below. Clearing the obstacle resumes the physical queue without duplicating a release or bonus. These watchdogs freeze on pause; they cannot be omitted merely because the ball is not `Live`.
- A ball search runs after five seconds without meaningful movement for a live ball, excluding legal captures, cradles, shooter waits, and ordinary slow rolling. Cycle visible coils and gates in a deterministic safe order, without points. Detect movement by travel and state progress, not simply contact count.
- Initial no-progress threshold: a `Live` ball travels less than 20 mm total path length over a five-second window, stays below 0.03 m/s, and changes no legitimate mechanism/route state. A validated cradle is exempt; other nearly motionless contacts are not. Ordinary rolling that exceeds the travel threshold is not searched. Mechanism-held states use their separate progress timers instead. Record feature identity and thresholds so creep traps can be distinguished from intentional rest.
- If mechanical search fails after ten further seconds, pause and show a recovery notice. In the same tick, retire the unreachable body and requeue that same token at a visible service trough; preserve score attribution and award no drain penalty. Log the fault with position, feature, seed, and tick. This exceptional recovery is not normal gameplay and must fail the zero-recovery release soak gate.

Every serve carries a reason and an attribution policy: `opening` and `normal-drain-return` assign the serving seat on the physical launch; `new-multiball` assigns the triggering controller (possibly neutral); `recovery` preserves its saved controller, including neutral, through the service launch until the next qualifying flipper contact. Recovery therefore overrides the normal launcher-attribution rule. Test recovery through an opposing seat's shooter and its first scored switch.

Stored balls eject toward the locking corner's open approach, above its upper-flipper region, using mirrored cup axes and the same clearance rules as ordinary kickers. The two new balls queue through that corner's existing shooter lane, physically fed from the under-apron reservoir. They do not spawn at an opponent's drain. The lock transaction fixes that destination even if the scoring controller belongs to another corner. The minimum-free-ball admission test is evaluated at route commitment against current balls and all pending reservations; later unrelated drains do not revoke a safely committed capture, and those base balls return normally.

The general under-apron return system may abstract conveyor motion while a ball is fully hidden, using a timed inventory path. Captures, exposed ramps, and attack feeds must remain physically continuous and visible. Document this distinction in the implementation; no exposed ball teleport is permitted.

For search, safe means that each gate's swept envelope is empty and a coil's impact/ejection envelope contains only the targeted stuck token, or no ball. Never fire a mechanism directly into an unrelated live/cradled ball as a global search sweep. Defer occupied unsafe devices and retain the blocked-device watchdog. Test that search directly actuates only its target or empty hardware; ordinary downstream collisions after a legitimate ejection remain physical gameplay.

## 3. Table geometry, shared topology, and camera

### 3.1 Coordinates and actual contour

Use SI units. `x` runs left/right, `z` runs top/bottom on screen, and `y` is elevation. The overhead camera uses `up = (0,0,-1)`, so negative `z` is screen north. Global gravity is always `(0,-9.81,0)` m/s².

Starting playable envelope: 2.40 m wide × 1.35 m deep, with `a = 1.20`, `b = 0.675`. This is a game-design scale choice. Start from the continuous crown:

```text
h(x,z) = 0.075 × (1 − (x/a)²) + 0.042 × (1 − (z/b)²),
−a ≤ x ≤ a, −b ≤ z ≤ b.
```

The center is 117 mm above the mathematical corners. Principal edge slopes are about 7.1°, with a combined corner slope around 10°. This supplies outward acceleration through real contact normals and gravity. Do not fake the crown with a flat floor and radial impulses. Add smoothly blended, mirrored local collars around shooter mouths, corner flipper pockets, and drain apertures; avoid abrupt seams and do not flatten entire quarters into separate boards.

The analytic rectangle is the construction envelope, not an instruction to leave inaccessible low corners playable. Seal the extreme mathematical corners behind physical chamfered filler/rail assemblies, with each accessible pocket sloping into its inset drain/outlane sump. In seat-local coordinates below, the accessible ground is inward of the drain boundary (`u ≥ 0`), except the intended falling drain funnel; the triangular exterior region is cabinet/filler, not a ball basin. Remove floor triangles inside each drain polygon and provide contained under-apron sump geometry. Publish height/gradient and release-grid captures proving there is no lower accessible pocket behind a flipper assembly.

The corner pockets are near `(x,z) = (±1.02,±0.51)` m, inset from the outer boundary; tune those positions as a mirrored set. Start main flipper length at 85 mm, width around 25 mm, tip gap around 45 mm at rest, and drain mouth around 60 mm. These are fixture inputs, not final validated CAD dimensions. Flippers must clear the local surface and be aligned to its local plane; their hinge axis is the local surface normal rather than blindly world-up on a slope.

Represent each local collar explicitly in `TableDefinition`: center, tangent-plane height/normal, pocket footprint, blend radius, rim/drain boundary and permitted mechanism envelopes. Start with a planar working patch extending at least one flipper length beyond the swept flipper pair and a 60 mm C1-continuous blend into the analytic crown; bake matched render/collision surfaces and validate derivative continuity. Define the pocket's inward axis opposite that plane's downhill gradient, not automatically along the geometric corner-to-center diagonal. Calibrate the actual canonical sloped corner assembly in phase 1, not only a flat laboratory flipper. Filter powered flippers against balls, not the supporting floor or other fixed hardware; verify their poses are physically clear through the full stroke instead of relying on filtering to conceal mesh intersections. Midpoint perimeter-rail regions also need release-grid tests: provide at least 1.5° along-rail fall toward an open route, or install a visible sensed kicker there, rather than relying on recovery to fix a permanent low-grade stall.

Generate all four corner assemblies by reflecting one canonical assembly across `x=0` and `z=0`. A 16:9 rectangle has equivalent corners under reflection and 180° rotation; **90° rotation is not a valid way to reproduce its corner geometry**. Preserve ramp lengths, clearances, and control handedness under reflection. For each seat, define the pocket's inward direction from its fall line and a right direction perpendicular to it; build device poses in that local frame. When a reflection swaps handedness, remap local left/right explicitly. Bake one quadrant's crown tessellation, reflect vertices and correct winding, and use exactly matching seam vertices on the axes. Uniform diagonals repeated across an unmirrored grid are insufficient evidence of collision symmetry.

### 3.1a Canonical corner starting coordinates

Define `u` inward along the pocket plane, `s` toward the seated player's right, and `n` its upward normal; the drain-mouth center is `(u,s)=(0,0)`. Heights are offsets from the planar/blended surface. Bake these values into the first versioned canonical table data, then tune counterparts together. Footprints must fit the enclosing polygon and clear each other's swept envelopes; these are concrete starting poses, not a claim of prevalidated CAD.

| Canonical feature | Starting pose/footprint in metres | Input/behavior |
|---|---|---|
| Main drain | Aperture `−0.050≤u≤0.015`, `abs(s)≤0.030`, falling funnel below | Defending corner's one drain transaction |
| Lower-left pivot | `(0.110,−0.1086)`; hinge-to-tip-center length 0.085; tip radius 0.0125 | `seat.lowerLeft`; left action |
| Lower-right pivot | `(0.110,+0.1086)`; mirrored lower-left | `seat.lowerRight`; right action |
| Lower rest tip directions | Left `(Δu,Δs)=(−0.0425,+0.0736)`; right mirrored | About 70 mm tip-center spacing and 45 mm **clear** collider gap; 55° inward stroke |
| Upper-left/right pivots | `(0.350,∓0.140)`; 0.070 length; rest tips point inward across their approach lane | `seat.upperLeft`/`upperRight`, paired with corresponding action; mirrored 55° strokes |
| Sling pair | Centers `(0.240,±0.160)`; triangular footprints about 0.100×0.060 | Clear lower/upper strokes and kick away from the actual rubber face |
| Inlane pair | Centerlines near `s=±0.220`, from `u=0.330` to `0.120`, curved into flipper pocket | Guard rails; no straight segment outside the table polygon |
| Outlane pair | Near `s=±0.280`, starting `u≥0.180`, curving to the shared sump | Physical outer boundary and no inaccessible blind end |
| Drop bank | Three faces near `u=0.490`, `s=+0.150,+0.195,+0.240` | Shared down/reset state, local lock arm |
| Spinner / ramp entry | Spinner near `(0.500,−0.170)`; ramp entry near `(0.590,−0.210)` | Ordered entry/crest/commit path; validate ball passage widths |
| Corner bumper pair | Near `(0.460,±0.085)`; initial contact radius about 0.035 | Keep open shootable center paths |
| Lock wells | Outside the ramp's main traffic envelope near `u=0.400…0.600`, positive-s side | Two cups with metering gate, local open-play eject axes |
| Shooter | Along the canonical outer boundary, separately railed, meeting open play near `u=0.500` | At most one shooter occupant; retain queued inventory below apron |

Define upper-flipper rest directions as mirrored unit vectors with a 15° inward component from the cross-lane axis, then rotate a further 55° inward; keep pivot/collider clearance through the entire sweep. The action map explicitly drives `{lowerLeft,upperLeft}` or `{lowerRight,upperRight}` for that seat. The eight independent flipper **actions** test means four seat-local left/right command pairs driving all sixteen physical flippers, not independently controlled upper buttons. Phase 2 must publish all finalized world poses, polygons and route control points before art registration.

Measure clear gaps between actual convex collider surfaces, not endpoint centerlines. A centered 27 mm sphere must pass between resting lower flippers into the drain without clipping either tip. Include rounded-tip radius in the maximum hinge-to-hull reach for swept-motion bounds (about 97.5 mm for the initial lower flipper), and check swept poses for self-intersection.

### 3.2 Topology and hardware inventory

The following is a construction target, refined together in the greybox phase:

| Assembly | Count | Placement and purpose |
|---|---:|---|
| Main lower flippers | 8 | Two at each corner pocket; guard the local main drain |
| Upper flippers | 8 | Two per corner on approach lanes; enable center-crossing and ramp shots |
| Slingshots | 8 | A mirrored pair above each lower-flipper pocket |
| Pop bumpers | 12 | Two on each corner's inner approach plus four around the crown apex |
| Drop targets | 12 | Three per corner, outside a minimum-width open center approach |
| Spinners | 4 | One per corner on a shootable route near the ramp entrance |
| Ramp assemblies | 4 | Each has entry, crest, lock spur, RETURN and opposite CROSSFIRE outputs |
| Main diverters | 4 | One per ramp, with occupancy sensing and two ordinary outputs |
| Lock gates / wells | 4 / 8 | Two actual wells per corner assembly; gated capture spur |
| Lock/return kickers | As required | At least one lock ejector and one feeder mechanism per corner |
| Shooter troughs / plungers | 4 | Separate protected launch lanes leading into the common surface |
| Drains | 4 | Main gap plus outlanes feed one sump per corner |
| Rails and posts | Continuous | Perimeter, inlanes, outlanes, ramp sides and controlled junctions |

Keep a continuous open ground route around and through the central bumper cluster; put real hardware over the exact apex to avoid a stationary-ball equilibrium there. There must be ground-level paths to all corners. Rails guide and contain balls without segmenting the table into quadrants. Do not hide rigid quadrant boundaries under decoration.

Construct ramps as real troughs/wireforms with solid floors or rails, side containment, guard lips, and smoothly changing slope. A lower ball must be able to pass beneath a crossing. Minimum starting underpass clearance from the lower rolling surface to the upper ramp underside is ball diameter + 10 mm (37 mm for the chosen ball), enlarged for airborne envelopes where required. Single-file route openings start at 1.5 ball diameters. Validate ball centers, ramp thickness, side rails, supports, and service access, not only centerline spacing.

Crossfire has four directed routes: P1→P3, P3→P1, P2→P4 and P4→P2. Select a **single equal-height central crossover deck with visible physical metering and exclusive occupancy**, preserving both reflection symmetries. Two stacked diagonals cannot obey those reflections: reflecting one axis exchanges the diagonals but cannot exchange their heights. Each corner leg therefore has separately contained one-way inbound/outbound lanes, with a one-ball metering pocket before the shared central section. Admit only one ball to that section, close unused entry gates, open the intended opposite exit, and release its occupancy reservation only after a verified exit. A full approach pocket sends additional balls down its physical RETURN bypass.

Gather central-junction requests as a separate allocation batch after the microstep's ordinary events; do not let feature-ID callback order allocate it. Oldest full request timestamp `(tick,microstep,hitFraction)` wins; use rotating round-robin corner priority only among exact timestamp ties, then stable ball ID. Log priority in the replay. No seat has a permanent tie advantage and a later microstep cannot jump an older request. Use swept occupancy envelopes, physical stop gates, two-second no-progress reservation limits and the blocked-mechanism watchdog. Validate four simultaneous incoming attacks: they must queue and all eventually exit through the correct routes, without opposing flows meeting in an unmetered wireform. Prototype the central gates and lane mouths in phase 2. If that geometry fails, redesign the metered equal-height junction as a decision-recorded change while preserving route parity; do not fall back silently to unequal stacked diagonals.

Each route definition records entry/crest/exit coordinates, height profile, length, minimum radius, channel width, clearance, elevation gain, available launch energy, and output speed/direction. A flipper shot must reach its crest under measured losses, or a visible entrance kicker must provide the documented extra energy. The common crossing deck sits above the highest underlying crown hardware plus clearance, not merely above zero elevation. Keep mouths, route heights and discharge angles mirrored. Reroute counterpart channels together if needed, then measure all four end-to-end travel times and shot difficulty. A route that cannot be packaged or energized without hiding critical play must be redesigned before art. Use open wireforms and a sparse central silhouette.

Initial central vertical budget above the corner datum: crown apex 0.117 m; central hardware top at most 0.177 m; common elevated crossover floor about 0.220 m; ramp floor thickness about 6 mm; clear protective glass underside about 0.450 m. Check full side-rail/support envelopes as well as floors. These are packing targets, to be accepted or revised as a set using actual route energy, visibility and paired-shot evidence in phase 2. Central packaging sign-off precedes registered art. Ground and elevated play remain genuinely separate 3D routes even though the four crossfire directions use one common elevated level.

Contain airborne balls with modeled perimeter side glazing and a clear protective top glass, with explicit collision surfaces at the documented cabinet envelope. Keep reflections restrained from overhead. These are physical cabinet containment, not quadrant walls. Normal drains remain the only intended exits; any ball crossing outside the containment envelope is an escape fault, logged and failed by fixtures/soak. Do not silently turn an escaped ball into a normal drain.

### 3.3 Camera and visibility

Use a fixed top-down orthographic Three.js camera, looking along `−y`, with no match-time zoom, rotation, seat tracking, or camera shake by default. Fit the complete cabinet and all four drains inside a 16:9 gameplay viewport. Other window aspect ratios letterbox/pillarbox; they must not crop a seat or stretch physics. Handle resize and fullscreen without resetting the world.

Reserve a small apron/border for four corner score panels and put the timer in the border, not over a route. At 1280×720, a 27 mm ball should appear at least 10 pixels across in the chosen framing; verify the actual projection. A raised center must be legible through geometry shading, realistic height changes, and ramp supports despite the overhead view.

When a ramp or decorative plastic occludes a ball, locally fade the occluding render material or draw a restrained ball marker; do not remove its collider or fade the ball itself. No decorative object may permanently hide a drain, flipper, target state, or ball. A debug orbit camera is allowed only outside competitive play or while paused in a development build.

Retain the fixed top-down view and use explicit height cues: distinct restrained deck-edge markings, physically shaded supports, contact/occlusion shadows, a small level indicator on an occluded ball marker, and local occluder fading. In phase 2, show paused greybox examples of ground/upper crossing balls and a ball cresting the crown; viewers must identify the occupied route and intended landing without using a debug view. If this fails, revise packaging/markers/lighting before art. An overhead camera alone is not evidence that elevation reads clearly.

## 4. Technology decision and repository structure

### 4.1 Selected stack

Choose **TypeScript, Vite, Three.js, and Rapier 3D WASM**, with ordinary HTML/CSS for menus and HUD, Web Audio for sound, Vitest for headless rules/physics fixtures, and Playwright for browser verification. Do not introduce a UI framework. Use npm and one committed `package-lock.json`. This is a decision for an empty repository, not a claim that these dependencies already exist.

Reasons: easy local browser distribution and four-pad input, a small physical world that fits a single-threaded WASM simulation, strong typed boundaries for agents, accessible rendering/material tools, and headless simulation fixtures. A 2D engine would make the requested contour and layered ramps fictitious. A heavier native engine would add editor/import/build dependencies before proving the primary risk: pinball contacts. Keep the browser stack unless the physics gate provides a measured reason to change it; an engine change requires a written decision and migration plan before continuing.

Require WebGL2; Three.js's WebGLRenderer no longer supports WebGL1. Fail gracefully with a readable hardware/browser message. Load Rapier asynchronously and show a loading/error state before starting the simulation. Use `@dimforge/rapier3d-compat` to simplify initial WASM loading, subject to confirming the pinned package's initialization API in phase 0. [Three.js renderer documentation](https://threejs.org/docs/pages/WebGLRenderer.html), [Rapier installation documentation](https://rapier.rs/docs/user_guides/javascript/getting_started_js/).

Target Node.js 24 LTS for tooling; pin an exact tested patch in `.nvmrc` during bootstrap and record npm's version in `packageManager`. Select mutually compatible stable dependency versions at bootstrap, install with `--save-exact`, record them in `docs/decisions/0001-stack.md`, and commit the lockfile. Do not put a moving `latest` dependency in the manifest. Recheck requirements then: Vite's documented minimum is Node 20.19+ or 22.12+, and Node 24 is listed as LTS at research time. [Vite prerequisites](https://vite.dev/guide/), [Node.js releases](https://nodejs.org/en/about/previous-releases).

### 4.2 Proposed layout (create only during implementation)

```text
PLAN.md                         this specification and milestone state
LICENSE                         existing file, preserve
README.md                       install, controls, commands, browser support
package.json / package-lock.json
.nvmrc / .npmrc / .gitignore
index.html / vite.config.ts / tsconfig*.json
src/
  main.ts                       boot and dependency initialization
  app/                          session flow, lifecycle, settings storage
  core/                         stable IDs, units, clock, seeded RNG, events
  input/                        keyboard, gamepads, assignments, commands
  simulation/                   headless world and fixed-step runner
    physics/                    Rapier adapter, materials, contact collection
    mechanisms/                 flippers, bumpers, gates, locks, targets, spinner
    balls/                      inventory, lifecycle, serves, recovery
    rules/                      attribution, scoring, match state
    replay/                     input recording, state hashing, playback
  table/                        versioned definitions, schema and validation
  render/                       camera, meshes, materials, lighting, interpolation
  audio/                        event-driven voices, mixes, mute and lifecycle
  ui/                           DOM menus, lobby, HUD, results, accessibility
  dev/                          fixtures, overlays, test hooks (development only)
public/assets/
  textures/ / models/ / audio/ / fonts/
assets/source/                  selected source art and generation records
assets/prompts/                 reproducible prompt specs and reference roles
assets/manifests/               asset manifest, provenance, rights, hashes
table-data/                     canonical baked collider/ramp data
tests/unit/ / tests/physics/ / tests/browser/ / tests/fixtures/
scripts/                        asset validation, table baking, soak, benchmarks
docs/
  rules.md / physics-tuning.md / art-direction.md / controls.md
  decisions/ / validation/ / reviews/
.github/workflows/ci.yml
```

Keep `work/`, benchmark captures, browser reports, and generated build output ignored unless deliberately selecting small validation evidence. Runtime assets and baked gameplay data must be in the repo, never absolute user-machine paths or generated-image caches. This tree is a target, not permission to create hundreds of empty modules up front.

### 4.3 Ownership of state and interfaces

The headless `Simulation` owns every physical body, mechanism state, tick, score, and ball token. It must run in Node for fixtures without importing Three.js, browser globals, audio, or DOM. Put Rapier access behind an adapter so body handles never become persistent gameplay IDs.

Conceptual public interface:

```text
await Simulation.create(initializedPhysicsAdapter, tableDefinition, rulesConfig, seed)
Simulation.enqueueInput({ tick, playerId, leftHeld, rightHeld, launchHeld })
Simulation.stepTick() → ordered GameEvents + immutable RenderSnapshot
Simulation.exportReplay() / exportDiagnosticState() / dispose()
await Simulation.fromReplay(initializedPhysicsAdapter, replay)
ReplayRunner.advanceTicks(count) / compareCheckpoints()
```

Render snapshots include previous/current transforms, ball attribution, mechanism poses, lamp states, scores, and match state. Rendering may interpolate transforms but never move colliders, award points, or advance a timer. Audio and HUD consume events/snapshots and cannot feed back into scoring. Settings persistence stores only versioned preferences and remaps; an active match does not depend on local storage.

Boot owns asynchronous Rapier/WASM initialization and passes an initialized adapter to both live and replay factories. Replay header fields: format version, app/build/engine version, table/rules/asset hashes, seed/PRNG version, mode preset, base count, microstep count, tick rate, input-schema version, seat/rematch-rotation mapping, initial-state hash and expected final tick/hash. The body contains tick-indexed command changes, optional checkpoint hashes and explicit pause/reconnect/resume markers associated with a simulation tick. Paused wall time creates no empty simulated ticks. Import rejects incompatible schemas/config hashes with a readable error. A deterministic playback harness loads the header/commands, disables live device input and compares checkpoints under chosen render schedules.

Define schemas for `TableDefinition`, `MechanismDefinition`, `ColliderDefinition`, `RulesConfig`, `AssetManifest`, `ReplayHeader`, and `GameEvent`. Validate at loading/build time with clear feature IDs and error messages. A single canonical table definition supplies mechanism anchors to both render and physics builders, while each uses separate geometry. The definition declares physical material, contact/sensor groups, local elevation, moving envelope, render asset ID, and permitted mechanical transitions.

Stable event examples: `FlipperContact`, `CoilFired`, `TargetDropped`, `BankCompleted`, `SpinnerTurn`, `RampEntered`, `RampCompleted`, `LockCaptured`, `MultiballStarted`, `DrainConfirmed`, `ServeQueued`, `BallRecovered`, `MatchEnded`. IDs include tick, microstep, source ID, ball ID, and sequence. Maintain an inspectable score ledger recording reason, points, recipient, and originating event.

### 4.4 Tick order and deterministic processing

Use a fixed outer simulation tick of 1/240 second. Every tick:

1. Read queued player commands; update outer-tick timers and requested actuator state.
2. For each equal physics microstep, compute bounded motor/coil motion, then advance physics once and collect contacts/crossings without callback-time mutations.
3. **Before advancing the next microstep**, reduce events in a single total order: `(tick, microstep, quantizedHitFraction, exactTiePriority, featureId, ballId, sequence)`. Swept crossings use their measured fraction in `[0,1]`, quantized to a documented fixed precision. Solver contacts without a time of impact use fraction `1`, never a guessed earlier time. For exact timestamp ties only, priority is qualifying flipper attribution, confirmed drain, timer expiry, other feature scoring, then admission/capture. Resolve competing flipper impulses only within that exact time bucket. A drained/captured ball cannot score or be admitted again.
4. Between microsteps, commit inventory reservations/transitions and safe body additions/removals in stable ID order; update physical gate occupancy and upcoming actuator commands. A newly captured ball must not keep simulating freely in later microsteps. An eligible bumper/sling fires only if contact still exists, or through a validated single swept-contact response at the actual activation point; no delayed kick from a distant device is allowed.
5. After the last microstep, update the match clock/result boundary, publish previous/current snapshots and the ordered event batch, and optionally hash diagnostic state.

Do not reduce all device events only after all microsteps: that loses capture timing and may fire a coil after a fast ball has left. Later timestamp buckets cannot retroactively change earlier scoring. Contact-time fallback has microstep-scale temporal uncertainty; in fixtures where contact/switch ordering matters within one microstep, obtain the contact's swept fraction or refine the integration until ordering is distinguishable. Test target-before-flipper, flipper-before-target, exact drain/admission ties and the fallback convention explicitly. A swept safeguard must replace one missed physical response and must not duplicate a solver response. Never mutate the world while iterating Rapier callback collections. Retain a maximum-speed narrow-switch/coil fixture.

Use a seeded PRNG, integer timers, stable creation/removal ordering, and versioned baked collider data. Record table/rules/asset version hashes, engine version, seed, and tick-indexed input in each replay. Do not use `Math.random()` or wall-clock time in gameplay. Avoid platform-dependent runtime trigonometry for baked initial collider coordinates; generate checked-in numeric geometry/transform data once.

The mandatory determinism domain is the same exact engine/app build and same runtime family/version/architecture. Different browsers/OS/CPUs are an additional reported comparison, not a prerequisite assumed to pass. For hashes, sort stable gameplay IDs, serialize integer states/timers/scores and canonical float32 physics values in fixed little-endian order, normalize negative zero, and reject NaN/infinity as faults. Include mechanism states, inventory/reservations, pending events and PRNG state; exclude renderer/audio/wall-time state. Preserve an exact-state hash for this domain and a separately labeled quantized diagnostic hash (positions 1 µm, velocities 1 µm/s) for broader comparisons; never use quantization to claim exact equality. Document the format/version and rounding rule.

The release promise is reproducible replays on the same pinned build. Broader determinism must be tested rather than assumed: Rapier's WASM guarantee depends on identical setup, operations, and ordering; JavaScript transcendental initialization can differ between platforms. Online lockstep is outside scope. [Rapier determinism requirements](https://rapier.rs/docs/user_guides/javascript/determinism/).

## 5. Physics specification and calibration gates

### 5.1 Balls and passive surfaces

Start with a dynamic sphere of diameter 27 mm and mass 80 g, including angular motion and contact friction. Use one simulation scale throughout; no centimetre/metre conversion hidden in imported models. Initial material tuning ranges: polished playfield restitution 0.15–0.30, steel rails 0.35–0.55, rubber posts 0.65–0.85, sliding friction 0.05–0.20. These are unvalidated starting ranges, not measured material specifications. Record Rapier's combination rules explicitly and tune through fixtures rather than relying on defaults.

Keep global damping very small. If extra rolling loss is needed, apply a contact-dependent, dissipative rolling-resistance model and document its units; do not damp airborne balls as though they were rolling. Spin must affect frictional contact naturally. Do not continually overwrite ball velocity or project it back onto the surface. Flight, ramp departures, rail contact, backspin, and re-entry are real 3D states.

For passive-energy fixtures, disable all powered actuators, use fixed surfaces, and audit each microstep over a ten-second rolling/rebound sequence: `E = 0.5 m |v|² + 0.5 ωᵀIω + mgy`, with a fixed zero datum and the sphere's actual inertia. Track cumulative positive changes in mechanical energy and compare against 1% of initial energy (minimum denominator 0.01 J). Loss through friction/restitution is permitted; external work is not. Test stationary contacts separately for jitter. For powered fixtures, record work/impulses by named mechanism rather than applying the passive threshold to an energized ball.

Create the crown from a clean static triangulated surface, with openings removed for drains. Use consistent winding, well-shaped triangles, and pinned-engine internal-edge correction if supported. Avoid catching balls on triangle seams. Static ramps use explicit collision surfaces and side rails. Moving flippers/targets/gates use convex shapes or compounds, never a detailed moving triangle soup. [Rapier collider shapes and behavior](https://rapier.rs/docs/user_guides/javascript/colliders/).

### 5.2 Flippers: the first technical proof

Begin with convex kinematic flippers driven by bounded, calibrated solenoid-like pose curves. Start with a 55° stroke over 70 ms using a smoothstep angle curve; its peak angular speed is approximately 20.6 rad/s. Hold the raised pose while pressed and return over 90 ms when released, continuing from the actual current angle on early release/repress. Bake/sample the curve reproducibly and measure its derivative. A kinematic held pose has no real coil compliance or weaker holding torque; do not claim otherwise. Use next-kinematic-pose methods so contact response sees motion, not instantaneous transforms. This approximates a strong powered actuator and spring-like return motion, not coil electromagnetics. Do not add a generic extra ball impulse on top of a solver-resolved flipper hit.

Start with **two physics microsteps per 240 Hz tick** (480 Hz integration). At a maximum hinge-to-hull reach of 97.5 mm and a bounded peak angular speed of 25 rad/s, the outer tip moves about 5.1 mm per microstep, below half the 13.5 mm ball radius. Bound peak speed accordingly. If revised geometry/stroke exceeds half a radius per microstep, raise the fixed microstep count for that tested configuration. Record the selected solver iterations and CCD settings with benchmarks; never vary fidelity with frame rate.

Derive the minimum count as `ceil(peakAngularSpeed × maxHingeToHullReach / (0.5 × ballRadius × 240))`, at least two for this initial configuration. If tuning demands a faster rise, recompute microsteps and performance budgets together before accepting it.

Enable ball CCD and test the pinned engine's CCD substep options. CCD does not by itself guarantee every moving-flipper or ball-ball contact; the engine documents limitations for mutually moving objects. Test slow catches, tip shots, low/high balls, rapidly returning flippers, opposing simultaneous contacts, and maximum launch speeds. If required, add a narrowly scoped swept flipper-contact safeguard that replaces a missed contact response once, with no double impulse. Keep the failing replay as a fixture. [Rapier kinematic motion and CCD limitations](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/).

Phase 1 must also prove the pinned JavaScript API can supply the contact identity/normal and per-pair response metric required by attribution, in each microstep. Prefer exposed normal impulse in N·s; if only contact-force events are usable, derive a documented per-pair normal-force × step-duration proxy and calibrate it against isolated contacts. Start a noise threshold around 0.001 N·s and retain slow legitimate saves while rejecting resting jitter. Demonstrate held flipper, powered hit, simultaneous two-flipper contact and a separate floor contact. Do not infer a pair's impulse from the ball's aggregate velocity change in a multicontact step. If no reliable metric exists, explicitly select/test a contact-normal relative-velocity attribution rule in a decision record before implementing scoring. The current documentation distinguishes collision/contact-force events; this API proof is not presumed complete today. [Rapier contact/force events](https://rapier.rs/docs/user_guides/javascript/advanced_collision_detection/).

If kinematic flippers cannot satisfy the acceptance fixtures after a measured iteration, compare a motorized revolute-body prototype in the fixture only, choose one solution, and document the decision. Do not maintain competing flipper implementations throughout production.

### 5.3 Active hardware and sensors

Pop bumpers and slings apply energy only during a valid switch activation while the ball is inside the physical firing envelope. Their direction comes from the contact geometry and mechanism orientation. A kicker retains/captures the ball at an actual cup and ejects along its hardware axis after a clearance check. No hidden center-seeking force is permitted. Log the mechanical source and energy injection for diagnostics.

Drop targets have up, dropping, down, resetting states, physical motion, and clear reset envelopes. Spinner rotation is physical or a bounded hinge surrogate driven by measured ball contact; score angular turns rather than frames. One-way ramp gates must have physical collision geometry and must not flip solidity merely because an unwanted ball approached.

Sensors carry a 3D volume and feature/layer identity. A ramp completion requires entry→crest→exit in the correct order and direction. A drain requires downward aperture crossing at its elevation. Contact eligibility must survive fast motion: supplement thin switch volumes with swept crossing tests using previous/current ball positions and radius, respecting layer and direction. An XZ overlap is never enough. Scoring gates use stable transition tokens, not only arbitrary time cooldowns.

Collision groups separate solid hardware, balls, switches, hidden troughs, and decorative objects. Balls collide with one another on every playable deck. Height, not a fake per-ball quadrant or layer exclusion, separates ramp and ground collisions. Use debug visualization for every collider, contact normal, sensor volume, route reservation, and powered impulse.

### 5.4 Clock stalls and interpolation

Drive an accumulator from `requestAnimationFrame`, render with interpolation, and process at most 12 outer ticks per rendered frame. Carry a bounded debt of up to 60 ticks (250 ms); a single 50–100 ms stall may catch up over subsequent frames rather than immediately pausing the match. Never advance the match clock without its simulation ticks. A gap over 250 ms or a sustained simulation rate below 90% of real time over two seconds triggers a performance pause. Excess suspended wall time is outside the simulation timeline, not skipped gameplay ticks. Prewarm all shaders/material states before countdown.

A background tab, focus loss, or device loss pauses immediately. Release logical held actions while paused, keep physical poses frozen, and resume through a three-second ready countdown that samples currently held buttons before physics restarts, so a held cradle does not drop merely because the game resumed. Reset the real-time accumulator; do not simulate time spent suspended. Audio and vibration must stop on pause/dispose.

## 6. Controls, accessibility, and presentation

### 6.1 Three gameplay actions per seat

| Action | Standard gamepad default | Keyboard default per seat |
|---|---|---|
| Left flippers (lower + matching upper) | Left shoulder or left trigger | P1 `Q`; P2 `U`; P3 `J`; P4 `A` |
| Right flippers (lower + matching upper) | Right shoulder or right trigger | P1 `W`; P2 `I`; P3 `K`; P4 `S` |
| Hold/release launcher | South face button | P1 `E`; P2 `O`; P3 `L`; P4 `D` |
| Pause / menu | Start/menu | `Escape` |

Read standard mapping where available, with trigger press/release hysteresis (initial 0.55/0.40). Do not fire duplicate actions when a shoulder and trigger map to the same action. Permit remapping all seat actions. Independently controlled upper flippers are deferred beyond v1: paired lower/upper operation deliberately matches the three-action input/replay contract. Keyboard uses physical `KeyboardEvent.code`, displays the appropriate visible label, ignores repeat for edge actions, and prevents scrolling only for bound gameplay keys while the game is focused.

Gamepad indices are connection handles, not persistent player identity. Poll fresh state and let users join/reassign in the lobby. Do not silently steal another seat after reconnect. On any assigned device disconnect, focus loss, or visibility suspension: pause, release all held inputs, preserve the clock, and require ready confirmation before resume. Mixed input must isolate each seat. Gamepad browser availability and exposure can depend on secure context and user interaction; localhost is the development path and HTTPS the deployment path. [Gamepad API behavior](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API).

Live device observation is separate from replay input: enqueue keyboard edges with their observed timestamp and sample fresh gamepad state each browser frame, assigning changes to the next unsimulated tick. Record the resulting authoritative tick-command stream; do not reconstruct past hardware input during catch-up. The 30/60/120 Hz replay gate reuses **the identical recorded commands**, not separate physical presses observed at each refresh rate. Device-observation latency may vary with refresh and is measured separately. Scripted physics/test drivers inject commands directly by tick.

After a pause, show which seats/devices are missing and require all four competitive seats to acknowledge readiness with assigned devices, then restart the three-second resume countdown. An acknowledgment is cleared by another disconnect. A never-returning player does not get replaced by AI: after 30 seconds offer any remaining player an explicit abandon-to-lobby action, which disposes all tokens/reservations and records an abandoned match without a winner. Keep this option available thereafter; do not silently continue a three-seat competitive game. Practice needs only its one seat. Focus loss during countdown pauses and restarts that countdown on readiness; after Results it stops cosmetic rundown/audio only and cannot change finalized scores. Test reconnect, repeated loss, abandoned match and held-button resume.

Shared keyboards may not support eight simultaneous flipper keys. Include a visible rollover check using all four pairs and offer remapping/gamepads if presses disappear. Software cannot repair hardware ghosting. Nudge/tilt is intentionally deferred: a shared physical cabinet impulse affects everyone and needs separate griefing/fairness design.

### 6.2 UI, audio, and settings

HUD: four scores, corner identities, countdown/timer, current ramp route and lock lamps, brief event feedback, pause state, and contextual reconnect message. Results show final ranking, drains, attack drains, ramp completions, multiballs, and rematch readiness. A help overlay explains ownership, drain penalties, physical route switching, and lock progression with a concise diagram of the shared machine.

Menus use semantic HTML, keyboard focus, visible focus styles, readable contrast, scalable text, and labeled controls. Offer master/music/mechanical volumes, mute, reduced flashes/trails, gamepad vibration off, quality presets, fullscreen, and remapping reset. No strobe effects or screen shake are required. Avoid relying on color for ownership or feature state. The game requires fast visual timing; do not claim full accessibility of the physical action merely because menus are accessible.

Use mechanical audio: coil knocks, rubber/steel impacts, rolling variation, gate clicks, target reset, spinner chatter, drain/trough travel, launch, and restrained score chimes. Generate simple procedural prototypes, then use authored or properly licensed samples with manifest provenance. Image generation does not produce sound. Scale contact sound with impulse, rate-limit repeated voices, spatialize subtly by screen position, and cap the voice pool (start at 32). Unlock Web Audio after a user gesture, handle rejected playback, and use zero gameplay timing dependencies on audio completion. Optional gamepad vibration follows eligible own-corner flipper/bumper events and never substitutes for visible feedback.

## 7. Required image generation and asset production pipeline

### 7.1 Production rule and visual direction

**Implementation agents must use Codex's `imagegen` image skill to create realistic production pinball raster assets.** A release made solely from flat debug colors or downloaded stock pinball graphics does not satisfy the request. Read the installed skill from the current skill catalog when starting the art phase; do not depend on this author's personal skill installation path. Use its built-in image-generation tool by default. This planning task does not generate assets or call a paid image API.

Image generation produces concepts, surface art, decals, and material sources, not rigged 3D models, trustworthy collision meshes, or automatically valid PBR maps. Physical balls, flippers, rails, bumpers, gates, target bodies, ramp floors, posts, and cabinet geometry must be authored parametrically or modeled to the validated table definition. Generated photos cannot replace these moving meshes. The final camera must show real depth and material response, not a full-table photograph with sprite balls overlaid on it.

Starting visual language: a believable premium electromechanical machine, lacquered dark navy playfield with restrained cream linework, brushed/chromed steel, red rubber where mechanically appropriate, translucent inserts and plastics, subtly worn clearcoat, physical screws and brackets. Corner identity accents use the four colors/shapes in §2.2 consistently. Keep ball-contact areas and openings visually legible. No fantasy energy, floating machinery, misleading painted holes, branded manufacturer logos, or unlicensed copied table art. Use real lighting to illuminate modeled surfaces; avoid baked directional highlights on tileable base-color maps.

First generate a style/reference board and approve it against this written direction through visual inspection; this is an implementation quality gate, not a mandatory user approval stop. Use that board and validated greybox renders as explicitly labeled references for later assets. Do not let an attractive generated layout overrule physical anchors, open center passages, or drain geometry.

### 7.2 Asset manifest and minimum deliverables

Use stable IDs and a machine-readable manifest under `assets/manifests/assets.json`. Runtime URLs resolve relative to `public/assets/`. Source files live under `assets/source/`; source art is never required to run the build. Version selected variants rather than overwriting unexplained earlier files.

| Asset family / ID prefix | Minimum production content | Source → runtime target | Collision relationship |
|---|---|---|---|
| `concept.machine` | One overhead style study plus material board | Generated source references; not loaded by game | Reference only; never layout authority |
| `tex.playfield.base` | One registered shared-surface art sheet | PNG master → optimized sRGB base color; target 4096×2304 if practical, otherwise inspected equivalent | UV mapping follows canonical table; openings masked from geometry |
| `tex.cabinet.*` | Apron/cabinet art and trim panels | Generated masters → 2K/1K textures | Decorative only |
| `tex.material.*` | Lacquer, brushed metal, rubber, plastic source swatches | Generated neutral-lit sources → seamless 1K maps as appropriate | Scalars/geometry define actual physical properties |
| `tex.plastics.*` | Sling/bumper-cap/target-face decal families | Generated matching raster masters → atlases, typically 1K–2K | Applied to separately authored mechanisms |
| `tex.corner.*` | Four consistent identity decal variants | Reference-guided variations → one atlas | No change to collider placement or shot difficulty |
| `mesh.hardware.*` | Parametric steel ball, flippers, bumper, posts, targets, spinner, kicker, gate, ramps | Geometry definitions or optional GLB with units/pivots documented | Separate simple physics geometry shares anchors only |
| `ui.*` | Wordmark, numbers, route arrows, accessibility shapes | Deterministic typography/SVG/DOM where precision matters | None |
| `audio.*` | Mechanical event families from §6.2 | Authored/licensed source → compressed audio plus compatible fallback if needed | Event-driven only |

Every manifest record includes: `id`, `status` (`planned`, `draft`, `approved`), `kind`, `sourcePaths`, `runtimePath`, intended and actual dimensions, alpha requirement, color space, UV/mesh consumer, byte budget, source/generator provenance, final prompt path, reference roles, creation date, revision, content hash, rights/attribution notes, and review result. Include collision data provenance separately; it is never `imagegen`.

Example schema instance for planning (nulls must be filled before release):

```json
{
  "id": "tex.playfield.base.v1",
  "status": "planned",
  "kind": "baseColor",
  "sourcePaths": [],
  "runtimePath": "textures/playfield-base-v1.webp",
  "targetDimensions": [4096, 2304],
  "actualDimensions": null,
  "alphaRequired": false,
  "colorSpace": "sRGB",
  "consumer": "mesh.playfield.shared",
  "uvLayout": "table-data/playfield-uv-v1.json",
  "generator": "Codex imagegen skill / built-in tool",
  "promptPath": "assets/prompts/playfield-base-v1.txt",
  "references": [],
  "revision": 1,
  "sha256": null,
  "rightsNotes": "Record selected output provenance and any external references",
  "review": null
}
```

Do not invent hashes, generation seeds, model IDs, licenses, or tool metadata that the generator did not supply. Exact pixel recreation of generated art is not guaranteed; preserving the selected source, prompt, references, and hash makes the shipped result reproducible.

### 7.3 Production sequence and validation

1. Freeze enough greybox anchors and UV layout to protect playable clearances. Export a top-down render, a hardware/opening stencil, and a physical material swatch reference from the actual table definition.
2. Read the image skill; prepare separate structured prompts for the style board, full playfield art, material swatches, plastics, and corner variants. Use built-in calls per distinct asset/variant. Reference assets must be labeled as style references, edit targets, or layout constraints.
3. Inspect selected results at full resolution and in the actual overhead camera. Correct one issue per revision. For a local-image edit, view the target first as required by the skill. Request a genuinely transparent output when an asset requires a cutout, and preserve its alpha; do not accept a painted checkerboard.
4. Copy selected outputs from the generator's returned/default location into the repository; never leave runtime assets only in `$CODEX_HOME/generated_images/` or another machine's cache. Retain the original plus a versioned production derivative. Use the tool-returned artifact rather than recreating it with a different drawing method.
5. Register artwork to the UV template. Enforce exact openings, mechanical labels, masks and registration in deterministic geometry/typography tooling; do not trust generated perspective or text. Keep exact game lettering separate so it remains sharp and correct.
6. Prepare seamless swatches, atlases, mipmaps and compressed derivatives with an established image pipeline where authorized. If the image skill requires its edit tool for a requested artistic correction, use that tool. Normal/roughness/metalness maps require deliberate authoring/inspection: generating a plausible color image is not enough. Mark base color sRGB and numeric data maps linear.
7. Author/inspect hardware models with sensible pivots, normals, transforms, scale, UVs and material assignment. Use shared parametric render geometry first; a headless Blender pipeline is optional only when it improves an actual model. Record its version if introduced.
8. Validate missing files, dimensions, channel/alpha policy, hashes, source links, byte budgets, shader color spaces and manifest references automatically. Inspect real game screenshots at 720p and 1080p with balls and every mechanism state visible.
9. Keep debug collision views unchanged when swapping art. Re-run representative physics fixtures after any anchor/mesh import change. Decorative screw or bracket details may not acquire accidental colliders.

If the built-in image tool is unavailable, report that specific blocker and continue independent gameplay/greybox work. The skill's CLI fallback requires explicit user choice and an API key configured locally; do not silently switch to it, request secrets in chat, or claim the art requirement is complete with placeholders. The current request to require the skill does not itself choose that fallback.

### 7.4 Copy-ready image prompt examples

**A. Mechanical visual reference, not the final table geometry**

```text
Use case: product-mockup
Asset type: visual reference for a realistic 3D multiplayer pinball game
Primary request: a premium electromechanical pinball machine with one continuous
landscape 16:9 playfield, a gently raised contoured center, and a flipper/drain
pocket facing inward from each of its four corners.
Composition: strict overhead orthographic study, entire machine visible; keep
open shared paths through the center. The supplied greybox image defines the
mechanical positions; treat it as a layout constraint, not optional inspiration.
Materials: lacquered navy playfield, cream printed linework, chromed wire rails,
real red rubber, translucent inserts, screws and credible supported ramps.
Lighting: restrained realistic studio lighting that reveals the crown and steel ball.
Constraints: authentic pinball machinery only; one shared surface; no quadrant
walls, no four separate tables, no magic, no copied brand logos, no watermark.
Text: none; all precise game lettering will be added separately.
```

**B. Flat playfield artwork**

```text
Use case: stylized-concept
Asset type: printable base-color playfield artwork for a modeled pinball surface
Primary request: restrained industrial pinball art, dark navy lacquer with cream
mechanical linework and subtle amber/cyan/magenta/green corner accents.
Input images: image 1 is the approved style reference; image 2 is the immutable
UV/opening stencil from the validated table. Preserve its registration and safe areas.
Composition: flat orthographic print sheet, landscape 16:9; no perspective.
Lighting: neutral, no cast shadows, no directional specular highlights.
Constraints: artwork only; do not draw flippers, balls, rails, ramps, targets or holes.
Leave stencil hardware zones visually quiet. No text, logos, magical effects or watermark.
```

**C. Material source swatch**

```text
Use case: product-mockup
Asset type: seamless source for a brushed-steel base-color texture
Primary request: realistic fine brushed stainless steel used in pinball hardware,
subtle wear, consistent grain scale, neutral uniform illumination.
Composition: edge-to-edge square material sample; no object silhouette or perspective.
Constraints: no baked reflections, shadows, labels, screws, borders or watermark.
This is a color source only; roughness and normal maps are authored separately.
```

**D. Matching plastics/decal revision**

```text
Use case: precise-object-edit
Asset type: matching bumper-cap decal variant
Primary request: change only the supplied approved decal's corner accent from
amber to cyan, keeping its linework, edge outline, scale and printed wear identical.
Input images: image 1 is the edit target; image 2 is a style reference only.
Constraints: preserve all geometry registration and safe areas; no new lettering,
hardware, perspective or lighting. Preserve the target's actual transparent background.
```

Prompt specs are instructions for future generation, not claims that any assets exist today.

## 8. Implementation phases, dependencies, and exit criteria

All phases below are **not started** at planning time. A phase is complete only with working code, its relevant checks, and a small recorded evidence set. Update checkboxes and validation records honestly. Do not proceed past a failed physics or layout gate by adding visual polish.

For physical/visual gates, classify defects consistently: a lost ball, impossible route, duplicate score/inventory, missed ownership transfer, hidden drain, or unreadable ball is blocking. A lighting/detail preference without impaired readability is polish. Record inspected views, named defect, severity and resolution; "looks realistic" alone is not evidence. Production visual inspection must show steel specular response, curved crown shading, supported hardware, correct mechanism poses, legible state lamps, registered art and consistent materials without placeholder debug surfaces.

### Phase 0 — Bootstrap and executable contracts

Depends on: reading this plan and checking current user changes.

- [ ] Create the minimal vanilla TypeScript/Vite app without overwriting `LICENSE` or `PLAN.md`. Pin Node/npm/dependencies, create the lockfile and ignore rules.
- [ ] Add required scripts from §10, strict TypeScript, lint/format configuration, Vitest, Playwright and a basic CI build.
- [ ] Define stable units/IDs, table/rules schemas, input command shape, event shape and lifecycle boundaries. Initialize Rapier asynchronously and display a loading failure cleanly.
- [ ] Add a blank WebGL2 scene, fixed overhead viewport, title/lobby shell and development-only diagnostics.

Exit: fresh `npm ci`, typecheck, lint, unit smoke test and production build pass; a browser loads the production preview without console errors; resize keeps 16:9 framing; a forced WASM/WebGL2 initialization failure shows a readable error. Set package metadata to `license: "Unlicense"`, `private: true`, and `type: "module"` after `npm init` (which may otherwise default to another license). Record tested tool versions. No gameplay or asset claim is needed yet.

### Phase 1 — Physics laboratory (highest-risk gate)

Depends on: phase 0.

- [ ] Build isolated headless/visible fixtures for the real-scale sphere, crown patch, rail, rubber post, flipper, bumper and ramp crossing.
- [ ] Implement fixed ticks/microsteps, contact collection, passive material calibration, initial kinematic flipper, coil envelopes, and collision debug drawing.
- [ ] Create replay inputs and diagnostic exports; select one flipper implementation after measurements.

Exit: zero flipper/rail escapes in at least 10,000 seeded adversarial shots spanning 0–12 m/s, incidence angles, full stroke phases, tip/root hits and height; include two moving balls and simultaneously moving flippers. Passive fixtures add no unexplained energy beyond a documented 1% numerical tolerance over their measured interval. Mirrored single-ball fixtures use matched construction order and controlled contact sequences, targeting ≤1 mm position error over two seconds and ≤one outer tick event-time error. Investigate any excess; a measured, justified solver tolerance may replace the position threshold in a decision record, never excuse unequal geometry or control mapping. Do not impose trajectory equality on long chaotic multicontact play. A ball can travel under a ramp while another stays above it with no false switch hits. Record calibration parameters and benchmark step cost. If the contact gate fails, repair or make the documented engine/flipper decision before phase 2.

### Phase 2 — Shared table greybox and topology proof

Depends on: phase 1.

- [ ] Build the full continuous crown with smoothly blended corner pockets, outer rails, drains, launch lanes, eight lower and eight upper flippers, and the central/corner bumper layout.
- [ ] Reserve and greybox all ramp/lock/diverter/spinner/target envelopes. Resolve physical crossings and line-of-sight conflicts before producing detailed meshes.
- [ ] Mirror geometry and map seat-local control handedness. Add a development shot harness and scripted physical shot fixtures; playable practice follows in phase 3.

Exit: all four corners can return a ground ball over the center and reach each opposing corner without hidden forces; show at least one successful recorded shot per ordered seat pair. Reflected launch fixtures meet the phase 1 tolerance in their local unchaotic intervals. A release grid around the crown and basin seams has no permanent rest traps outside intended mechanisms. All flippers/drains remain visible at 720p; no quadrant barriers exist. Every proposed ramp is packaged with validated collision envelopes and measured clearances. A route chart and overhead greybox capture are saved.

### Phase 3 — Complete four-player core match

Depends on: phase 2.

- [ ] Implement all four input slots, keyboard/gamepad/mixed assignments, rollover test, remapping, disconnect/focus handling and pause/resume.
- [ ] Implement match state, clock, attribution, score ledger, drains, four base tokens, shooter queuing and serves.
- [ ] Add functional lobby, countdown, HUD, results and rematch flow using placeholder art, plus the explicit practice preset from §2.1.

Exit: four people or independent scripted inputs finish and rematch a 180-second game; eight flipper actions remain independent. Attribution transfer/neutral rebound/opponent drain tests pass. Repeated drain overlap does not duplicate score or tokens. A filled shooter queues safely. The match ends at its specified tick. Disconnect/focus loss cannot leave a held flipper or running clock. Practice has the same physics and clearly different result expectations.

### Phase 4 — All authentic mechanisms and multiball

Depends on: phase 3 and phase 2's complete ramp envelopes.

- [ ] Implement physical drop/reset targets, spinners, occupied-junction diverters, ramp entry/crest/exit transactions, capture wells, ejectors and feeder paths.
- [ ] Add mechanical route lamps, lock timers, atomic extra reservations, eight-token cap, temporary retirement and stale-lock ejection.
- [ ] Implement documented ball search/fault recovery and event traces. Complete every device in the hardware inventory; do not substitute score-only sensors for moving hardware.

Exit: every feature in §3.2 appears and functions; RETURN and CROSSFIRE complete physically at all four seats, including four simultaneous crossfire requests followed by four serial verified passages. Verify one successful two-lock/two-extra release, a stolen lock opportunity, two corners contesting the last available reservation, a full-cap rejection, simultaneous drain/capture, indefinitely blocked/then-cleared ejector and stale lock timeout. Exactly one conflicting reservation wins and the rejected ball takes a real bypass. No all-balls-locked deadlock or duplicate reservation is possible. Airborne/ramp flyovers do not hit lower drains/targets. A 30-minute sustained-pressure fixture from §9.1 has zero escaped/lost balls, inventory violations, duplicate drains or exceptional recovery.

### Phase 5 — Production art, mechanical audio, and readability

Depends on: validated phase 2 geometry and stable phase 4 mechanism poses. Style research may overlap phase 3, but registered production art follows the physical layout gate.

- [ ] Execute §7 using Codex's image skill, retain selected sources/prompts, and approve the manifest after inspection.
- [ ] Replace debug visuals with modeled hardware and realistic materials, production playfield/plastics art, supported ramps, sensible shadows and restrained lighting.
- [ ] Add mechanical audio, settings, muted/blocked-audio behavior, reduced-effects mode, markers and occlusion treatment.

Exit: no required manifest entry remains planned or draft; all production assets resolve from the checkout, with recorded provenance and hashes. Actual 720p/1080p captures show all balls, drains, upper/lower flippers, target states and gate routes clearly. At least one screenshot shows a ball under a crossing and another on it. Collision diagnostics and representative physics fixtures remain unchanged after replacing art. Audio voices stay within the cap and pause/mute works.

### Phase 6 — Balance, performance, and release hardening

Depends on: phases 3–5.

- [ ] Profile eight-ball play and apply rendering optimizations before changing physics fidelity.
- [ ] Execute §9's automated, browser, hardware and couch-play matrices; fix discovered failures with retained fixtures.
- [ ] Tune the mirrored corner configuration, scoring, drain rate, ramp difficulty and serve timing from measured sessions.
- [ ] Finish README/controls/troubleshooting, notices, CI checks, clean production smoke test and validation report.

Agent-executable exit: all automated/build/asset gates pass and available hardware checks are recorded; no open critical implementation defect or hidden placeholder remains. Build output runs on a clean static preview with no backend, external asset cache, secret, or image-generation access. This earns **Release Candidate**, not a claim of completed human validation. **Validated Release** additionally requires the human protocol below and the primary four-pad/reference-machine check. Secondary hardware gaps may be documented as unsupported/untested; they cannot be called passes.

### Critical path and useful parallel work

```text
0 contracts → 1 physics proof → 2 shared greybox → 3 core match → 4 mechanisms
                    2 → style/UV preparation; 4 → 5 final assets/audio
                                      4 + 5 → 6 hardening → release
```

One integrator owns simulation tick order, inventory and schema changes. After contracts stabilize, delegate independent rules tests, input/UI, art/prompt preparation, audio, and read-only reviews to separate agents. Assign disjoint files or short-lived branches/worktrees and merge through the integrator. Artists may not change colliders to fit generated images; UI agents may not duplicate authoritative match state. No downstream agent should implement against an unagreed event schema.

## 9. Test, measurement, and performance strategy

### 9.1 Required automated coverage

Test behavior and invariants, not trivial wrappers. Keep critical replay fixtures small enough to inspect and run quickly.

| Suite | Required evidence |
|---|---|
| Rules/unit | Attribution before/after neutral and opponent contact; simultaneous tie rules; score values; bank completion and reset; spinner jitter; route latching; exact match end; pause clocks |
| Inventory/state | Base vs extra drain; idempotency; pending serves counted in cap; second-lock atomic reservation; timeout/cancel paths; occupied source lanes; simultaneous transactions; disposal and rematch reset |
| Physics/contact | 10,000 seeded flipper/rail shots; passive-energy fixture; moving ball-ball shots; catches; local slope/hinge alignment; airborne and seam cases |
| Topology/symmetry | Four mirrored local fixtures; ordered seat-pair shots; valid world bounds; minimum route widths/clearances; no collider quadrant barriers; actual drain openings |
| Layer/sensors | Real ramp overpass; lower/upper simultaneous motion; ordered ramp switches; fast swept switch crossing; flyover cannot trigger lower target/drain |
| Replay | Same seed/commands at 30/60/120 Hz render schedules yield identical simulation state hashes on the same pinned build; pause/reconnect timeline is recorded |
| Browser flow | Load/title/lobby/ready/match/results/rematch; remapping; resize/fullscreen; simulated gamepad join/disconnect; focus/visibility suspension; blocked audio; asset failure and WebGL2 failure |
| Assets | Manifest schema; required IDs/files/hashes/dimensions/alpha/color-space; unresolved references; runtime byte budget; no absolute runtime paths |
| Soak | 30 simulated minutes at eight-token pressure with scripted real input, repeated captures/targets/ejectors; no inventory violation, escape, duplicate score, unbounded object/event count or exceptional recovery |

Property-style state tests should generate legal and near-legal sequences, assert 0–8 committed tokens, exactly one body/state per token, the mode's fixed base-token count until match disposal, bounded queues, no score after results, and monotonic event IDs. An invalid request must fail explicitly without corrupting state. Fast-forward headless soak proves logic/physics; it does not prove wall-clock frame rate.

Separate three long-run workloads. (1) A competitive lifecycle suite runs at least ten seeded 180-second matches with real results/disposal/rematch transitions, plus explicit normal-rules four-/six-token shot scenarios that successfully exercise two-extra multiball releases; require a nonzero successful-release counter. (2) A development-only sustained-pressure fixture disables the result boundary and recirculates eight test tokens after drains through the real trough/launcher path, continually issuing recorded flipper inputs and mechanism scenarios for 432,000 active simulation ticks. This explicit fixture override does not change shipped rules. Assert at least six freely rolling balls during 90% of **all** those ticks, including capture/queue intervals; no broad capture exclusions are allowed. Fail if activity is missed or a fault pause occurs, rather than counting idle Results ticks as stress. Eight committed tokens exercise cap rejection, not successful extra allocation, so workload (1) is separately mandatory. (3) The five-minute frame benchmark uses a dedicated eight-rolling-ball fixture, with physical relaunches and activity counters; run a second normal-rules match sample for representative lifecycle cost. Neither pressure fixture can claim human balance results. All modes use the same physics/mechanism code.

Expose a **development/test-only** fixture API to load seeds, inject tick commands, advance fixed ticks, export state and toggle diagnostics. It must not be enabled by URL parameter in a production build. Browser tests may mock Gamepad API exposure through an injected adapter; that verifies application handling, not real controller compatibility.

Use deterministic paused scenes for visual baselines in a pinned browser/OS environment. Review actual captures before accepting/updating baselines. WebGL pixels differ across GPUs, so stable visual comparisons need sensible masks/tolerance and human inspection on hardware; they must not replace state assertions. [Playwright visual comparison guidance](https://playwright.dev/docs/test-snapshots).

### 9.2 Hardware and human validation matrix

Primary reference target: Apple M1-class integrated graphics, 8 GB RAM, 1920×1080, medium quality, device-pixel ratio capped at 1.5, with eight active balls and all mechanical systems exercised. This is a proposed target, not a measured result. If unavailable, record the actual machine and leave the reference target unverified. Secondary checks: a comparable Windows integrated-GPU laptop, a 1280×720 display, high-DPI/fullscreen, and current stable Chrome/Edge, Firefox and Safari. Record exact versions at release; Playwright WebKit does not substitute for real Safari/controller hardware.

Manually validate four real simultaneous gamepads (at least two common controller families if available), USB/Bluetooth reconnect, mixed keyboard/gamepad seats, non-US keyboard labeling, keyboard rollover, and TV/couch viewing distance. Record unavailable devices as limitations; do not claim support based solely on mocks. Human trials should check whether all corners feel equally controllable and whether the raised-center routes are fun rather than constant passive drains.

Human-validation protocol: provide a Release Candidate build, control sheet and a fillable results template in `docs/validation/human-playtest.md`. Run at least five four-person 180-second matches, rotating seats between matches. Before scoring, ask each participant to explain ball ownership, drain scoring and the route/lock controls; record misunderstandings. Per match record devices/browser, seat assignment, score/drains, time spent cradling, attack-drain share, unclear balls/routes, discomfort and faults. Ask whether shots and defensive saves felt controllable, whether corner assignment mattered, and whether they would play again. Log concrete problems and rerun affected fixtures/one session after fixes. Agents may arrange these checks when authorized and people are available, but must not invent participants or observations. If unavailable, finish the runnable Release Candidate and identify the specific remaining human checks.

Fairness evidence: identical mirrored physical parameters and paired shot fixtures are mandatory. For noisy match-level statistics, run at least 200 seeded scripted matches with seat permutations; report win-share confidence intervals, tie treatment, launch-order effects and paired drain-rate differences. A raw 20–30% share band may identify cases to inspect, but is not a statistical pass/fail gate at this sample size. This is a diagnostic, not proof of human balance or a demand to distort physics until every score is equal. Preserve counterpart geometry when tuning.

### 9.3 Performance budgets and profiling

After 60 seconds of warm-up, measure five minutes on the reference machine with eight rolling balls, animated mechanisms, HUD, and audio enabled:

- 60 fps target: p95 frame interval ≤16.7 ms, p99 ≤25 ms; report dropped-frame counts and exclude deliberate pause/loading intervals explicitly.
- Simulation CPU: p95 sum of simulation work per display frame ≤4 ms at 60 Hz, including the four 240 Hz outer ticks normally due and their eight 480 Hz microsteps; p99 ≤6 ms. Also report microseconds per physics step and active body/collider counts.
- Render CPU target ≤4 ms p95, GPU target ≤8 ms p95 where reliable timer queries are available; report unsupported measurement rather than fabricate it.
- Input sampled at display refresh and consumed next tick: measured command-to-visible-flipper response ≤50 ms p95 on a 60 Hz reference display. This excludes unmeasurable controller firmware/display latency unless tested with external hardware.
- Start with ≤200 draw calls, ≤300k visible triangles, ≤256 MB estimated GPU texture allocation, and ≤30 MB compressed initial runtime download. Report estimates/actual transfer separately; compressed files are not GPU memory.
- Stable memory: after warm-up, repeated rematches and a 30-minute real-time soak show bounded body/event/audio counts and no >10% monotonic retained-heap growth attributable to the app. Use exposed metrics and available profiling tools; garbage-collector fluctuations alone are not leaks.

These are engineering targets until measured. Tune by profiling: instance repeated hardware, reuse buffers, pool voices/events, prewarm shaders, bake static lighting where appropriate, limit real-time shadows/reflections, atlas materials, and lower render resolution/effects. Preserve steel-ball highlights and state readability on low quality. Do not reduce fixed physics frequency, skip ball collisions, or lower accuracy per player to meet a visual budget. Do not introduce workers until a measured bottleneck justifies message/synchronization complexity.

Every report records commit, seed, replay/config hashes, hardware, browser, viewport, DPR, quality, warm-up/sample duration and tool. Headless/software-rendered CI performance is a regression signal, not a pass certificate for hardware frame rate.

## 10. Build, run, and verification contract

**No commands below are currently implemented by this plan.** Phase 0 must create their scripts/configuration. Do not run `npm ci` against the present license-only repository or claim these checks passed during planning.

One-time implementation bootstrap, after checking existing files:

```sh
cd /Users/lmathis/Documents/GitHub/Quadricochet
npm init -y
npm install --save-exact three @dimforge/rapier3d-compat
npm install --save-dev --save-exact typescript vite @types/three vitest @vitest/coverage-v8 @playwright/test eslint @eslint/js typescript-eslint prettier tsx
npx playwright install chromium firefox webkit
```

Resolve versions against the Node/tooling decision before installing; use exact known-compatible versions in a reproducible bootstrap record. This is manual bootstrap, not permission to overwrite files with a scaffolder. Set `.npmrc` to save exact versions. Add package scripts with the following stable interface:

| Command | Implementation contract |
|---|---|
| `npm ci` | Reproduce the committed dependency tree on the pinned Node version |
| `npm run dev -- --host 127.0.0.1` | Vite development server; localhost only by default |
| `npm run typecheck` | `tsc --noEmit` with strict project config |
| `npm run lint` | ESLint over source, tests and scripts |
| `npm run format:check` | Prettier check; do not rewrite unrelated user files |
| `npm run test:unit` | Vitest unit/rules/inventory suite, non-watch |
| `npm run test:physics` | Vitest real Rapier fixtures, seeded and headless |
| `npm run test:browser` | Playwright against its managed local server |
| `npm run assets:validate` | Manifest and runtime asset validation; production mode rejects missing/draft required assets |
| `npm run table:validate` | Schema, IDs, route topology and clearance/anchor checks |
| `npm run table:bake` | Deterministically regenerate checked-in geometry; validation detects unintended diffs |
| `npm run soak -- --seed 144 --ticks 432000 --balls 8` | Headless 30-minute simulated stress run; nonzero on invariant/escape/recovery fault |
| `npm run bench:physics` | Reproducible headless solver/contact benchmark with JSON report |
| `npm run bench:browser` | Headed hardware/browser run, warm-up and sample budget in §9.3 |
| `npm run build` | Typecheck followed by `vite build`, output `dist/` |
| `npm run preview -- --host 127.0.0.1` | Serve `dist/` for production smoke test |
| `npm run check` | Typecheck, lint, format check, unit, physics, asset/table validation and build; browser suite remains explicit |

Implement helper scripts with TypeScript via `tsx` where practical; keep configuration in checked-in files. Document how early phases distinguish draft-asset validation from strict release validation, without allowing missing shipped assets to pass release. CI runs clean install, `check`, Chromium browser flows, and a short deterministic soak on pull requests; run all browser engines and full soak for a release candidate. Upload failure replays/screenshots and concise metrics with bounded retention. Long real-hardware tests are recorded separately.

Use a Vite asset base/path strategy that works from the selected static-host prefix, load WASM/assets with valid MIME types, and verify production URLs on the actual preview. A local server is required; opening `index.html` through `file://` is not a supported run command. Hosting/publishing is a separate user-authorized action, not part of writing this plan.

## 11. Codex/LLM execution instructions and definition of done

### 11.1 Working protocol for each implementation task

1. Inspect `git status`, current files, applicable instructions, this plan, and the previous phase's evidence. Preserve user work. Choose the earliest incomplete phase whose dependencies pass.
2. State a small, testable outcome. Read only the relevant existing modules/docs; do not generate an entire game in one unchecked pass.
3. Implement that slice through the authoritative interfaces. Keep rendering, rules, collisions and asset production separate. Add behavior tests for meaningful rules/physics risks rather than tests mirroring trivial implementation details.
4. Run the relevant checks and inspect the actual browser/fixture for visible changes. Verify failure cases as well as the happy path. A successful build alone cannot prove physics, controls or playability.
5. Record commands, results, selected screenshots/replay IDs and unresolved limitations in `docs/validation/phase-N.md`. Update phase checkboxes only when exit criteria hold; leave blocked criteria explicitly unchecked.
6. Review the diff for accidental asset/cache additions, unrelated edits, debug hooks in production, nondeterminism, phantom forces and duplicated state. Integrate parallel work and rerun affected checks.
7. Report what works, what was tested, and the next dependency. Continue autonomous implementation within the authorized task; do not ask the user to decide routine tuning or library API details that can be tested.

Implementation begins only when separately requested. This planning request does not authorize creating source code, installing game dependencies, producing production art, committing, pushing, or publishing the game. Future agents must not mark these phases complete based on this document's existence.

If uncertainty is technical, create the smallest fixture that decides it. If art tools are unavailable, continue non-art work and report that phase gate truthfully. If a design adjustment is necessary, add a short decision record with the problem, measured evidence, selected alternative and affected acceptance criteria; preserve the core user requirements. Ask the user only for an actual scope/product decision or unavailable required resource.

### 11.2 Release requirement traceability

| Required outcome | Primary phase | Evidence needed for completion |
|---|---|---|
| One shared 16:9 four-corner machine | 2, 3, 5 | Full-table capture, open route chart, four-seat session |
| Physically raised center and 3D gravity | 1, 2 | Height data, release grid, crossing shots, contact debug |
| Fixed overhead readable camera | 2, 5 | 720p/1080p and aspect-ratio captures; every drain visible |
| Authentic rails, ramps, lower/upper flippers | 1, 2, 4 | Hardware inventory, layer fixtures and physical shot replays |
| Bumpers, slings, drains, spinners, targets | 3, 4 | Event/state fixtures and visible mechanical cycles |
| Diverters, locks, kickers and multiball | 4 | Occupancy/cap/timeout tests and complete real release replay |
| Mechanical scoring and attacks | 3, 4 | Attribution ledger and crossfire/opponent-drain examples |
| Simultaneous local couch multiplayer | 3, 6 | Four real inputs, reconnect/pause checks, five human matches |
| Realistic Codex image-skill assets | 5 | Selected generated sources, prompts, manifest and actual game captures |
| Art separated from collision | 2, 5 | Distinct builders/data; unchanged physics fixtures after art swap |
| Reliable build/test/performance | 0, 6 | Clean commands, CI evidence and measured hardware report |
| No magic or isolated quadrants | Every phase | World/force audit, route proof and gameplay review |

The implementation may be reported as **Release Candidate** when every agent-runnable row is evidenced, all production assets and build instructions are present, and remaining human/hardware checks are explicitly listed. Report **Validated Release** only after the primary reference-machine/four-real-pad check and recorded human protocol also pass. Assess enjoyment and comprehension from actual responses rather than certifying them automatically. No placeholder score sensor may stand in for an explicitly requested physical mechanism.

## 12. Known risks, limitations, and decision checkpoints

| Risk / limitation | Planned response and point of decision |
|---|---|
| Fast moving flipper/ball contacts | Prove fixtures in phase 1; CCD is insufficient as an untested assertion |
| Rectangular crown seems to favor one corner | Mirrored geometry/inputs, local fixtures and seat-swapped statistics in phases 2/6 |
| Too many ramp paths obscure or block play | Resolve envelopes and visibility in greybox; simplify decorative complexity before art |
| Crown apex or seams trap balls | Central mechanical hardware, release grid, explicit ball-search diagnostics |
| Simultaneous locks/serves duplicate inventory | Single token manager, atomic reservations and adversarial state tests |
| Realistic render art misrepresents physics | Canonical anchors, explicit separate colliders, UV stencils and debug overlays |
| Generated text/layout/material maps are inaccurate | Deterministic lettering/registration; source review; authored PBR data |
| Keyboard rollover or browser controller differences | Lobby diagnostic, remapping, four-pad primary path and hardware matrix |
| Browser focus/background throttling | Pause, release inputs, reset accumulator; no wall-time catch-up |
| General-purpose solver lacks specialist pinball feel | Documented physical fixtures, tuning and early engine/flipper checkpoint |
| Hardware targets unavailable | Report actual measured setup and leave untested targets explicitly unverified |
| Naming and reference rights unresolved | Working-title status; preserve provenance and existing license; no clearance claim |
| Source history does not include earliest turns | Current explicit requirements control; introduced rules are documented assumptions |

No plan can guarantee fun, image quality, controller compatibility or performance before implementation and testing. These are explicit validation tasks, not reasons to replace the requested physical shared-table concept with an easier unrelated game.

## 13. Plan review record

Completed on 27 November 2026. All reviewers analyzed the complete initial draft without implementing the game or modifying repository files. Their findings were evaluated and incorporated by the author; GPT-6.2 Astra additionally inspected intermediate revisions for consistency. This records reviews and corrections, not independent certification of an unimplemented game's physics or performance.

| Reviewer | Exact selected/runtime model | Completed scope |
|---|---|---|
| Pi / Step 5 Preview | provider `stepfun`, model `step-5-preview`, thinking high | Gameplay, physics, geometry, controls and acceptance review |
| Pi / LongCat 2.5 | provider `longcat`, model `LongCat-2.5`, thinking high | Replay/input contracts, lock concurrency, timing and interruptions |
| Devin / SWE-2.1 High | model `swe-2-1-high` (runtime reported SWE-2.1 High) | API feasibility, geometry/state contracts and executable validation |
| Claude / Opus 5.5 | runtime `claude-opus-5-5`, effort high | Crossing symmetry, physical packaging, mechanism states and release gates |
| GPT-6.2 Astra | model `gpt-6.2-astra`, high reasoning | Initial technical review and repeated revision-consistency audits |

The Pi model IDs above are the explicit verified launch selections; their final responses did not independently self-report a model ID. The first Opus attempt through OpenRouter failed for insufficient provider credit; the completed review used the already-authenticated first-party Claude CLI. No billing/account settings were changed. All completed processes returned successfully.

Material feedback incorporated:

1. **Physical fairness and geometry:** replaced unequal stacked crossfire diagonals with one reflection-symmetric metered elevated junction; defined serial traffic arbitration, vertical envelopes, actual corner funnels, canonical device poses, clear flipper-tip gaps, local fall-line alignment and mirror-safe mesh baking.
2. **Closed mechanical transactions:** added upstream atomic lock reservations, cycle IDs, first/second-admission serialization, deadline pinning, the lock FSM, rollback/commit distinctions, blocked-device watchdogs, explicit ejection/feeder destinations and idempotent drain ledger entries.
3. **Credible contact/timing:** derived a feasible flipper stroke/peak/microstep combination, added a contact-data API proof before attribution, interleaved event reduction with microsteps, and specified one timestamp order and exact match tick interval.
4. **Scoring and readability:** required a real flipper touch before attack-drain bonuses, latched spinner scoring attribution, defined defendable crossfire mouths and tests, retained the overhead view with explicit height cues, contained airborne balls, and constrained search against unrelated balls.
5. **Replays and controls:** defined replay import/schema/hash domains, separated observed live input from recorded deterministic commands, made paired upper-flipper mapping explicit, deferred independent upper buttons, and closed practice/resume/abandon/recovery rules.
6. **Validation honesty:** separated normal-match, successful-multiball and sustained-pressure workloads; corrected tick arithmetic; replaced raw win-share pass/fail reasoning with diagnostics; separated agent-complete Release Candidate from hardware/human Validated Release; added inspection and participant protocols.

Suggestions intentionally not adopted: changing the core fixed overhead view, treating different live hardware samples at different frame rates as identical replay inputs, awarding indefinite post-touch attack assists, or granting a validated release without human evidence. Serve attribution remains a deliberate normal-possession rule; recovery has its own explicit preservation policy. No review was used to remove the shared physical table, requested mechanisms, production image-skill requirement, or no-magic constraint.
