# Quadricochet — end-to-end implementation plan

Status: implementation in progress. The game is being ported to Godot with the Steam Deck as the primary target; §0 records that decision and overrides older sections where they conflict. The web build contains a playable greybox and experimental mechanisms, but has not passed the release gates; see §14 for evidence and outstanding work.
Prepared: 27 November 2026. Working title: **Quadricochet**. Tagline: **Four corners. One machine.**

## 0. Godot port, decided 2026-12-08

The game is being ported from the TypeScript web build to Godot, in `godot/`. This section overrides the rest of the plan where they conflict; the older sections stay as the record of the web build until the port replaces it.

**Why.** On the Steam Deck the web build ran in a sandboxed Flatpak Chrome with no working controller input, and its overhead greybox never looked like the concept art. The user chose to port, to make the Steam Deck the primary target, and to aim for the concept art, a densely populated real-world table, good lighting and deeper gameplay from the start.

**Decisions.**

- **Engine and target.** Godot 4.7.2, Forward+ renderer, GDScript. The primary build is the Linux x86_64 export for the Steam Deck (1280×800); `scripts/godot.sh` tests and exports it, and CI uploads it as an artifact. The web build keeps running until the port covers it, then it is retired.
- **Players and controllers.** The simultaneous four-seat game stays. A Deck takes several controllers at once (its built-in pad plus Bluetooth or USB pads), so any mix of them fills the seats; pressing A on a controller takes the next free corner, and computer players fill only empty seats. Keyboard sets stay for desktop play.
- **Art.** Follow `assets/source/concepts/concept-machine-v3.png` as drawn: navy lacquered playfield with cream pinstripes, enamel corner aprons in amber (triangle), teal (square), magenta (diamond) and green (circle), red rubber, chrome, starburst bumper caps, a lamp rosette at the centre. This supersedes the ivory 1960s direction in §7.1 for the table. The Midnight Salvage playfield carries an original deep-sea screenprint beneath the lacquer. Its mechanical diving bell and rigging are modeled in three dimensions.
- **Table layout.** Two head-to-head machines side by side instead of the crowned four-corner basin of §3. A rounded ridge runs along x = 0 and each half falls at 6.5° toward its short end, where two lower playfields (one per seat) sit either side of a pair of shooter lanes. On the original four tables every seat plays a real lower playfield with walls parallel to the fall line (flippers, slings, inlanes, outlanes, apron), faces the opponent at the far end of its row, and can send balls over the ridge or across the open centre into the other row. The 45° corner pockets tried first left dead triangles against the cabinet and could not fit real flipper geometry on the short sides. Hardware is authored once for seat 1 and reflected, as before.
- **Camera.** Still fixed, centred and identical for every seat, but a straight-down perspective lens (42° field of view) instead of orthographic, so raised hardware reads as raised.
- **Physics.** Jolt at 480 Hz with continuous collision on the balls. Flippers and plungers are kinematic bodies moved every tick, so the ball is struck by real contact. Bumper, sling and kicker coils apply their kick at the moment of contact. A contact counts when the solver resolves it, judged from the contact as Jolt found it at the start of the step: speculative contacts, reported up to 2 cm before two bodies touch, fire no coil, target or cradle check unless the ball closes the gap within that step. Jolt's default angular speed limit (15π rad/s) is kept for now. It stops a ball spinning freely above about 0.64 m/s, so fast balls slide rather than roll; raising it changes the mirrored paths and the calibration, so it is a separate tuning step. The bit-exact cross-runtime replay contract (§5, §9) is not ported; the port is deterministic only within one build on one machine, and replays are future work.

**Port status.** The first slice (`godot/`) has the full table shell and corner hardware (two lower flippers and one upper flipper per seat, slingshots, inlanes and outlanes, a drop-target bank, three pop bumpers, a plunger lane with a one-way gate at its mouth), two ridge bumpers and the centre rosette; the rules of §2 for scoring, drains, attack credit, serving, staggered opening launches and the three-second serve timeout; attribution only from flipper contacts above an impulse threshold; stuck-ball service recovery (a ball that stops making progress for five seconds is lifted off and its token requeued at a shooter with its attribution, since the visible search coils of §2.6 are not built yet); a lobby where controllers join by pressing A; pause with a frozen resume countdown; controller-disconnect handling; computer players; results; and headless tests for geometry, rules and physics, including a 40-second four-computer soak.

The second slice adds the concept's cabinet dressing and lamps that follow the game, one clear ramp per corner with a spinner before it, lock saucers with multiball, and the draft mechanical sounds. Where it differs from §2:

- Spinners score 100 per full turn for the controller latched when the ball passed; the plate turns one way only.
- Locks follow the §2.5 cycle (20-second window, 12-second first-ball hold, 15-second cooldown, any player's ball, a second capture starts multiball with two new balls up that corner's shooter, at least two balls left rolling, the cap of eight). Admission is decided when a ball settles in the saucer: there is no metering pocket or pending reservation, and the saucer centres a slow ball in its cup without a modelled cup surface.

**Midnight Salvage.** Each player can turn the sonar spinner, drop a target, then complete either ramp route to raise the diving bell for 3,000 points. The bell's portholes, kraken arms and rosette respond to the physical switch sequence. Each player keeps separate progress, and a completed expedition can be repeated. The moving pinballs trace reflections into the crowned board and lacquer reflects the live balls. Fixed hardware casts baked ray-traced ambient shadows, and the glazing and metal share a photographed workshop environment.

**Four tables, decided 2026-12-10.** The cabinet takes pluggable table designs, which overrides §1.2's "additional tables are later work". Each table keeps the shared corner standard (lower flippers, slings, lanes, shooter, a lock saucer, bumpers) and adds its own layout, devices, printed artwork, finishes, three-beat adventure, Score Attack goals and hurry-up shots, and a hero toy over the rosette:

- **Midnight Salvage**: as above.
- **Temple of the Jade Jaguar**: an upper flipper on the inner wall, a captive idol-stone ball, three glyph rollover lanes with lane change from the flippers, a temple scoop lock and an outlane kickback that the idol stone relights. Light the lanes, strike the idol stone twice, then sink the scoop for 3,500.
- **Iron Colossus**: a low upper flipper under a flue lane with a spinner, a steel wireform ramp on the inner side, four rivet standups on a diagonal rail, and an up-post between the flippers that each made ramp raises for eight seconds. Spin the flue four times, complete the rivets, then make the ramp for 4,000.
- **Ravenhollow Manor**: upper flippers on both walls, a crypt lock under a mausoleum roof, walled in by gravestone drop targets that stay down for the lock window and while a ball is inside, a stair spinner and an outlane kickback. Knock down the gravestones, rattle the shutters with five bumper hits, then sink the crypt for 3,500.

**Centre-facing tables, 2026-12-11.** Four additional designs aim all four lower flipper pairs at the rosette. The bats turn about 20° around the midpoint of their pivots. The slings and inlane guides follow the new approach and shorter shooter lanes leave the diagonal open. The aprons, drains, fall line, ridge and gravity stay the same. Computers judge incoming balls in the flippers' frame.

- **Jade Jaguar** and **Ravenhollow** keep their adventures and move the inner upper flippers clear of the new shooter exits. On diagonal Ravenhollow the crypt faces the lower bats across an open approach, with the shutters on the outer side.
- **Solar Observatory** has star lanes, a dial spinner and a scoop. Light three lanes, spin the dial twice and sink the scoop to raise the sun in the mechanical orrery for 3,500. Completing the set of lanes lights the lock.
- **Switchback Express** has three signal targets, a wheel spinner and a station lock. Drop the signals to light the lock, hit bumpers four times and spin the wheel three times to send the locomotive around the summit for 4,000.

The lobby shows four straight tables above four diagonal ones. Left and Right cycle through all eight, and Up and Down switch rows on the D-pad or keyboard. A change rebuilds the machine under the joined players and is remembered for the next launch. Each table keeps its own Score Attack record. Ramp entries sit on a closed plinth that ends in a point under the floor, so a ball rolling under a raised ramp glances out instead of wedging.

**RETURN and CROSSFIRE.** Midnight Salvage and Iron Colossus have four ramps each. The other six tables have no diverters. This slice differs from §2.5 and §3.2 in the following ways.

- The first full revolution after half a second of idle toggles a corner's request if the ball went uphill through the spinner. Use the sonar spinner on Salvage or the separate flue on Colossus. Later turns still score. The lamp below the ramp entrance lights in the destination colour for CROSSFIRE and blinks while a change is pending.
- A motorised flap opens in 100 ms and closes in 35 ms. An ordinary request waits for a clear stem. Each step checks the sweep for balls. The oldest request gets the tracks, and a standing request goes to the back of the queue after a crossing. There is no metering pocket. Other corners use RETURN during the crossing. Two close shots on the same stem can both take RETURN if the flap can close safely.
- RETURN follows the U-bend to the same corner's inlane. CROSSFIRE follows a clear track to the opposite corner (1 ↔ 3, 2 ↔ 4). Both tracks fall gently into a level cup above the centre dome. An open crossing trapped slow balls against wall ends. The hub now catches them for 0.3 s and kicks them at 1 m/s toward the receiving ramp. Its flap opens on final approach if the stem is clear. A blocked arrival can roll back to the hub for another attempt. The kicker avoids firing into an occupied half when the other half is free.
- The stem crest followed by the RETURN exit or the opposite track's arrival switch awards 750 once to the ball's controller. The local bend and exit switches still run the Salvage beacon. Both routes count for adventures, Score Attack and the Colossus up-post.
- Level troughs avoid banking slow balls against the inner wall. The floors overlap at one height in the cup. Jolt penetration slop is 0.5 mm to keep balls from sinking into the floor, and the shooter gate leaves 5 mm at either end to swing freely. The 200 ms and paired defensive save gates remain unmeasured.

**Making it fun, decided 2026-12-12.** A review of the port found that it was neither a good pinball game for each player nor a game in which the players affect each other, and that players spent about a third of each match without a ball. [docs/design/research.md](docs/design/research.md) records the research into what makes pinball and four-player games fun, [docs/design/review.md](docs/design/review.md) the measured findings, and [docs/design/plan.md](docs/design/plan.md) the plan: no player waits for a ball, a complete game in every corner (skill shots, combos, a bonus that drains can lose and attackers can take, reachable multiball with jackpots), a shared pot, a three-act match with a last call and an end-of-match bonus count, one lamp language, chimes by magnitude, and computer players that aim. That plan's rule changes override §2 where they land; each is recorded here as it is merged. `scripts/godot.sh telemetry` measures every change against the plan's targets.

**Nobody waits, merged 2026-12-12 (plan Part 1).** A lane guide now fills the V between each pair of shooter lanes' exit arcs, where most stuck balls came to rest (straight Jade Jaguar's centre bumpers already stand in it). In a match, a seat that has had no ball in its corner or lane, and none on its way back, for four seconds is served one up its own shooter: a fifth serve reason, `service`, which assigns the served seat like `normal-drain-return` and retires on drain like a multiball ball, so the base balls stay four. The eight-ball cap holds; a seat at the cap is served when a ball drains. Practice and Score Attack get no service balls.

**Remaining, in order.**

1. The work in [docs/design/plan.md](docs/design/plan.md), in its order.
2. A physical saucer cup.
3. Mechanical ball search with visible coils and gates before service recovery (§2.6).
4. Settings: remapping, volumes, computer difficulty, quality presets.
5. Verification on the Steam Deck itself: frame rate, the built-in controller together with external pads, sleep and resume.
6. Retire the web build: remove the TypeScript sources, npm tooling and web CI.

**Score Attack.** An optional solo mode starts two balls through one shooter
and runs for 90 seconds from its automatic opening launch. Every drain returns
to that shooter with no penalty. After a 750 ms return, the next ball
auto-launches after 1.25 seconds if the player has not plunged it. The normal
feature awards apply. Complete any three of four goals (three bumper hits,
three spinner turns, two drop targets, one ramp) to score a 2,000-point
jackpot and start a fresh set of goals. Only scored feature events advance a
goal. The best completed Score Attack run is saved on the device. The goals,
hurry-up shots and record above are Midnight Salvage's; each table names its
own four goals and four hurry-up shots and keeps its own record.

Both flipper controls work at all four corners in Score Attack. A return
from any corner credits the solo player. At 10, 30, 50 and 70 seconds, the
cabinet calls a bumper hit, a drop target, a full spinner turn and a ramp
completion, respectively. Each call starts at 1,500, falls by 100 per
second and expires after 15 seconds. Either ball can collect the lit shot
once at any corner, in addition to its ordinary score and jackpot progress.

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

The first complete release is a browser-delivered local game requiring no backend or network after the current document and runtime assets have loaded, with exactly four seats in competitive play, at least one of them a person, and a one-person practice/debug mode. Offline reload/relaunch caching is not promised. Four gamepads are the preferred setup; shared keyboard or mixed keyboard/gamepad assignments are supported, and any seat may be a computer player (Easy, Normal or Hard) that presses only that seat's flipper and launch controls, with its inputs recorded like a person's. Any seat may also use on-screen touch buttons, placed beside the playfield rather than over it; on a touch-only screen the lobby starts with one touch seat against three computer players. Two- and three-player competitive balance, online play, accounts, matchmaking, servers, signed or store-published native installers (a debug-signed Android APK is built for sideloading), cabinet electronics, a table editor, and additional tables are later work. Automated test drivers are not the shipped computer players. A successful static build runs without an application backend; installable PWA caching is not a first-release requirement.

Design assumptions introduced here: a 180-second score match, no elimination, four baseline balls and an eight-ball cap, the physical dimensions and scoring values below, and an industrial electromechanical art direction. These were not verified as prior chat decisions. Human testing may change tuning values while preserving the concept and acceptance gates. The machine is plausible virtual engineering, not a build-ready physical cabinet or a manufacturer-certified simulation.

## 2. Player experience and complete rules

### 2.1 Session flow

`Boot → asset loading → title → lobby/input check → ready → 3-second countdown → 180-second match → results → rematch/lobby`.

The lobby shows four numbered corners, device assignments, an illustrated control test, and a ready state. A device cannot control two seats accidentally. Each keyboard seat is explicitly assigned and tested. All four seats must be ready for a competitive match. Practice can start with one seat and a chosen corner; unattended corners retain the same physical geometry, without pretending this is a balanced four-player match.

Practice is untimed, defaults to one base ball, and optionally starts with two to four for mechanism training. Every practice drain returns the same base token to the selected player's shooter, regardless of drain corner; unattended flippers rest. Show training points/statistics without rankings or drain penalties. All physical mechanisms and ordinary lock safety conditions remain the same, so the two-lock multiball path requires at least four available balls. Extra tokens still retire on drain and the cap remains eight. Practice has pause/reset/exit and an elapsed clock, with no automatic result boundary. Competitive rules always use four base tokens; practice is an explicit rules preset, not a physics fork.

In competitive play, one ball starts in each corner's visible shooter trough. Initial launches are staggered by 29 simulation ticks (about 121 ms), in a seeded order rotated between rematches. Start the match clock on the first launch, with all launch paths unobstructed before the countdown. Automatic opening launches use the same calibrated physical launcher as manual releases. No seat can indefinitely withhold the opening ball. In practice, queue the preset's one to four base balls at the selected seat's trough, physically launching one at a time as its shooter clears; start the elapsed clock on the first launch. The competitive four-corner opening sequence does not apply to practice.

The objective is the highest score at the end of 43,200 simulation ticks (180 × 240). Defend the drain at your corner, return balls to the shared center, score on real features, steal ball ownership with your flippers, and send dangerous shots toward opposing corners. Everyone plays continuously. Scores may be negative; there is no elimination. Equal highest scores produce a shared win; no extra sudden-death mode is required for release.

Unattended automatic launches use a calibrated 65% spring-compression setting initially, then a fixture-validated fixed value in the rules configuration. Manual charge ranges from the minimum reliable lane-clear power to full compression. If the three-second timeout occurs after a player has begun charging, the automatic release uses the spring's actual current compression; it does not push a partially compressed plunger forward to an artificial 65% position. Pausing preserves the physical compression while releasing the input. Record spring constant, compression, mechanical losses and resulting exit speed; no unspecified random launch strength is allowed.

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
| Second lock starts multiball | 1,000 | Once when the second capture commits and the release transaction starts |
| Ball drains at your corner | −1,000 | One drain transaction, regardless of which ball it was |
| Your attributed ball drains at another player's corner | +2,000 | Award only if attribution is an opponent of the defending seat |

Own-attributed and neutral drains award no attacker points. Lock captures and ball searches have no standalone score. There are no score multipliers or hidden rubber-band bonuses in v1. Features have a shared physical state: a down target is down for everyone. A player does not have a private virtual copy of the same target bank.

Attack-drain credit additionally requires `attackEligible = true`, established by a qualifying flipper contact since the last ordinary/new-ball serve. Opening, normal return and new multiball serves clear this flag; neutral contacts preserve it, and recovery preserves its saved value. Launcher attribution still credits ordinary feature points, but an untouched auto-launch cannot earn an attack-drain bonus. A subsequent opposing flipper contact both transfers controller and establishes that player's attack eligibility. Neutral is valid in imported diagnostic/recovery state even though normal competitive opening balls are attributed.

### 2.5 Mechanical strategy and attacks

The simplest attack is an aimed, timed flipper shot across the crown toward any other corner. Strong clean shots should crest the hill; weak shots can roll back. Ball-ball collisions create shared-table chaos through ordinary physics.

Each corner also has a ramp assembly with a real two-way diverter: **RETURN** feeds its own inlane; **CROSSFIRE** feeds the opposite corner. Opposite mapping is P1↔P3 and P2↔P4. Adjacent corners remain reachable through open-play shots; no route selector or magic aim button is needed.

A crossfire exit must offer a defendable arrival through the receiver's upper/lower flipper region, never discharge directly behind the flippers or into an outlane/drain. Start the mouth around 0.60 m inward from the receiving drain, offset around 0.08 m laterally in its local frame, with a downward/table-tangent discharge around 2 m/s. Tune the actual route to provide at least 200 ms from visibly exiting the route to the last meaningful defensive contact at its maximum legal arrival speed. Achieve that through geometry, passive losses and calibrated mechanical launch energy, not invisible velocity clamping. In paired recorded arrival tests, correctly timed receiving inputs must save/redirect at least 70% of the selected defendable arrivals and improve the rate by at least 30 percentage points over resting flippers. This is a controlled defendability gate, not a promised live-match save rate.

The first full revolution of that corner's physical spinner during a passage toggles the requested route through a visible relay/motor animation. Ignore further toggles until the spinner has been idle for 500 ms, while continuing eligible revolution scoring. A route change is deferred until the junction occupancy sensor is empty. A ball already admitted keeps the latched route. Lamps and small physical arrows show actual and pending route states. A requested motor transition takes an initial 100 ms; the gate cannot move through a ball.

Each spinner latches `driverPlayerId` and source ball ID on a qualifying positive-impulse rotor contact, copying attribution at contact time rather than reading that ball later. Largest impulse wins simultaneous contacts; stable ball ID breaks an exact tie. A subsequent neutral contact latches neutral. Coasting can score for that stored driver after the source ball drains or changes owner. Unwrap rotor angle, accumulate travel in one direction, and subtract a full turn for each awarded boundary. Reversal beyond a 5° noise band resets incomplete angular progress, preventing back-and-forth jitter from farming turns. Idle means speed below 0.2 rad/s for 500 ms; it clears driver/progress and rearms the single route toggle. Test coasting, two different drivers, neutral contacts, reversal, and multiple-turn bookkeeping. The pinned Rapier build clamps the tested extreme rotor speed below half a turn per 480 Hz laboratory microstep; the playable simulation now samples at 960 Hz. Verify that bound across actual collisions before relying on quaternion unwrapping, and fault if observed angular speed makes the sample ambiguous. If that bound fails, use a physically valid finer sampling method before release.

Completing a corner's three-drop-target bank lights its two-well lock and opens the lock spur for 20 seconds. A valid lock admission takes precedence over the selected ramp output; if capture is unsafe or unavailable, the ball continues along the selected ordinary route. Reset targets after 750 ms only when the bank's moving envelope is clear. Lock admission closes on timeout; already captured balls remain subject to their separate stale-lock timeout. This is a shared physical opportunity that another player can exploit; scoring follows the ball, not the corner label.

Close the mechanism rules as follows. The physical shot order is approach spinner → ramp-entry switch → crest switch → metering pocket/route-commit switch → lock spur or the ordinary RETURN/CROSSFIRE diverter → exit switch. The commit switch latches lock eligibility and route together. Size the protected upstream stopping distance for the maximum permitted entry speed and the gate's complete actuation/settling time, plus a ball diameter; a junction-only occupancy sensor is too late. A physically held ball must be released before a full metering pocket admits another.

Per-lock state machine: `Dark → Lit → OneHeld → Releasing → Cooldown → Dark`. Bank completion in `Dark` starts the 20-second admission window. Further bank completions still score but do not extend or rearm `Lit`, `OneHeld`, `Releasing` or `Cooldown`. `OneHeld` retains the original admission deadline and starts a 12-second first-ball timer; the earlier applicable deadline closes new admissions and requests ejection of the first ball. A valid second reservation pins its cycle as described below, even if either deadline subsequently expires. If that reservation aborts after either deadline, eject when physically clear. Then enter the same 15-second cooldown. An empty expired `Lit` returns directly to `Dark`. A successful second capture enters `Releasing` and then cooldown. A lock capture does **not** earn the 750-point ramp-exit award; a normal RETURN/CROSSFIRE exit can earn it once. A later lock ejection cannot retroactively complete the original ramp transaction.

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
- Each lock has a cycle ID. Serialize admissions while its first ball is still in transit, so a second cannot be misclassified as another first capture. A second admission accepted strictly before both deadlines pins that same cycle until the second captures or aborts; the first ball cannot eject into an incoming reserved ball. At either exact deadline, timeout takes precedence over a new admission. Both deadlines continue running during a pinned cycle. If the second aborts, eject when the earlier deadline is due and the path is physically clear. Before the physical commit point an abort uses the open bypass; after that point a jam uses the blocked-mechanism watchdog and same-token recovery, never a fictitious reverse teleport. Test success and abort immediately before/at/after both deadlines.
- On a successful second capture, commit the multiball start bonus exactly once and begin the release transaction; release both stored balls at least 250 ms apart, then the two reserved balls through their physical feeders. Attribute the start bonus and new balls to the second captured ball's controller; existing captured balls retain their controllers. The bonus remains earned if a later ejector jams or the match ends; a jam uses the watchdog and recovery, while Results cancels unlaunched reserved extras without further score. Close the lock admission, clear the bank award state, and run a 15-second cooldown after release. Extra balls have no fixed lifetime; they retire when drained.
- The earlier admission-window or first-ball deadline requests ejection with no bonus unless the cycle is pinned by an accepted second admission; then follow the pinned-cycle completion/abort rule. Every shooter, metering pocket, lock and ejector has its own progress watchdog, including balls in `Capturing`, `Locked` and `Ejecting`. A legitimate locked wait is not a stalled operation: start its watchdog only when an ejection is requested, or when a pinned incoming operation itself stalls. A blocked exit waits for its swept envelope to clear, retries its calibrated coil at most once per second, and enters mechanical search after five seconds without progress. After ten additional seconds, pause for the same-token service recovery below. Clearing the obstacle resumes the physical queue without duplicating a release or bonus. These watchdogs freeze on pause; they cannot be omitted merely because the ball is not `Live`. Test a normal twelve-second hold, both deadline orderings, and a blocked ejection.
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
| Drop bank | Three faces near `u=0.560`, `s=+0.050,+0.095,+0.140`, clear of both launch paths that cross the corner | Shared down/reset state, local lock arm |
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

Replay format 1 always serializes the checkpoint and marker arrays, using an empty array when there are none. `finalTick` is the number of completed ticks; commands address ticks `0 … finalTick - 1`, and checkpoint hashes describe the state at a tick boundary before that tick's markers and commands. At each boundary, process a checkpoint, then any complete `pause`, zero or more `reconnect` markers and `resume` sequences at that same tick, then the tick's ordered input changes. More than one complete pause sequence may occur before the next simulated tick. A completed replay cannot end paused or contain a marker at the terminal boundary. A checkpoint at tick zero or `finalTick` must agree with the corresponding header hash. Competitive recordings cannot extend beyond the match's 43,200 ticks. The importer checks the app, build, engine and configuration identities explicitly. Bump the replay format when changing these ordering rules.

Define schemas for `TableDefinition`, `MechanismDefinition`, `ColliderDefinition`, `RulesConfig`, `AssetManifest`, `ReplayHeader`, and `GameEvent`. Validate at loading/build time with clear feature IDs and error messages. A single canonical table definition supplies mechanism anchors to both render and physics builders, while each uses separate geometry. The definition declares physical material, contact/sensor groups, local elevation, moving envelope, render asset ID, and permitted mechanical transitions.

Stable event examples: `FlipperContact`, `CoilFired`, `TargetDropped`, `BankCompleted`, `SpinnerTurn`, `RampEntered`, `RampCompleted`, `LockCaptured`, `MultiballStarted`, `DrainConfirmed`, `ServeQueued`, `BallRecovered`, `MatchEnded`. IDs include tick, microstep, source ID, ball ID, and sequence. Maintain an inspectable score ledger recording reason, points, recipient, and originating event.

### 4.4 Tick order and deterministic processing

Use a fixed outer simulation tick of 1/240 second. Every tick:

1. Read queued player commands and requested actuator state. Decrement integer outer-tick timers without applying expiry side effects. A timer due at the start of tick `T` emits an expiry event at `(T, 0, 0)`; collect it with that microstep's contacts and crossings, then reduce the complete batch using the priority below. Timers started during tick `T` for `N` ticks expire at the start of tick `T+N`. Pause advances no ticks or timers.
2. For each equal physics microstep, compute bounded motor/coil motion, then advance physics once and collect contacts/crossings without callback-time mutations.
3. **Before advancing the next microstep**, reduce events in a single total order: `(tick, microstep, quantizedHitFraction, exactTiePriority, featureId, ballId, sequence)`. Swept crossings use their measured fraction in `[0,1]`, quantized to a documented fixed precision. Solver contacts without a time of impact use fraction `1`, never a guessed earlier time. For exact timestamp ties only, priority is qualifying flipper attribution, confirmed drain, timer expiry, other feature scoring, then admission/capture. Resolve competing flipper impulses only within that exact time bucket. A drained/captured ball cannot score or be admitted again.
4. Between microsteps, commit inventory reservations/transitions and safe body additions/removals in stable ID order; update physical gate occupancy and upcoming actuator commands. A newly captured ball must not keep simulating freely in later microsteps. An eligible bumper/sling fires only if contact still exists, or through a validated single swept-contact response at the actual activation point; no delayed kick from a distant device is allowed.
5. After the last microstep, update the match clock/result boundary, publish previous/current snapshots and the ordered event batch, and optionally hash diagnostic state.

Do not reduce all device events only after all microsteps: that loses capture timing and may fire a coil after a fast ball has left. Later timestamp buckets cannot retroactively change earlier scoring. Contact-time fallback has microstep-scale temporal uncertainty; in fixtures where contact/switch ordering matters within one microstep, obtain the contact's swept fraction or refine the integration until ordering is distinguishable. Test target-before-flipper, flipper-before-target, exact drain/admission ties and the fallback convention explicitly. A swept safeguard must replace one missed physical response and must not duplicate a solver response. Never mutate the world while iterating Rapier callback collections. Retain a maximum-speed narrow-switch/coil fixture.

Use a seeded PRNG, integer timers, stable creation/removal ordering, and versioned baked collider data. Record table/rules/asset version hashes, engine version, seed, and tick-indexed input in each replay. Do not use `Math.random()` or wall-clock time in gameplay. Avoid platform-dependent runtime trigonometry for baked initial collider coordinates; generate checked-in numeric geometry/transform data once.

The mandatory determinism domain is the same exact engine/app build and same runtime family/version/architecture. Different browsers/OS/CPUs are an additional reported comparison, not a prerequisite assumed to pass. For hashes, sort stable gameplay IDs, serialize integer states/timers/scores and canonical float32 physics values in fixed little-endian order, normalize negative zero, and reject NaN/infinity as faults. Include mechanism states, inventory/reservations, pending events and PRNG state; exclude renderer/audio/wall-time state. Preserve an exact-state hash for this domain and a separately labeled quantized diagnostic hash (positions 1 µm, velocities 1 µm/s) for broader comparisons; never use quantization to claim exact equality. Diagnostic microunits round the exact binary64 input to the nearest integer, with half ties away from zero; reject values outside signed 32-bit range. Version the complete encoding schema when it is implemented.

The release promise is reproducible replays on the same pinned build. Broader determinism must be tested rather than assumed: Rapier's WASM guarantee depends on identical setup, operations, and ordering; JavaScript transcendental initialization can differ between platforms. Online lockstep is outside scope. [Rapier determinism requirements](https://rapier.rs/docs/user_guides/javascript/determinism/).

Chromium and Node round `Math.atan2` differently in the last bit, which broke the production test that replays a browser recording in Node once the hanging spinner blades began to swing. Mechanism angles that a replay hashes or that feed the next physics step therefore use `portableAtan2` (`src/core/portable-math.ts`), an fdlibm port built from basic IEEE arithmetic only; `tests/determinism.test.ts` replays a practice game with `sin`, `cos`, `tan`, `asin`, `acos`, `atan` and `atan2` all nudged by one unit in the last place. An audit compared 200,000 sampled inputs bit for bit between Playwright's Chromium 159 and Node 24 (V8 13.6): those seven functions differed on 1.5% to 19% of inputs, while `Math.hypot`, V8's own implementation in both, never differed. During a playable step the installed table still calls runtime `sin` and `cos` for flipper and flap rotations and the throat kick direction, and `asin` in the flap opening check. Nudging each of them changed no replay hash over 3,000 ticks of practice or a four-computer match. The rotations reach Rapier, which stores them in single precision, and the `asin` result is only compared. A difference could still surface if a double-precision result straddles a single-precision rounding boundary or decides a comparison tie; that is rare but not impossible. The fork controller, directional pushers and hidden return sump use them only in laboratories or at construction. A new mechanism that keeps an angle or other transcendental result in its own state must use portable functions.

## 5. Physics specification and calibration gates

### 5.1 Balls and passive surfaces

Start with a dynamic sphere of diameter 27 mm and mass 80 g, including angular motion and contact friction. Use one simulation scale throughout; no centimetre/metre conversion hidden in imported models. Initial material tuning ranges: polished playfield restitution 0.15–0.30, steel rails 0.35–0.55, rubber posts 0.65–0.85, sliding friction 0.05–0.20. These are unvalidated starting ranges, not measured material specifications. Record Rapier's combination rules explicitly and tune through fixtures rather than relying on defaults.

Keep global damping very small. If extra rolling loss is needed, apply a contact-dependent, dissipative rolling-resistance model and document its units; do not damp airborne balls as though they were rolling. Spin must affect frictional contact naturally. Do not continually overwrite ball velocity or project it back onto the surface. Flight, ramp departures, rail contact, backspin, and re-entry are real 3D states.

For passive-energy fixtures, disable all powered actuators, use fixed surfaces, and audit each microstep over a ten-second rolling/rebound sequence: `E = 0.5 m |v|² + 0.5 ωᵀIω + mgy`, with a fixed zero datum and the sphere's actual inertia. Track cumulative positive changes in mechanical energy and compare against 1% of initial energy (minimum denominator 0.01 J). Loss through friction/restitution is permitted; external work is not. Test stationary contacts separately for jitter. For powered fixtures, record work/impulses by named mechanism rather than applying the passive threshold to an energized ball.

Create the crown from a clean static triangulated surface, with openings removed for drains. Use consistent winding, well-shaped triangles, and pinned-engine internal-edge correction if supported. Avoid catching balls on triangle seams. Static ramps use explicit collision surfaces and side rails. Moving flippers/targets/gates use convex shapes or compounds, never a detailed moving triangle soup. [Rapier collider shapes and behavior](https://rapier.rs/docs/user_guides/javascript/colliders/).

### 5.2 Flippers: the first technical proof

Begin with convex kinematic flippers driven by bounded, calibrated solenoid-like pose curves. Start with a 55° stroke over 70 ms using a smoothstep angle curve; its peak angular speed is approximately 20.6 rad/s. The playable calibration now raises in 45 ms (peak about 32 rad/s); see the 2026-12-05 note in §14. Hold the raised pose while pressed and return over 90 ms when released, continuing from the actual current angle on early release/repress. Bake/sample the curve reproducibly and measure its derivative. A kinematic held pose has no real coil compliance or weaker holding torque; do not claim otherwise. Use next-kinematic-pose methods so contact response sees motion, not instantaneous transforms. This approximates a strong powered actuator and spring-like return motion, not coil electromagnetics. Do not add a generic extra ball impulse on top of a solver-resolved flipper hit.

Use **four physics microsteps per 240 Hz tick** (960 Hz integration) in the playable simulation. The original two-step configuration satisfied the simple tip-displacement estimate but allowed two reproduced moving-flipper crossings in the seeded fixture; four steps contained those cases and the sampled sweep. Bound the peak angular speed and retain those regressions. Record the selected solver iterations and CCD settings with benchmarks; never vary fidelity with frame rate.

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

Voluntary abandonment is also available when all seats are assigned. The 30-second wait applies while a device is missing, until abandonment has first unlocked; reassigning all seats permits the normal voluntary action, and a later disconnect does not re-lock an already-unlocked action. Tab and Enter are reserved for menu navigation; a remapped Space remains usable for gameplay without activating a focused button.

Shared keyboards may not support eight simultaneous flipper keys. Include a visible rollover check using all four pairs and offer remapping/gamepads if presses disappear. Software cannot repair hardware ghosting. Nudge/tilt is intentionally deferred: a shared physical cabinet impulse affects everyone and needs separate griefing/fairness design.

### 6.2 UI, audio, and settings

HUD: four scores, corner identities, countdown/timer, current ramp route and lock lamps, brief event feedback, pause state, and contextual reconnect message. Results show final ranking, drains, attack drains, ramp completions, multiballs, and rematch readiness. A help overlay explains ownership, drain penalties, physical route switching, and lock progression with a concise diagram of the shared machine.

Menus use semantic HTML, keyboard focus, visible focus styles, readable contrast, scalable text, and labeled controls. Offer master/music/mechanical volumes, mute, reduced flashes/trails, gamepad vibration off, quality presets, fullscreen, and remapping reset. No strobe effects or screen shake are required. Avoid relying on color for ownership or feature state. The game requires fast visual timing; do not claim full accessibility of the physical action merely because menus are accessible.

Use mechanical audio: coil knocks, rubber/steel impacts, rolling variation, gate clicks, target reset, spinner chatter, drain/trough travel, launch, and restrained score chimes. Generate simple procedural prototypes, then use authored or properly licensed samples with manifest provenance. Image generation does not produce sound. Scale contact sound with impulse, rate-limit repeated voices, spatialize subtly by screen position, and cap the voice pool (start at 32). Unlock Web Audio after a user gesture, handle rejected playback, and use zero gameplay timing dependencies on audio completion. Optional gamepad vibration follows eligible own-corner flipper/bumper events and never substitutes for visible feedback.

## 7. Required image generation and asset production pipeline

### 7.1 Production rule and visual direction

**Implementation agents must use Codex's `imagegen` image skill to create realistic production pinball raster assets.** A release made solely from flat debug colors or downloaded stock pinball graphics does not satisfy the request. Read the installed skill from the current skill catalog when starting the art phase; do not depend on this author's personal skill installation path. Use its built-in image-generation tool by default. This planning task does not generate assets or call a paid image API.

Image generation produces concepts, surface art, decals, and material sources, not rigged 3D models, trustworthy collision meshes, or automatically valid PBR maps. Physical balls, flippers, rails, bumpers, gates, target bodies, ramp floors, posts, and cabinet geometry must be authored parametrically or modeled to the validated table definition. Generated photos cannot replace these moving meshes. The final camera must show real depth and material response, not a full-table photograph with sprite balls overlaid on it.

Visual language (revised 2026-12-04 at the user's request, replacing the original navy direction, which read as a generic modern interface rather than a pinball machine): a believable early-1960s American electromechanical machine. Ivory painted playfield with silkscreened black and vermilion linework and mustard accents; stenciled geometric cabinet paint in vermilion, mustard and black over ivory; stainless side rails and lockdown bar; black backglass windows showing ivory score reels; typed ivory instruction cards; phenolic push buttons in chrome bezels; translucent inserts and plastics, subtly worn paint, physical screws and brackets. Avoid navy or blue grounds; blue belongs only to the cyan seat identity. The navy prompt examples below are retained as the history of the first art pass. Corner identity accents use the four colors/shapes in §2.2 consistently. Keep ball-contact areas and openings visually legible. No fantasy energy, floating machinery, misleading painted holes, branded manufacturer logos, or unlicensed copied table art. Use real lighting to illuminate modeled surfaces; avoid baked directional highlights on tileable base-color maps.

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

The current validator represents a completed review as `{ "result": "approved", "reviewer": "…", "date": "YYYY-MM-DD" }`; reference records use `path` and one of `style-reference`, `edit-target`, or `layout-constraint`. A `covers` list records which corner identities, hardware types and audio events an atlas, parametric source or sound family supplies. This is a validation contract, not a replacement for inspecting the actual assets.

For release, each audio record uses a mono or stereo Ogg Opus primary and a PCM/float WAV fallback. Alongside the primary `runtimePath`, `sha256` and `byteBudget`, it records `fallbackPath`, `fallbackSha256` and `fallbackByteBudget`, with both paths relative to `public/assets/`. The validator checks Ogg page checksums, stream framing and Opus headers and independently checks the WAV container and both hashes; real browser decoding and listening tests remain required. Draft WAV-only samples can be exercised by the greybox, but they do not pass strict release validation. The current image validator accepts inspected PNGs, so the initial production path uses PNG masters and runtime derivatives until another image format receives equivalent validation.

Example schema instance for planning (nulls must be filled before release):

```json
{
  "id": "tex.playfield.base.v1",
  "status": "planned",
  "kind": "baseColor",
  "sourcePaths": [],
  "runtimePath": "textures/playfield-base-v1.png",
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
- Simulation CPU: p95 sum of simulation work per display frame ≤4 ms at 60 Hz, including the four 240 Hz outer ticks normally due and their sixteen 960 Hz microsteps; p99 ≤6 ms. Also report microseconds per physics step and active body/collider counts.
- Render CPU target ≤4 ms p95, GPU target ≤8 ms p95 where reliable timer queries are available; report unsupported measurement rather than fabricate it.
- Input sampled at display refresh and consumed next tick: measured command-to-visible-flipper response ≤50 ms p95 on a 60 Hz reference display. This excludes unmeasurable controller firmware/display latency unless tested with external hardware.
- Start with ≤200 draw calls, ≤300k visible triangles, ≤256 MB estimated GPU texture allocation, and ≤30 MB compressed initial runtime download. Report estimates/actual transfer separately; compressed files are not GPU memory.
- Stable memory: after warm-up, repeated rematches and a 30-minute real-time soak show bounded body/event/audio counts and no >10% monotonic retained-heap growth attributable to the app. Use exposed metrics and available profiling tools; garbage-collector fluctuations alone are not leaks.

These are engineering targets until measured. Tune by profiling: instance repeated hardware, reuse buffers, pool voices/events, prewarm shaders, bake static lighting where appropriate, limit real-time shadows/reflections, atlas materials, and lower render resolution/effects. Preserve steel-ball highlights and state readability on low quality. Do not reduce fixed physics frequency, skip ball collisions, or lower accuracy per player to meet a visual budget. Do not introduce workers until a measured bottleneck justifies message/synchronization complexity.

Every report records commit, seed, replay/config hashes, hardware, browser, viewport, DPR, quality, warm-up/sample duration and tool. Headless/software-rendered CI performance is a regression signal, not a pass certificate for hardware frame rate.

## 10. Build, run, and verification contract

The commands below define the implementation contract; phase 0 must create and verify their scripts and configuration. The original planning checkout was license-only; consult the current repository state before running bootstrap commands or claiming checks passed.

One-time implementation bootstrap, after checking existing files:

```sh
cd "$(git rev-parse --show-toplevel)"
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

Implementation was subsequently requested and is authorized. Future agents must not mark these phases complete based on this document's existence.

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

## 14. Implementation progress note

The checkout now contains an experimental four-seat greybox with physical flippers, shooter lanes, drains, pop bumpers, slingshots, drop targets and spinner rotors, plus partial match and input flows. Keyboard remaps persist and are used by the lobby and game; the current audio uses nine draft sound samples with Opus derivatives and WAV decode fallbacks, and remains incomplete. A physical metering-stop laboratory prototype has been reviewed and tested separately but is not integrated into a ramp. The ramp/diverter/lock/multiball system, production presentation, release tooling and validation are not complete. Some physics and lifecycle fixtures pass, but the phase 0–6 exit criteria have not been established. The phase checkboxes above remain authoritative; this greybox is not a release candidate.

A preliminary generated machine/material style board is retained in `assets/source/concepts/` with its prompts, revisions and hashes. The first study had incorrect identity colors and shapes and was rejected; the later revision matches the four planned identities. It is an illustrative visual reference only: the generated hardware and openings are not authoritative, and registered production art awaits validated geometry and UVs.

The greybox now records an abandoned competitive match in memory without a winner and returns to the lobby with an explicit notice. During a missing-controller pause, the abandon action becomes available 30 seconds after the device first goes missing; practice can exit immediately. A browser fixture checks the timing boundary using a controlled elapsed-time value. Keyboard remapping now identifies the player to assistive technology and restores focus after remapping, cancellation or reset. This does not complete the remaining session, replay, or accessibility release gates.

Subsequent review corrected completed-tick abandonment, retained the unlocked abandon action across later disconnects, restored held keyboard state after reassignment, ignored repeating keydowns, and preserved ordered key edges at the first tick after countdown. Pause, results and lobby controls retain focus across their tested redraws, spare-device lists refresh on disconnect, and a failed reset or rematch offers a route back to the lobby. These are tested greybox behaviors, not a complete accessibility or replay pass.

A local production build loaded its lobby and practice flow both through Vite preview at `/` and through a static server mounted at `/quad/`. The root-preview lobby, practice, pause and exit smoke flow also ran in Playwright's Chromium 159.0.8154.6, Firefox 159.0 and WebKit 27.2 on this Mac. Playwright WebKit is not real Safari or a controller-hardware test. Strict asset validation still fails because the release manifest and approved runtime assets have not been created; this preview is not an approved deployment or release.

An interactive 1280×720 browser inspection exposed inherited lobby scrolling that clipped the table and top scores when practice started. The game now returns to the top and sizes its 16:9 frame to keep the scores and controls within that viewport; a browser regression checks those bounds. This does not replace the required production-art readability review.

The development-only accelerated browser fixture now stops on simulation faults instead of advancing past them. Its results tests observe the real countdown before fast-forwarding; they verify the results/rematch flow, not 180 seconds of real-time performance. A review also found that a fault raised during the final match tick could be overwritten by Results. The clock now preserves the pause and freezes scoring when Results is actually entered. If a shooter recovery interrupts a tick before physics, the clock does not consume that tick; after acknowledgement the simulation retries it. A fixture triggers an actual blocked-shooter recovery on the final tick and verifies the subsequent physical tick and result boundary. The recovery notice remains visible during the whole pause.

The reflected laboratory ramp approach can carry a ball already on its floor to the proposed crest in all four corners, including with the current hardware present. A preliminary 36-shot playfield scan at 2–5 m/s with a 200 g rotor found no spinner-to-crest traversal. Reducing the prototype rotor to 20 g produced one successful scanned approach, repeated with a real spinner contact at all four reflected corners. This narrow fixture does not establish shot accessibility, robust entrance geometry, or energy calibration; the ramp is deliberately not installed in the playable greybox. The central junction, return paths, lock spur and clearance/defendability tests are likewise outstanding.

A separate equal-height crossover laboratory uses reflected inbound and outbound lanes, physical stops and two lifting guides. Four queued balls reach their intended opposite outlets in a staged physical pocket-pusher fixture; another fixture checks that a swept ball blocks guide motion. The guides lift above the sidewalls before changing route, and sampled collider-overlap checks across all ordered route changes with stops raised find no intersections with the other laboratory colliders. The stops lift above the floor; sampled overlap checks cover their movement, and a ground ball passes each of four mouth lines while they move. A revised pusher lowers from above, leaving the inlet rail continuous. Sampled overlap checks cover its stroke on all four routes, and 12 m/s side-impact fixtures remain contained at the former rail openings. Arbitrary traffic, a full-pocket bypass, upstream stopping, full mechanism watchdogs, guide supports, broader underpass clearance and actual table integration remain unverified. A separate cup experiment can hold and eject one physical ball using a moving pusher after an exit-clearance check, but it is not yet connected to capture routes or inventory.

An independent physical review found that the earlier pusher rail slot permitted a 12 m/s ball to escape, its stroke intersected fixed rails and deck hardware, the earlier downward metering stops obstructed ground-level underpasses, and the earlier segmented guides overlapped when stowed. The mechanisms have been replaced by the lifting designs described above. With 80 mm side guards and a 2.8 m/s plate speed, a controlled centered paired-route fixture crosses the outlet trough on the same step in all four directions with at most 0.08 mm reflected error up to that point. Ten of eleven sampled lateral entry offsets meet the 1 mm target; one reaches 1.47 mm, so the full sweep still fails. Reflected collider vertices agree within 1 µm, but the unfinished downstream route prevents a complete two-second parity test. The centered fixture measures approximately 0.64 m/s at the laboratory outlet; the later descent and approximately 2 m/s defensive arrival are not yet built or validated. The queued-ball fixtures check radius-aware deck occupancy, contact during the drive, and a directional crossing within the outlet trough before releasing the next ball. A laboratory controller now allocates simultaneous requests through the junction arbiter, sequences the guides, stops and pusher, holds the inlet open until the pusher parks, and aborts a stalled pre-commit reservation after two seconds without moving the balls. The pusher checks every ball's predicted sweep against its remaining stroke and refuses a selected target rebounding toward the plate. Taller laboratory rail guards contain 12 m/s side shots at the sampled rolling and airborne heights up to 60 mm above the starting position; the full glass-height airborne envelope still needs proof. Two balls in one pocket can still block the pusher, and physical upstream metering, bypass and recovery are missing. These gaps block table integration and central packaging sign-off.

The `assets:validate` release command now checks for a production manifest, required asset families, approval, source and runtime paths, hashes, budgets, PNG dimensions and alpha, and Ogg Opus framing with a separately hashed WAV fallback. It intentionally fails until a manifest exists. Its image-format support and coverage of individual production deliverables are still incomplete; container inspection is not an audio decoder, and it is not a substitute for art generation, listening or visual review.

The laboratory junction exposes allocation priority and checks both predicted and realized intrusions before committing an exit. It measures actuator motion as watchdog progress. It can abort a stalled reservation while the inlet is still closed; once inlet opening begins, the current prototype cannot safely abort because it has no independent upstream hold or physical bypass. A stall in that phase therefore remains on the longer watchdog/fault path, which does not meet the two-second reservation requirement and blocks release integration. The allocation diagnostic is not yet connected to a full replay.

The replay input format now has a standalone recorder for authoritative tick commands, checkpoints and pause/reconnect/resume markers. It validates the completed artifact through the import path and rejects commands at the final state boundary. A separate tick driver validates identity and checkpoint hashes and refuses to retry after a partial target failure. A one-second greybox fixture drives the same recorded commands and a real pause/resume at 30, 60 and 120 Hz and compares hashes of detached session, ball and current mechanism state together with Rapier's opaque world snapshot. Its versioned debug-subset encoding uses little-endian fields and SHA-256, but retains generic binary64 numbers rather than the required physics-specific f32 and quantized diagnostic schemas. The snapshot's byte stability has only been sampled in this pinned setup, and unfinished mechanisms are absent; this is not the release exact-state replay hash. Neither component is connected to the live session or a released playback flow; reproducible match replays remain unfinished.

Format 1 cannot encode a recovery that pauses during an attempted tick after its commands were applied but before physics advanced. Its markers precede every command at that boundary, and its driver treats an incomplete step as failure. A released recorder and player must explicitly represent the ordering of interrupted attempts, pause/resume and subsequent commands, using a new format version; format 1 must not silently claim to replay that case. Input sequence numbers now remain monotonic when a device observer is replaced, and the live frame scheduler stops immediately after an incomplete or terminal tick rather than consuming more input in the same frame. These fixes do not connect recording to gameplay.

An experimental format 2 uses a strictly ordered event stream of checkpoints, command changes, pause/reconnect/resume markers and tick attempts marked completed or interrupted. An interrupted attempt must be followed by a pause and a later resume before another attempt; commands after the resume retain their same simulation tick and increasing sequence numbers. An explicit terminal event represents abandonment or practice exit, including an exit while paused after an interrupted attempt. Repeated interruptions of the resume countdown do not generate duplicate pause markers because the simulation remains paused until the real resume. Fault acknowledgement happens at that actual transition. If the last completed tick pauses for a post-physics recovery, terminal-boundary markers may record acknowledgement and the transition to Results before the final hash; a checkpoint at that boundary describes the state before those markers. Imports are limited to 64 MiB, two million events and 128 events at one tick. The standalone recorder validates events incrementally and refuses an oversized append rather than silently dropping it; an overlong practice session needs explicit handling by the eventual UI. A recorder and driver replay an actual pre-physics shooter recovery to the same diagnostic final hash, and a real post-physics final-tick recovery produces identical Results state through Resume and Exit. A synthetic playback target exercises terminal-boundary ordering. Format 1 remains separately validated. Format 2 still lacks full-state release hashes, identity tied to finished table and assets, and a user-facing playback flow, and its production-session wiring has not yet passed integrated release review.

Format 2 now labels captures as `session` or `diagnostic`, records whether its initial simulation state is ready or running, and explicitly records the practice seat when applicable. A start event allows a session to begin before the opening countdown and permits abandonment before the first tick. A competitive session must reach the result boundary or explicitly record abandonment; a practice session must record exit. Short experimental captures remain diagnostic rather than appearing to be completed matches. Session playback requires an adapter that reports its phase and checks that an interrupted attempt really paused. Its recording limits can also be reached by excessive same-tick input or reconnect activity; the eventual live UI must surface failure and must not present an incomplete capture as a valid session. At one attempt event per tick, the 64 MiB limit bounds an otherwise empty practice recording to roughly 83 minutes; normal input reduces that duration.

An experimental wrapper now records lifecycle and command calls on a real simulation and replays a paused practice session with a diagnostic hash. Production sessions offer a local diagnostic-replay download after Results or return to the lobby, and a local verifier imports a compatible recording and replays it in a separate simulation under a selectable synthetic 30, 60 or 120 Hz schedule. It compares the initial and final diagnostic hashes and checks any checkpoints present in the file. Its synthetic schedule changes how replay ticks are batched; it does not render the replay and does not establish actual 30/60/120 Hz rendering equivalence. The production browser fixture starts practice, checks the captured input edges, pauses, exits, downloads the recording, verifies it in the browser and replays it against a fresh simulation on this Mac. Replay controls survive lobby redraws; a failed latest recording is reported without misrepresenting an earlier download. A production browser regression creates an earlier capture, exceeds the per-tick event limit in a later session, and verifies the warning and retained earlier download. Recording is disabled under the development server because hot reload does not refresh its fingerprint. A trial of live ten-second checkpoints was removed after 30 Node measurements of the four-ball snapshot and synchronous diagnostic hash on this Mac gave a 17.3 ms median and 32.9 ms 95th percentile, enough to risk a visible frame hitch. Checkpoint collection needs a measured, ordered off-thread design before being enabled in live play. Build-time fingerprints conservatively cover the checkout's source, dependency lock and assets; the component hashes are likewise conservative. A browser user agent string plus the Rapier version does not establish the exact runtime-family and architecture identity required for a release replay, the diagnostic hash is not the complete release schema, and the verifier does not provide visual replay playback.

The greybox drain mesh is generated into a numeric file with `npm run table:bake -- --write`; `npm run table:bake -- --check` rejects drift from its generator and is the default when no option is supplied. The playable drain collider and visible mesh both consume detached copies of those baked numbers. Raw numbers are validated before typed-array conversion, and the separate visual lab also uses the frozen mesh. This freezes only the current experimental drain mesh, not the remaining table geometry or the unapproved crown contour. Its larger production bundle and the full asset pipeline still require the planned performance and release checks. An independent review identified thin triangles away from the apertures; mesh-quality and seam-contact tests remain open. Replay identity is not yet bound to the actual table data.

An independent review found balls could settle at the mathematical corners behind the drain guides. The playable greybox now has a visible convex chamfer filler in each corner, extending to the glass, as called for in §3.1. Four-corner assembled-world samples at 1 and 12 m/s and four heights remain outside those sealed regions; the slow samples also cross the aperture and reach the sump. Both subsequent independent reviews reproduced reachable stationary pockets between the original low guides and chamfer. Taller guides offset 15 mm outward now close the sampled airborne access: 28 of 144 short-guide samples stopped in those pockets, while none of the same 144 taller-guide samples did. Twenty-four nearby accessible ground releases drained. Sampled plunger, flap and flipper strokes clear the offset guides; fixed guide intersections with lane and sump hardware still need review. A regression starts on the accessible side of the now-sealed guide and tests oblique airborne approaches instead of spawning a ball inside the sealed region. The experimental compact-fork packing fixture still fails against the new filler; the geometry, broader airborne trajectories and accessible-region release grid remain unaccepted, and the filler and guides are not yet in the final baked table definition.

The greybox now exercises a draft procedural rolling-noise loop, with gain, playback rate and stereo position driven by geometric surface-contact and spin telemetry. Separated airborne balls and supported slides are excluded, a short contact-loss fade and speed hysteresis reduce restart chatter, and smoothing is based on elapsed frame time. Rolling loops share the 32-voice limit with other sounds, give way to one-shot cues when the pool is full, and stop on pause, results and disposal. Muted or unavailable rolling audio skips the contact queries. This provisional sound has documented generation commands and hashes, but has not been auditioned or approved; gates, target reset and trough travel remain missing, and no production audio gate is claimed.

Another independent review reproduced a stationary ball on the playable side of each shooter-side guide and a high-speed oblique drain crossing that escaped the sump. The existing sensed side kicker was moved 2 mm inward so it physically contacts the four reviewed guide-side cases; those samples now travel beyond the no-progress threshold while the coil operates. The sump walls now extend from just below the aperture to a lower floor, and the reproduced fast oblique shots are contained in all four reflected corners. A seeded accelerated match then exposed a separate wedge between a shooter rail endpoint and the flap. Extending only the inner side rail past the flap clears that exact seeded failure without the inter-lane overlap caused by extending both rails; the same 43,200-tick headless seed now reaches Results with no recovery. These are focused fixes, not proof of every guide, rail, sump, traffic or full-match configuration. The side kicker overlaps fixed lane hardware in the current geometry and requires a complete moving-envelope and passage review.

The follow-up guide review sampled 840 fast near-aperture entries at 480 and 960 Hz; none of its 219 confirmed crossings escaped the monitored sump volume within one second. It also found stationary pockets around fixed drop targets. A separate four-seat test of one such release through the actual game loop moved the same token more than 20 mm without a recovery pause, with the target mechanisms active. That single gameplay fixture does not resolve the other sampled static pockets or prove the full playable release grid.

A preliminary flat fork with a fixed angled guide could send selected shots through both mirrored branches, but its scan stalled or rebounded at most tested entry speeds and was discarded. A second isolated fork uses two physical centering jaws that start with a 46 mm opening, close to a 28 mm cradle, wait for the held ball's translation and spin to settle, and lift before a striker changes orientation above the lane and drives the ball into either branch. Separate physical upstream and outlet stops hold a follower while the selected ball leaves; an experimental controller sequences the jaws, striker and stops, and fixtures cover both branch choices, sampled actuator clearances, fourteen low-speed centering/route combinations and grounded or airborne followers at 1 and 12 m/s. The floor now slopes three degrees downhill, and a pivoting physical divider and separated exit channels replace the initial fixed guide. Thirty-six sampled combinations of 0.4–12 m/s arrival, three lateral offsets and both branch choices settle and complete the isolated route; translated and rotated frames also pass sampled routing tests. A separate feeder experiment holds a ball against a physical staging stop before releasing it through an upstream gate into that pocket, with another closed gate holding a sampled 12 m/s follower; translated, rotated tests route it to either branch and exercise the feeder watchdog. Twelve sampled staging arrivals at 0.4–12 m/s and three offsets settle against the stop and feed the pocket. That experiment still starts with a ball already in its staging section, and does not establish a real upstream admission, full-pocket bypass, or full-volume containment. The feeder and router now share a pocket lease, check predicted intrusions before moving actuators, and retain that lease on a fault or returning ball. Fixed side rails bridge the pocket while the jaws lift. A feeder may be reused after a completed physical route. Watchdog search requests, fault recovery, and bypass actuation remain laboratory gaps. This does not yet provide an actual return path for a full pocket, a protected upstream admission and positioning sequence, full same-token recovery, or integration with the crossover and table.

The compact fork experiment has a laboratory connection to a crossover inlet using a tapered curved trough joined to a short straight mouth. All 72 sampled fork-to-inlet shots reach and settle for at least 250 ms in the metering pocket using the game's ball material, and a separate four-ball fixture sends four physically held balls through the crossover in allocation order. Two 12 m/s samples initially failed after correcting the ball material: the centering jaws lifted while substantial vertical-axis spin remained and the ball drifted out of alignment. Waiting for spin to fall below a provisional surface-speed threshold fixes those samples, but an independent review reproduced a persistent low-spin stall with frictionless jaws. The current laboratory jaws approximate opposed soft friction pads by allowing 0.2 mm of commanded rigid-shape compression. Sampled closure checks bound penetration below 1 mm and ball speed below 0.15 m/s; six positive and negative spin samples up to 75 rad/s complete without a watchdog fault. Separate ±888 rad/s samples still fault after the spin remains near 377 rad/s; raising pad friction alone did not resolve the stall. A sustained physical braking mechanism is needed. This is a provisional contact approximation, not calibrated compliant-pad mechanics or proof of the two-second upstream reservation limit. The fork fixture's input speeds are measured upstream, before centering and the striker. A separate 48-case test starts balls inside the crossover approach at 0.4, 2, 6 and 12 m/s, with three lateral offsets at all four reflected inlets; each stays within a broad containment envelope and settles for 250 ms in the held pocket. Extending the approach roof was necessary to contain the faster samples. These tests do not establish every legal speed, airborne height, follower arrangement or downstream arrival. A previous fully curved mouth deflected the first ball at the inlet-to-deck transition, while an earlier long straight mouth stalled incoming shots; the current short mouth and approach avoid those sampled failures. The four candidate fork placements and moving stops have passed sampled clearance checks against the current greybox, cabinet glass and crossover hardware (the joined static trough surfaces are intentionally excluded from the overlap test). The inlet and outlet troughs are mutually clear, and sampled guide, pusher and metering-stop strokes clear the other laboratory hardware. A 12 m/s upward-shot fixture now exercises the top-glass collider in the playable greybox. The fork and crossover remain laboratory components, not installed gameplay. An independent review also identified missing follower metering and bypass, inadequate release/recovery handling, and unmeasured defender arrival. These remain release blockers. The guide motion guard now includes a separate raised-airborne envelope and restricts configurable guide positions to that tested envelope.

An independent review reproduced an airborne ball clearing the closed laboratory inlet. Taller physical stops and a separate overhead guard block that exact trajectory and sampled 1, 6 and 12 m/s approaches from 350–435 mm in all four reflected directions; full-volume, mid-actuation and real-table clearance remain unproven. A second review reproduced a similar overflight at a closed outlet, and a separate outlet guard blocks that specific case. The laboratory controller rejects missing, moving and wrong-pocket reservations and requires ordered inlet and center crossings before crediting an exit. A separate follower fixture confirms a remaining deadlock: after a fast follower settles beside a held ball, the controller cannot complete the first passage without the missing upstream hold and RETURN bypass. `test:routing-experiment` includes that failing fixture deliberately; the laboratory is not ready for integration.

An additional experimental upstream swing stop is positioned ahead of the crossover pocket. In a reflected follower fixture launched at 12 m/s, actual contact with the closed stop holds the follower upstream while the original staged ball exits in all four corners. An independent review measured only 1.4–2.7 m/s immediately before contact, so this is not evidence of stopping a follower at 12 m/s. Separate close-range direct shots do contact the stop above 11.9 m/s and remain on its upstream side in all four corners at both 480 and 960 Hz; these do not establish the upstream stopping distance or rebound containment. Sampled empty strokes clear the existing junction colliders and, in a separate fixture, the current table and other experimental routes with all four stops moving together. A 40.5 mm sphere fits at sampled open positions; 1/6/12 m/s centered shots launched upstream reach and settle for 250 ms in the pocket, although several 6 and 12 m/s shots physically touch the open leaf. Predicted swept balls halt opening and closing. These passage samples do not prove a continuous opening envelope or unrestricted passage. A broader fixture exposed high-speed overflights because the inlet roof ended before the stop; a laboratory roof extended to 95% of the curved inlet blocks 72 sampled local approaches at three heights, three offsets and 1/12 m/s in all four corners using the game's ball friction and restitution. Twenty-nine samples rebound beyond that fixture's upstream boundary, where no feeder is installed, so those tests do not establish end-to-end containment. Sampled junction pusher strokes clear the longer roof and all four closed guards. This remains a separate lab component: it is not wired into the reservation controller or playable game, and its bypass, upstream rebound handling, jam recovery, multi-ball, actuator-support and full moving-envelope clearance remain open. The original unguarded follower fixture still fails.

A separate upstream reservation prototype now reserves a crossover inlet before selecting the physical fork branch and selects the other branch when the inlet is full. Its four-seat laboratory fixture verifies that a later ball takes a physical RETURN trough toward its corner while the first reservation remains held, and that the reserved ball then traverses the crossover. A sloped, continuous deck edge replaced the earlier exposed vertical edge, which was launching one sampled ball upward into a second striker contact. The RETURN trough has static clearance against the greybox, crossover and fork hardware. Earlier apparent landings used only a height band. A subsequent positive-impulse check falsely rejected even a controlled ball resting on the crown: in that setup Rapier reported no crown solver impulse. A calibrated replacement requires crown/ball geometric contact and an outward normal velocity change; all four RETURN samples show that evidence with actual ball material, although simultaneous contacts could contribute and independent attribution is still required. After correcting the CROSSFIRE fixture to use actual ball restitution, three of four unboosted samples stalled in the junction. A provisional polished deck coefficient of 0.05, at the lower end of §5.1's range, allows all four sampled shots through the outlet and yields the same landing evidence. The sampled unboosted outlet speeds are only 0.37–0.43 m/s; the approximately 2 m/s starting target, 200 ms and controlled-save requirements remain unestablished. The revised path avoids a measured static overlap with the RETURN route, but neither route is installed in gameplay. Safe admission into the upstream feeder and complete recovery are also missing. A pre-commit abort retains the occupied inlet reservation and now permits a same-ball retry once clear; physical bypass/recovery and timeout handling are still required.

An additional four-seat fixture now feeds the lead and follower through the physical fork staging mechanism before the reservation router chooses their branches. This still starts each ball inside the feeder's staging section; a real upstream admission path, full-pocket diversion before that section and complete same-token recovery remain open.

The provisional ramp approach is not connected to the packed feeder. For P1 the compact fork frame is `(-0.700, 0.260, -0.350)` with zero yaw: its upstream floor begins at `x = -1.150 m` and its branch outlet is at `x = -0.450 m`. A proposed turnback that placed the feeder mouth at `x = -0.250 m` reversed that frame and was rejected. The ingress layout, upstream capture and route energy therefore still need a physically validated design before central packaging can pass.

A downstream stop-and-striker experiment can accelerate sampled shots through actual physical contact. A relocated actuator passes sampled empty-stroke clearance against the current table and route hardware. An independent review found that the old settle check accepted a ball at the wrong height or a replacement ball and that its apparent outlet-mesh support produced no load-bearing solver contact in the reproduced stopped case. The laboratory now latches the ball identity, requires appropriate height and actual support, and uses a physical floor plate; the identity and support regressions pass. With that plate, the earlier successful speed samples no longer hold: the 1.85 m/s striker calibration produces approximately 1.3–1.67 m/s in several sampled exits, while an experimental 2.5 m/s calibration sent some balls behind the receiving flippers and was withdrawn. The 200 ms and paired save-rate gates remain open. A separate curved discharge extension clears sampled static hardware, excluding its intended own gate and floor-plate intersections, but its physical shots lose excessive speed. A laboratory watchdog requests search after five seconds and freezes a stalled actuator after fifteen, but physical search and same-token recovery are not connected. Traffic isolation and repeated operation have not been established. These experiments are not part of gameplay or the accepted route geometry.

Additional striker trials at 1.95 and 2.05 m/s still missed the sampled outlet-speed target. At 2.15 and 2.25 m/s one measured arrival was effectively behind the receiving region, and the stricter paired fixture did not register a crown landing. Those settings are rejected; increasing the striker speed alone does not resolve defendability.

Before adding the support plate, a preliminary paired fixture compared four physical arrivals with resting flippers and with both receiving flippers pressed 100 ms after discharge. It measured zero qualifying inward redirects in either condition, so it failed the 70% and 30-percentage-point release gates. This small timing sample does not establish whether other inputs or a redesigned route would succeed; it is evidence against accepting that setup, not human balance evidence. The revised supported outlet has not passed its speed or paired-save gates. In the first revised trace, a 1.33 m/s arrival fell into the receiving sump without a registered crown contact; the other revised arrivals have not yet been characterized under the tightened fixture.

An instrumented sample also shows the proposed exit colliding with a corner pop bumper approximately 50 ms after discharge and rebounding away from the receiving flippers. Moving that bumper pair wider improved two samples under the earlier momentary-velocity criterion, but the placement overlapped other scoring hardware and was withdrawn. The paired laboratory now requires a qualifying flipper impulse, an immediate inward velocity change and at least 30 mm of inward movement without an intervening strong collision. It uses the visible outlet plane and an actual crown contact rather than a height-only landing estimate. It still steps the physics world directly and does not run the game's contact-driven coils or full drain lifecycle, and its small sample does not establish maximum-speed reaction time. Even a future passing result in this fixture would require confirmation through the actual simulation and replay machinery.

A separate direct-arrival scout tests 24 paired 2 m/s crown launches near `u = 0.60 m`, without an outlet track. A review found that its original redirect check permitted additional flipper hits and retained stale contact metadata, so those earlier results are withdrawn. The tightened scout aggregates other contacts, requires an outward-to-inward velocity reversal and uninterrupted forward travel, and records the winning contact. At a 40 ms press lead, four timed shots, all at players 1 and 2, achieved the 30 mm redirect while their resting counterparts did not. At each of eight sampled leads from 50 to 150 ms, the postselected reflected `u = 0.60 m`, `s = +0.08, -0.08, +0.08, -0.08 m` subset produced a timed redirect for all four corners and none at rest; sampled leads of 20 and 30 ms did not. Presses were chosen retrospectively from the corresponding resting-contact measurements. This is exploratory evidence, not a pass of the defendability gate: there is no connected route, the fixture steps Rapier directly without real coils or the drain lifecycle, and no maximum-speed or human reaction test has been run.

The existing outlet lies on the opposite lateral side of that candidate. Six sampled changes to its direct-launch heading produced no qualifying redirects across the matched four-corner set, so a change of heading alone has not established a defendable outlet.

A provisional loop toward the candidate landing region has no sampled static intersections with the current table, junction apart from its intended outlet seam, RETURN paths or fork bodies, but each mirrored pair intersects its counterpart. Twelve shots injected into the outlet failed to reach the loop exit. Temporarily opening side rails around the crossing did not fix those samples and removed containment, so that variation was withdrawn. The loop needs a redesigned physical crossing, metering and end-to-end shot proof before it could be considered for integration.

A separate packing search found a possible reversed-fork placement at mirrored `(±0.60, ±0.50)` m, 0.25 m above the datum. Four such experimental forks and their sampled gate strokes clear the current table, ramp approaches and junction. This fixture does not include the required connecting tracks, RETURN and CROSSFIRE outlets, full moving envelopes, or a physical shot; the roughly 0.32 m planar gap from the existing ramp crest still needs a feasible supported turn. In addition, a direct shape test finds the current ramp approach intersects multiple junction colliders in all four corners. Those parts are not joined, so this is a blocking layout collision, not an accepted seam. The original route remains the active laboratory arrangement pending those checks.

An earlier experimental curved ingress to a reversed fork remained unproven: using the game's ball friction and restitution, all four sampled 3 m/s shots stalled or returned before reaching the staging pocket, and only one of four reflected 8 m/s shots reached staging. An earlier 8 m/s result with different ball materials is superseded. An initial raised-crest variation did not deliver any of the four sampled 3 m/s shots and was withdrawn; a later different crest is described below. An instrumented original shot slows to a stop while climbing around the bend, then rolls back; a feasible physical boost or different routing geometry is still required. These speeds are injected inside the trough and do not establish a shot from the playfield.

A separate flat-fixture brake experiment applies force to two dynamic pads, not directly to the ball. It reduces sampled positive and negative 888 rad/s initial spin below the fork threshold within two seconds; Rapier clamps those initial spins during simulation. The fixture records real pad contact impulses and less than 0.15 m/s ball translation, but observes up to roughly 2 mm of rigid-shape penetration. A second experiment mounts force-limited, prismatic-joint jaws in the compact fork. An earlier lowering stroke intersected the parked striker; slower lifting/lowering, unloading the pads before lift, recentering them before opening and additional solver iterations clear the sampled empty stroke and nine loaded reflected/sloped cases. A sampled unrelated-ball sweep holds the anchors and motors. Extreme-spin cases still take about six seconds, the additional solver cost is unprofiled, and the safety checks do not cover the full moving envelope, actual followers, reservation timeout or calibrated pad compliance. Neither experiment repairs the default extreme-spin fork regression or is installed in gameplay.

A provisional curved, roofed ingress takes a different path to a reversed fork and clears sampled static table and junction shapes, excluding its intended crown entry and spinner. Its first 3 m/s physical shots slow and roll back before reaching the fork in all four corners. It has not yet been checked against the reversed forks, outlet tracks, minimum underpass clearance or full moving envelopes, and it is not a functioning replacement ramp.

A temporary motor-wheel experiment made real contact with those balls, but neither tested wheel size carried the sampled shots to the fork. Its rail opening had not been proved safe, so the wheel and opening were withdrawn. The ingress needs a different energy and containment design.

A separate upward-shot fixture found that a ball could pass through a low roof when floor and roof shared one triangle-mesh collider. The covered trough builder now assigns the roof its own collider and exposes it for ownership and clearance checks. Twenty-four sampled vertical shots at 0.5–12 m/s, three offsets and two roof heights stay below the roof; existing crossover inlet and fork-route samples pass with the split collider. This is sampled evidence, not a full airborne-envelope or high-speed seam proof.

A wider-turn revision can carry four sampled balls that begin roughly two thirds of the way along the trough through the rear gate and into feeder readiness. The same fixture still fails from the entrance, and it does not establish full-path energy, actual spinner entry or release safety. A 100 mm channel overlapped other hardware and was withdrawn; the current 70 mm channel has sampled static, gate and ball-envelope clearance at rolling height and at 40 and 75 mm above the floor. Its latest late-start samples succeed in only two of four corners; unsampled airborne positions and full moving-envelope checks remain open.

The ingress prototype targets a reversed fork at `(±0.70, ±0.50)` m, not the earlier `(±0.60, ±0.50)` placement. Its endpoint height and heading are now checked against that fork's frame, and its four troughs clear sampled rear, staging, upstream and outlet gate strokes. This does not cover the jaws, divider, pusher or joined static seams. An independent review found the earlier proximity-only shot fixture could not prove admission; the revised fixture requires the same ball to cross the rear gate and reach feeder readiness, and currently fails before admission. An end-to-end replacement must start on the playfield and pass the spinner as well.

A coarse static scan of 540 four-fork arrangements found 36 with no sampled intersection between each candidate and the current table, ramp approaches, junction or the other candidate forks. A review found that rotations alone did not reflect the divider's initially asymmetric pose; the lab now selects the reflected initial divider pose on the appropriate two corners. A pose fixture checks both axes and isolated shots still select either branch. The scan still does not establish the known ramp–junction clearance, actuator motion, underpass margin or connecting tracks. A shorter ingress experiment toward `(±0.925, ±0.55)` m failed its initial in-trough samples. An independent review found that a later tapered trial counted a ball as soon as its center crossed the gate plane, without requiring its full radius to clear, and used different ball materials from gameplay. With a full-radius crossing and the actual ball materials, only one of twelve sampled shots cleared the gate. An experimental angled contact kicker fired in two samples but did not produce any successful gate crossings; a separate overhead-pusher trial also produced no successful crossings. Both unproven mechanisms were removed. Neither track is accepted or has passed packing or feeder checks.

Lowering that experimental fork to 0.20 m improved four of twelve isolated shots, but a direct shape test found the associated ingress intersects junction hardware in every corner. That height and track are rejected; the shot results do not establish a clear or symmetric route.

The latest complete routing-experiment run passed 477 of 511 cases and failed 34 across ten files, including follower deadlock, real ingress shots, the four ramp–junction clearance cases, outlet speed and paired defendability. Its experimental joint-jaw link also failed one case at the previous alignment threshold. Subsequent changes described below have individual coverage but have not yet been included in a fresh full run.

The compact fork's constant-width floor also occupies space outside its entry walls. An experimental tapered mesh reduced that footprint but caused one of the existing 36 physical fork shots to fault on its branch crossing; the original floor was restored. Narrowing it requires a mechanically equivalent floor and repeated branch, feeder and contact validation.

### Timing decision: bounded simulation debt

A sustained simulation rate between 90% and 100% can eventually exceed the 250 ms debt cap even though it does not meet the two-second 90% slowdown threshold. Retaining all missed ticks, keeping debt bounded, and continuing indefinitely cannot all hold together. When adding a frame would exceed the cap, enter the same performance pause and require the normal ready countdown before resuming. The 90% rolling-window check and the single-gap check remain additional triggers. No gameplay tick is skipped.

### Geometry experiment: corner working surfaces

The first experimental single tangent collar caused a measured fall-line reversal: at P1 `s=0`, height fell from approximately 94.7 mm at `u=0.420` to 89.0 mm at `u=0.460`, then rose again. A full upper-flipper planar margin also overlaps the neighboring corner's tangent patch. The experiment is withdrawn pending a validated contour. The laboratory temporarily uses the analytic crown and aligns each flipper to the local tangent at its own pivot; this is a prototype, not acceptance of a replacement release geometry. A final decision requires full swept clearance, matched reflection, release-grid and shot evidence. The original collar and no-trap gates remain open.

The current straight shooter floor follows the corner tangent and is approximately 20 mm above the analytic crown at its `u=0.400` outlet. A passive flap initially let returning balls pass below that raised floor; a tapered-floor experiment then failed launch and return fixtures. The current greybox instead closes the underside with a modeled lip and uses a visible motor-driven stop beyond the outlet. Its launch fixture, four reflected return fixtures at 0.3–12 m/s, and its swept clearance against the lane and crown pass. The stop opens before a launch and closes only with a clear sweep; broader obstruction, energy and release-grid evidence is still required.

### Contact-threshold calibration, preliminary

At the earlier 480 Hz laboratory rate, an 80 g ball resting on a stationary kinematic horizontal surface produced a steady 0.001635 N·s normal impulse from gravity alone. The initial 0.001 N·s attribution threshold therefore misclassified steady support as a hit. The current greybox uses 0.0025 N·s; the isolated resting fixture rejects that support while a 0.05 m/s held-surface rebound still qualifies. This is a preliminary laboratory calibration, not evidence that every supported or multi-contact configuration and slow legal save meets the release gate.

At the playable simulation's revised 960 Hz rate, the same support fixture measured 0.0008175 N·s per step. The existing 0.0025 N·s threshold rejects that steady support and still admits the isolated 0.05 m/s held rebound at both rates. Other weak, moving and simultaneous contacts still need calibration.

An isolated CCD rail fixture with seed 144 now executes 10,000 physical impacts at 0.5–12 m/s and incidence angles up to 65°, with varied impact heights and lateral positions. It observed zero complete crossings and zero missing rebounds; the deepest sampled center penetration past the ideal first-contact plane was approximately 6.9 mm. This is evidence for that rail fixture only. It does not cover moving flippers, two-ball interactions, all airborne heights, or the full phase 1 escape gate.

A second seeded fixture sampled 10,016 physical impacts against the real lower and upper flipper shapes at rest and fully raised, across all four corners and both sides. It observed no full crossing through the flipper envelope and recorded a positive solver impulse plus a normal-velocity response for every shot; the deepest sampled center penetration past the ideal first-contact plane was about 7.4 mm. These are stationary-pose impacts in an isolated world, not the required proof across moving-stroke phases, two moving balls or the assembled table.

The seeded moving-flipper fixture found two crossings at 480 Hz after real contacts, both reproduced separately. At 960 Hz, the two exact cases remain contained and a 17,600-shot isolated sweep recorded 17,393 contacts and no sampled interior crossings. The playable simulation now uses four microsteps per tick; shooter preflight, flipper stroke, spinner idle and target movement retain their wall-clock durations. This is a physics decision, not completion of phase 1: two-ball, assembled-table, attribution recalibration and performance gates still need proof. Standalone laboratories that explicitly use 480 Hz remain labeled as such.

At 960 Hz, separate fixtures now cover two opposing moving balls and, in each corner, two moving balls striking both simultaneously moving lower flippers. These small isolated cases do not replace the broader multi-ball, assembled-table or adversarial phase 1 sweeps.

A preliminary 2,400-tick headless four-base-ball comparison on an Apple M4 Max, Node 24.22.2 and Rapier 0.21.0 measured grouped four-tick simulation p95 of 1.44 ms at two microsteps and 2.26 ms at four; the respective p99 values were 2.93 and 2.42 ms. Both used four solver iterations and one CCD substep. These short unwarmed runs omit rendering, audio, eight-ball pressure and the release reference protocol, so they are not a performance pass.

A subsequent independent review found that the experimental joint-jaw pad motors continued moving when a fast designated ball blocked the anchors or when the fork controller faulted. Both paths now command a motor hold that retains its initial position target under load. Focused tests exercise a contacting ball and a controller fault. Another review measured substantial coast after a pad was already moving: the hold is force-limited, not an instantaneous brake, and safe stopping distances remain unproven. Reusing the same simulation tick for more than its allotted physics time or misreporting Rapier's timestep now faults. Provisional casts against fixed colliders detect sampled lift, motor-unload and coasting obstructions; they do not prove the cast margin can be maintained against arbitrary momentum. After those changes and the alignment adjustment below, the joint jaws passed 72 sampled fork-to-inlet shots. These checks do not cover moving obstacles, the full rotational/ball envelope or every obstacle configuration, and the joint jaws remain an uninstalled experiment. The default jaws still fail the two extreme-spin cases.

One joint-jaw shot drifted 0.087 mm beyond the former 3.5 mm striker-alignment threshold while the jaws lifted. The laboratory now accepts up to 4 mm and uses the measured ball position for striker aim. Four reflected 12 m/s offset shots passed with sampled striker-to-hardware clearance, and eight boundary-aim strokes cleared the isolated fork at both branch directions. This is not a complete moving-envelope or safety sign-off.

The separate fork/crossover follower fixture was using a different ball material from the game. With the actual game friction and restitution, its four sampled branch-and-crossover cases pass at the existing 2.8 m/s pusher setting. A 3.6 m/s trial failed all four, so the actuator setting was not changed. The fixture's downstream follower is not a complete game landing or recovery test.

An experimental higher crest on the reversed-fork ingress initially passed three of four sampled 8 m/s in-trough shots at a 13.6 mm normal offset, but its final slope did not match the fork. After correcting the three-dimensional entrance tangent, two of those four shots reach feeder readiness; all four 3 m/s samples and all eight shots at a 14.5 mm offset fail. The sampled static, moving-gate and ball-envelope checks and strengthened tangent check pass for the corrected revision. A smoother turn intersected other hardware and was withdrawn. An independent review found that the fixture omitted four existing game balls from mechanism sweeps and allowed environment overrides to silently change its stated shot speeds. The corrected fixture includes those balls and fixes its speeds and start point. It is not an end-to-end ramp, and robust energy, symmetry and full packing remain unresolved.

The bounded `bench:ingress-scan` scout compared the current shape with five alternative height profiles and three steel-range trough restitution values in one corner at 3 and 8 m/s and both initial offsets. None admitted a 3 m/s shot or an 8 m/s shot at the higher offset; the tested restitution values did not admit any of the four shots. This scout is not a reflected, clearance or end-to-end acceptance test; its candidates do not change the installed geometry.

A further bounded scout perturbed seven intermediate ingress control points by up to 40 mm horizontally in 24 seeded variants. None of the 96 one-corner samples at 3 or 8 m/s and the two initial offsets reached the feeder. No candidate was installed; this does not search the space of possible track layouts or mechanisms.

A short straight-pusher probe made physical contact with a 3 m/s ingress shot, but drove it upward at roughly 4 m/s or more and its stroke intersected two other colliders in the sampled pose. It is rejected as an entrance booster; neither the contact nor its timing establishes a safe or valid ramp route.

An outlet-booster probe at 2.7 m/s produced roughly 2.01 m/s at one sampled laboratory crossing, but only three of four reflected laboratory cases met the 1.7–2.5 m/s band. In the assembled-table fixture two of four samples were outside that band. The current 1.85 m/s laboratory actuator setting is unchanged, and no boosted outlet or defendability acceptance is claimed.

A 36-case crossover drive scout sampled three speeds and three stroke lengths across all corners with current gameplay hardware. The 120 mm stroke at 2.8 m/s sent all four sampled balls out of the junction, but direct moving-collider checks found it intersects other hardware; the trial was withdrawn. The shorter 60 mm stroke remains in the laboratory and does not reliably clear all corners at the current 960 Hz microstep rate. Redesign the physical pusher and its swept clearance before integration. The latest full physics run had six failures across the extreme-spin fork, fork packing and crossfire game-safety fixtures; the routing experiment still had 38 failures.

A two-segment pusher path was also tested: the original diagonal stroke followed by a 20–60 mm axial extension. Sampled empty-stroke geometry cleared the junction, but in the real-ball scout only one of four shots exited, the same as the baseline. The experimental mechanism was removed; geometric clearance alone does not establish a viable physical route.

A subsequent one-corner grid and reflected four-corner scout found a provisional guide setting of 45 mm intercept and 24 mm lateral offset. With the original 60 mm pusher stroke, all four sampled unboosted crossfire balls reached the outlet; the slowest required about 5.8 seconds from the request. Sampled moving-guide and pusher clearances pass, and the four unboosted game-safety landing samples pass, but the follower test, boosted outlet, defendability, ramp packing and full routing requirements remain open. The full physics suite at this setting reports 699 passing and three failing tests: two extreme-spin fork cases and the fork packing check. This remains a laboratory candidate pending independent review, not an integrated or release-ready crossover.

Opus 5.5 independently tested 2 mm start shifts and found the provisional guide candidate and old default each passed only 8 of 16 shifted samples; the candidate also produced an invalid-exit fault. The candidate was therefore withdrawn and the original 52 mm / 28 mm defaults restored. A centered four-corner pass did not establish robust routing; wider position, rate, clearance and exit-speed tests remain necessary.

A laboratory reproduction using the regular game-ball factory stalled a joint-jaw fork striker after the target had slept earlier in the operation. All six standard-fork cases (zero and ±888 rad/s at 480 and 960 Hz) completed when sleep was disabled. Independent review showed the target was already awake by the time the striker drove; the immediate failure was its sweep guard, and the exact solver/contact cause remains unproven. The global sleep change was withdrawn to preserve live-ball behavior. The experimental fork controller instead wakes only its reserved target before sampling its sweep, without changing pose or velocity. Twelve isolated standard-fork samples covering both output branches, zero and ±888 rad/s, and 480/960 Hz pass; a separate fixture checks that an unrelated sleeping ball stays asleep. A 2,400-tick four-base-ball headless sample on the Apple M4 Max reported approximately 1,990 ticks/s and no recovery, but it is not the required eight-ball browser performance or soak gate. The focused gameplay and joint fixtures passed; with the restored original crossover guides, the full physics suite reported 702 passing and six failing tests across fork spin, fork packing and crossfire landings. The sample timing was taken during the withdrawn global-sleep experiment and does not certify the current release configuration.

A trial of making the joint jaws the default fork mechanism was stopped and reverted after the existing moving-hardware, speculative-contact and reflected-frame fixtures failed. The successful targeted-wake cases are therefore retained only as experimental evidence; the proven default remains the earlier kinematic jaws, including their unresolved extreme-spin failures.

Repeating the static four-fork placement grid after the corner guide and filler changes found 17 clear candidates out of 540, down from the earlier 36. This scan excludes connecting paths, moving envelopes and baseline collisions; no candidate is accepted until those and physical ball trajectories pass. The current full physics run, including the expanded joint-jaw regression, reports 709 passing and six failing tests.

A pusher-angle experiment keeps the original guide settings and 60 mm stroke. A 1.10 z/x slope cleared sampled empty sweeps in all four directions and sent all four centered balls out, but one of sixteen ±2 mm offset samples stalled; a 1.09 slope failed two of twenty centered/offset samples. The outlet speed remains far below the attack target and follower safety is unproven. The original pusher direction remains the default; the angle option and scout are laboratory tools, not a release solution.

A bounded SWE-2.1 ingress review was attempted via Devin but timed out without a final report; no conclusions are attributed to it. The separate Opus review of the proposed global sleep policy also timed out. Sol completed its sleep investigation, and Opus and Sol both completed independent guide-placement and earlier live-replay reviews; their actual findings are reflected above.

A separate material scout combined the 1.10 pusher-angle candidate with 0.10 guide friction and explicit maximum-combined steel-guide restitution of 0.35, 0.45 and 0.55. Across twenty centered and ±2 mm samples each, only 4, 6 and 5 balls respectively reached the outlet. These material trials were withdrawn; guide material calibration still needs a physical redesign and energy tests.

Aligning the experimental 1.10-slope pusher to each settled ball before staging did not remove the sensitivity: 16 of twenty centered/±2 mm samples exited, compared with 19 of twenty without alignment in the same narrow scout. The alignment trial was removed; neither result covers arbitrary accepted pocket positions, moving traffic or the required exit speed.

Unexpected frame or guarded lifecycle errors now stop an active session with an accessible recovery screen and prevent publishing a partially mutated replay. If a presentation error occurs after the final match tick, the final ranking and rematch controls remain available instead. Cleanup releases audio, simulation and render resources independently, and a failing Gamepad API is treated as unavailable in the lobby. Production tests exercise frame failure, a pause-callback failure, and recording-limit messaging; a full-match browser fixture checks Results preservation. These are failure-path checks, not substitutes for the unfinished release replay, device or accessibility gates.

A bounded LongCat 2.5 shooter-lift experiment timed out without producing either the requested files or a final report. The existing return still places a ball in the shooter after the hidden timed path; a physical feeder and its guarded transfer remain open.

A follow-up review found that the first Results recovery stopped controller discovery and that a constructor failure after renderer creation could leave listeners alive. Results recovery now continues an input-only animation loop, and construction cleans up an initialized view before rethrowing. A browser test injects a post-results failure, assigns a newly connected simulated controller and readies the rematch; a production test injects an initial resize failure and checks that no stale game listener replaces the returned lobby. These focused checks do not certify all platform failures or physical-controller support.

A subsequent Sol 6.2 review found duplicate Results polling after an event-time presentation failure, a second polling failure leaving stale readiness, replay-copy errors masking recovery, and a pre-renderer startup cleanup gap. The recovery loop now replaces its pending frame, clears controller readiness if polling fails, preserves an accessible fallback when replay copying fails, and cleans up the simulation on early startup errors. The updated full browser suite passed 24 tests and the production suite passed nine, including focused injected-failure cases. These checks do not close the remaining release gates.

The lateral shooter-feed laboratory candidate has a hooded start, guarded gate and contact striker. Fixtures cover one settled feed and subsequent physical launch in each reflected corner, the same sample beside current machine hardware, a stopped and resumed striker behind another ball, a gate stopped by an obstructing ball, and closed-gate backflow samples up to 12 m/s. Sampled moving-part intersections exposed and led to removal of floor and side-kicker overlaps; a duplicated floor edge initially trapped the launched ball and was replaced by a seam. The static collision check allows intended fixed joins and checks at 60 Hz, not a continuous swept envelope. An experimental controller sequences the gate and striker, confirms contact and a physical lane crossing, waits for plunger contact, and faults after a stalled operation; it does not yet reserve the full shooter path. A Sol 6.2 review reproduced an airborne closed-gate escape and two actuator stalls. A separate upper shield blocks that specific escape and a reflected grid of heights, speeds and offsets; the transaction opens the gate before driving and rejects the reviewed off-position start. Those are sampled laboratory checks, not proof of all trajectories or traffic safety. At that point the candidate had not yet been integrated; the later increment below connects its covered handoff and adds limited traffic checks. Wider coverage and service recovery remain open. The latest routing run had 477 passing and 38 failing experimental cases; the latest physics run had 710 passing and six failing cases. A bounded LongCat research request, a separate LongCat feed review and a bounded Opus feed review timed out without reports; the Sol feed review completed.

A second Sol 6.2 review found that the experimental feeder's caller-owned target could be replaced, completion could use an older plunger observation, changing timestep could shorten the settling window, and a blocked start received one tick of false watchdog progress. The controller now latches identity, completes only after the current physics step, accumulates elapsed settling time, and tests the exact five- and fifteen-second thresholds. A later-arriving shooter occupant now stops the committed striker; tests cover clearing an obstruction and four simultaneous laboratory transactions. These controls remain provisional until the complete route and all moving envelopes are validated.

A gravity-fed sump now carries a ball beneath the opaque playfield before the two-second return deadline in the playable simulation. Corrected Rapier ray tests explicitly reject the API's `-1` miss sentinel; the initial uncorrected check falsely treated misses as occlusion. The final four-corner grid covers 324 aperture entries at three positions, three lateral offsets, three lateral velocities and 2, 6 or 12 m/s downward; the sampled ball was contained and covered at both two and three seconds. A four-ball fixture passed beside the current machine, and the compact sump clears the cabinet and corner fillers. A full seeded unattended match reached Results after fixing a protruding wall that trapped undrained balls. These are sampled checks, not proof of every entry or same-sump traffic.

The return handoff tests coverage against the projected frozen-mesh boundary before removing a drained ball. This avoids treating a finite set of rays as proof that the whole ball is covered and avoids a Rapier ray miss on a welded mesh row. The renderer no longer hides a ball at an arbitrary world height; the actual playfield can occlude it. Sol's integrated review identified that the destination was spawned openly into the shooter and that stalled returns lack the required mechanical-search and visible service-queue behavior. The next increment connects the side feeder to address the open destination; service recovery remains open. Opus was attempted for the sump review but timed out without a report. The production suite passed nine tests after stabilizing the zero-tick countdown fixture; the latest full physics run remained red with seven failures in fork packing, extreme-spin jaws and crossfire.

The subsequent live integration now creates the replacement body under the physical feed hood after the source is covered, and the gate and striker feed it into the selected shooter before its launch timer starts. The shooter floor was rebuilt as one joined mesh after separate coplanar floor pieces caught launch balls; preloaded opening balls now rest toward the inner rail. Four-corner drain-to-feeder practice fixtures, a two-ball same-sump queue, four-corner opening launches with ±1 mm starting variation, and a diagnostic replay paused during a physical feed pass. This is not a release gate: feeder faults still need the required search and visible service recovery, wider eight-ball contention and geometry coverage remain open, and the rest of the routing/lock/multiball work is not integrated. The full browser suite passed 24 tests after this integration. LongCat 2.5 implemented the feeder component replay snapshots and its work was checked against the component and integration tests.

An unattended physical lifecycle batch now completes ten full 43,200-tick matches across different seeds and opening rotations without a recovery. This samples the current four-ball greybox only; it does not establish the required successful multiball, sustained eight-ball stress, input-device, human-play, or performance gates. A fresh slow ingress trajectory still loses momentum while climbing and rolls back before reaching the reversed fork. Step 5 Preview's separate crossover analysis and LongCat's lock-rules review timed out without final findings; they are not counted as completed reviews.

An independent Sol 6.2 live-integration review reproduced an airborne ball entering a closed shooter, a delayed fourth opening, a held Launch input lost during feeding, and unlaunched extras retained at Results. A transparent physical canopy blocks the reviewed airborne case and 60 reflected height/speed samples; its flap sweep is clear in a sampled fixture. The launch-path guard now evaluates a time-correlated sweep, allowing the exact `0, 29, 58, 87` schedule in sixteen seed/rotation fixtures while still blocking a direct fast approach. A held Launch begins charging after the fed ball arrives. Results cancels capture reservations and retires unlaunched extra tokens. Feeder retry after clearing an obstruction no longer immediately re-pauses, but the required automatic search and visible same-token service trough remain open. A shared side kicker now alternates among persistent contacts, fixing a two-ball starvation trap exposed after the feeder was installed. Opus was attempted for the live-feed review but timed out without a report.

The feeder now signals a five-second search and, when a staging gate can safely move, performs a guarded close/open cycle; occupied unsafe envelopes defer motion. Tests cover the cycle, an occupied lane, clearing the obstruction, and resuming after a feeder timeout. This is a partial mechanical search, not the complete machine-wide search or visible service-trough recovery required for release. The latest full physics run reported 804 passing and six failing cases; a trial of higher kinematic-jaw friction did not reduce the two extreme-spin failures and was reverted.

A further independent Sol 6.2 review identified a mid-tick feeder fault that could skip event reduction and break Resume, retained physical bodies for drained extras, and retained unlaunched feeder transactions at Results. A feeder fault now completes the current tick and all feeder callbacks before pausing. Retired drained extras travel physically until fully covered before removal, and Results cancels feeder transactions. Focused tests cover a coincident drain, two concurrent feeder callbacks, covered removal, and Results cleanup. Separate fixtures check the whole projected spawn sphere under all four hoods and exercise a real competitive drain/return with pre-established attack attribution. The visible service trough, full search, and integrated lock and multiball remain unfinished. LongCat service-trough and ingress-design requests timed out without final reports.

Opus 5.5 independently reviewed that correction and found that removing a visible unlaunched extra at Results violated physical continuity. Results now leaves its body frozen in place while retiring its token. The review also found skipped end-of-tick search checks, incomplete messages for simultaneous feeder faults, and a Resume mutation before validation; those paths were corrected. The required same-tick service-trough recovery for a stalled feeder and a watchdog for a retired extra that cannot reach cover remain open.

The latest full physics run passed 809 of 815 cases; the remaining six are two extreme-spin fork cases, one fork-packing case, and three crossfire landings. Three additional 20-sample scouts using the 60 mm crossover striker at slopes 1.12, 1.15 and 1.18 respectively left seven, four and twelve balls without confirmed exit. These settings do not improve on the earlier 1.10 trial enough to accept the route; they do not prove safety, downstream arrival or defendability.

A low-speed service-tray prototype pushed a ball to the existing feeder start by real contact in all four corners, but its static hardware intersected the cabinet walls and adjacent components. That placement was rejected and removed; the successful transfers do not establish a safe or integrated service recovery. An inside-cabinet route still needs clearance, contention and visible-transfer proof.

A bounded inside-cabinet scout (`npx tsx scripts/scan-service-placement.ts`) found 213 reflected sets of non-overlapping ball centers in a 5 mm grid, including local `u=0.310 m, s=0.350 m`. It checks the stationary sphere against current colliders and other candidate spheres only. Those points are not a service tray: the floor, striker, gate, moving envelopes, passage through the existing feeder wall, and simultaneous recovery capacity remain to be designed and validated.

The logical lock now retains each reservation's tick in its replay state and rejects captures dated before that reservation, as well as a second admission dated before the first capture. This protects event ordering but does not replace the unimplemented physical lock, two-second progress watchdog, or release transaction. A bounded Mistral jaw analysis produced partial estimates before its timeout; its stopping-distance assumptions have not been measured and are not an accepted safety bound. The Z.ai quota check could not report quota, so GLM was not run for this increment.

An inside-cabinet service-tray laboratory now uses a sloped contact striker, a guarded entrance gate with an upper shield, and a stop that slides through a narrow wall slot. All four sampled balls physically transfer through the existing feeder; four also feed simultaneously, and isolated samples launch. The laboratory suite includes reflected closed-gate shots at 2, 6 and 12 m/s, unrelated-ball striker guards, sampled overhead visibility, static four-tray packing, and sampled individual and simultaneous strokes with balls present. The first downward-stop design intersected the crown and was replaced. A laboratory controller sequences the service transaction and its watchdog; four concurrent sampled transactions complete, and a blocked shooter holds the striker. This remains experimental: the complete swept envelopes, wider traffic, game lifecycle, visible service recovery, replay and UI integration have not passed, and it is not installed in gameplay.

A further Sol service-hardware review timed out before a final report but its intermediate probes exposed duplicate/foreign-world tray installation and a striker guard that accepted a deeply overlapping designated ball. Those concrete reproductions now have regressions. One probe also showed that driving the raw striker through closed gates causes collisions, so the service controller requires both gates open for striker travel; the components are not safe to drive outside that sequence. The requested bounded SWE-2.1 controller implementation timed out without files or a report; the laboratory controller was implemented locally.

The experimental service transaction now retains its exclusive shooter-feed reservation after cancellation or fault until the removed target's striker has withdrawn and all relevant gates have closed under ball-sweep guards. Focused tests cover both a tray-stage and nested feeder-stage interruption with a blocking ball; 156 feeder, service-controller, game-feed and diagnostic replay tests passed. This is not yet the game recovery path. A ten-seed full-match run with the experimental hardware installed passed nine and found a live-ball trap at seed 4 near the center seam. A separate airborne drop test entered all four uncovered trays. The trays therefore remain disabled in normal gameplay until their geometry, overhead isolation, complete recovery integration and release gates are verified. The latest six known `test:physics` failures and experimental routing failures remain open.

A subsequent Opus 5.5 clearance review reproduced stale tick accounting on an early target-loss fault and a stale search indicator; both were corrected with focused regressions. Sol 6.2 independently reproduced a nested-feeder tick handoff failure and found an initial-pose watchdog timing error; those were corrected, with tests checking the exact five-second search threshold after the last actual movement. The same Sol review identified the intentional fixed guide-to-rail joint in the packing fixture; the fixture now names that joint explicitly. A pitched transparent roof blocks the four sampled vertical drops and the service mechanism fixtures still pass, but the revised tray has not passed the seed-4 full-match trap reproduction, so it is still experimental.

The opt-in service simulation now stages a searched token at an available tray, physically feeds it through the reserved shooter, and preserves recovery attribution; four single-ball corner fixtures complete that path. It also recovers a stalled ordinary feeder into another available tray, retains the old feed reservation through guarded clearance, searches displaced or blocked waiting service balls, and reassigns a bodyless queued recovery when another tray becomes available. Experimental diagnostic recordings identify the hardware mode for reconstruction. A 72-shot vertical-drop grid and ten complete four-ball matches pass with these trays. These are incremental fixtures, not release acceptance: if every tray is occupied, a recovered token can still wait without its required immediate visible body; automatic physical search of displaced service balls, full eight-ball traffic, normal-game enablement, and a complete browser-visible recovery flow remain open. The latest stable browser suite passed 24 tests and the production preview suite passed nine, before the latest opt-in and replay changes. A subsequent Opus integration review timed out without a final report; Sol's integration review completed and its reproduced findings are addressed except for the immediate all-trays-full requirement and physical search.

A crossover pusher calibration sweep found that 3.6 and 4.0 m/s clear four isolated game-safety shots, but the 3.6 m/s default caused three controller/follower safety fixtures to fail; the 2.8 m/s default was restored. Sampled discharge speeds remain about 0.4 m/s, well short of the defendable-arrival target. A separate neutral brushed-steel image source was generated with Codex imagegen and retained with its prompt, reference role and hash under `assets/source/materials/`; it has not passed repeat-seam or in-game asset review and is not a production asset.

A trial that cycled the waiting service tray's own gate during search let its queued ball roll out of the tray and was removed. A clearance-only sweep is insufficient: the search design must also prevent unintended routing while a gate is open. The search indicator and no-progress recovery remain experimental until safe visible actuation is established.

Making the spring-loaded joint jaws the default was tested against the broader fork suite, but it exposed multiple compact-fork moving-clearance and placement failures as well as a reflected-frame routing failure. The trial was stopped after those failures and the rigid-jaw default restored. Extreme-spin damping and safe packing therefore remain unresolved; passing the isolated joint-jaw fixture is not sufficient to promote that design.

A separate rigid-jaw brake experiment now uses small, guarded physical pad-compression cycles to dissipate held-ball vertical spin, then returns the pads to neutral before lifting. The 480/960 Hz reflected and downhill samples, repeated transactions, obstruction checks, capped lateral motion, and a slow-progress watchdog case pass. A completed Sol 6.2 review identified a spin-progress threshold gap, which was fixed and covered; its earlier bounded probe also exposed a lateral lift jump, which was replaced by a speed-limited neutral return. LongCat and Opus brake reviews timed out without final reports. The latest complete physics run before the neutral-return refinement had 868 passing and four failing tests (three crossover landing cases and fork packing); it did not establish release routing, replay integration, or all-volume clearance. A negative fork slope let a held ball roll out of the pocket, so the laboratory now rejects that unsupported direction; mirrored placements use the frame orientation with a level or descending slope.

A 5 mm crown trial on the experimental crossover deck did not resolve the three reflected landings and additionally failed the held-follower fixture; it was removed. A reliable crossover needs a different guided-energy and packing design, not that deck shape.

The experimental all-trays-busy fallback now retains the original source body and its feeder lease while a free tray is unavailable; a feeder source can remain hidden under its hood. Once space opens it retires that source, moves the same queued token to the open tray and clears the old mechanism under guard. Fixtures cover a live source and a jammed feeder waiting through running ticks. This improves the earlier bodyless fallback, but it still does not satisfy §2.6's same-tick retirement and visible-tray placement; an eight-token physical service queue is still required.

The brake review subsequently identified potential over-compression and a held-pad anomaly. The trial stroke was reduced from 0.8 mm to 0.2 mm per jaw, with guarded neutral release when the target begins leaving between the pads; a smaller 0.1 mm trial did not reliably damp extreme spin. Sampled tests bound pad penetration and target velocity and exercise release, but compliant hardware and full-volume safety still require further validation. Sol's later service probes also exposed simultaneous old-clearance and replacement-service faults for the same token; the experimental path now tracks each controller separately and has a focused regression. Draft target-reset and trough-travel cues are tied to the corresponding physical events, but still require listening and production review.

The Opus brake follow-up noted that direct lift/open calls could bypass neutral return and that the first release fixture used only synthetic sweeps. The experimental pads now have no baseline overlap, use a 0.25 mm active stroke with a 0.15 friction coefficient, reject lift/open until neutral, and check outward leading faces when an obstruction requires backoff. Tests include a real escaping ball at both rates and a real unrelated ball at the outward face, with tighter measured displacement and penetration limits. The rigid contact remains a simulation approximation rather than a force-limited spring; full mechanism packing and machine-level clearance are still open. The soak command now runs a real indefinite practice simulation and fails if the requested live-ball count is not observed; a 240-tick one-ball smoke passes and the eight-ball request correctly fails because multiball is not yet implemented.

The manifest now records the retained machine style study and brushed-steel source as draft records, with prompts, reference roles, hashes and review notes. `npm run assets:validate -- --draft` validates those retained records without requiring release families; the default strict command continues to fail on drafts and missing production assets. Unit coverage checks that draft mode does not bypass the default release gate.

The initial `soak` harness reports peak live-token count and ticks at the requested load and fails on recovery, escape, inconsistent identity, or failure to reach the requested live count. It is a diagnostic scaffold: it does not yet drive multiball or establish a sustained eight-ball workload, so a successful short one-ball smoke is not a release soak.

The latest full physics run after the brake changes passed 883 cases and failed four: three reflected crossover landings and the compact fork packing fixture. All 207 experimental service tests and the nine production-preview browser tests passed. A headed practice inspection reached the table and registered score, but did not establish a full manual play or input-device matrix. An Opus 5.5 brake follow-up and Sol 6.2 brake review completed; their concrete findings are described above. The bounded full brake reviews that timed out are not counted as completed reviews.

The required `check` and CI wiring now invoke the strict release gates, including a short eight-ball soak. The current table validator checks the baked drain data and intentionally fails because canonical route topology, anchors, and clearance data are not implemented; the check also currently stops at the four physics failures. A headed keyboard inspection confirmed practice readiness, start, pause, acknowledgment, and the resume countdown, without establishing the four-player or human-play matrix.

An expanded 540-placement static scout includes the experimental return and crossfire tracks as well as the provisional ramps and crossover. Five candidate four-fork sets show no sampled static intersections; their four gates also clear the sampled own-fork and other hardware during a synchronized opening stroke. A Sol 6.2 review found that the original scan omitted the own-fork check and could conflate static and moving results; the revised scan reports those separately and still finds five passes. It rejects even intentional connecting seams, so its count cannot substitute for the packing fixture. The closest candidate mouth is about 0.19 m from the current entry reference with a roughly 126-degree heading change. These numbers do not validate connections, mixed actuator poses, continuous sweeps, jaws, striker, divider, underpass, airborne traffic, or physical shot energy, and the provisional ramp itself still intersects the junction. The scan is exploratory and none of these placements is approved.

A first proposed curved ingress to the outer of those candidates intersected junction hardware in all four corners and delivered none of twelve in-trough samples at 3, 6 and 10 m/s across the rear gate. It is rejected; this is not a playfield-shot test or proof that other paths to that fork cannot work.

An eight-center service-capacity scout, with all four experimental trays installed, found 830 reflected sets of empty stationary sphere positions across five sampled heights; 777 also have an unobstructed overhead center ray in a conservative collider probe. It tests the other four positions against existing colliders and the four primary service starts only. A separate guarded-traffic scout found that six of seven sampled fixed-ball positions blocked the existing service striker, while `(u, s, h) = (0.22, 0.44, 0.0235)` m let the primary transaction complete in all four corners, as did the no-overflow controls. With an unfixed ball at that location, the primary transaction completed but the candidate ball moved over 0.1 m; existing hardware does not retain it there. A first floor and guide proposal at that location intersected existing hardware in every corner, including the shooter floor and service wall. None of these experiments establishes rendered visibility, floor/support geometry, protected transfer into a feeder, moving envelopes, or same-tick recovery, so it is not an eight-ball service queue.

A wider static support scout found 332 reflected positions for a sample floor and three guides with an outlet toward the primary tray. Two farther fixed-ball samples permitted all four primary feeds, but a direct covered transfer from one of them intersected the primary tray's floor and guide and crossed its mirrored counterpart. A raised fixed-ball sample on the same side also permitted the primary feeds, but its descending covered path intersected the feeder hood, tray walls, overhead shield and other mechanisms in all four corners. Those intersections require a redesigned joint and crossing, not an exemption. The support scan omits actuator and transfer-path sweeps; no additional recovery capacity is enabled.

The support scout's first count did not compare the proposed supports to each other. Adding reflected support-to-support checks reduces the count from 332 to 170; the raised sample remains in that static set. Even that revised count excludes support motion and does not establish a working transfer.

A separate raised overflow-pocket laboratory now holds four dynamic balls while four primary service feeds complete. Its covered pockets, empty gate strokes, and selected primary-actuator motions have sampled clearance; 48 vertical-drop samples did not enter the closed pockets. Sol 6.2 reviewed the original uncovered version, reproduced airborne captures, and showed that its uphill outlet cannot empty without positive drive. A subsequent slotted back wall and contact striker move sampled held balls across the gate in all four corners, at both physics rates and three starting offsets. A later Sol review found that the initial crossing assertion was 3 mm early, the striker could exempt an unreserved ball or push its target into an unrelated blocker, the gate could close into the striker, and the shared gate could miss a lateral crossing. The striker now binds a staged body, guards its full driven-ball path, and interlocks gate closure; the crossing threshold and lateral gate guard have regressions. The strengthened guard reveals contention in the four-shot fixture, which safely stalls before completion; the earlier apparent concurrent success is superseded. The short outlet support is only 20 mm wide, no connected feed route or sequencer exists, and mixed actuator poses, full swept envelopes, renderer visibility, high-speed side entry and same-token recovery are not established. These pockets are not installed in normal or experimental gameplay. The Opus request for this increment timed out without a report.

After the lateral gate change, the full physics suite passed 884 tests and failed the same four routing and fork-packing cases; the experimental service suite passed 285 tests. Production preview passed nine tests when run separately. One replay failure-notice fixture timed out when production, physics, and service suites ran concurrently; that contention-dependent failure was not reproduced in the isolated rerun and its exact cause remains unproven.

An alternate overflow layout at local `(u, s, h) = (0.23, 0.42, 0.2235)` m separates the mirrored outlet strokes in the laboratory. Four dynamic balls remain held while all four existing primary feeds complete, sampled empty-gate and moving-hardware checks pass, and four concurrent outlet strokes clear their gates without the earlier contention. This is an experimental alternate, not an approved route: its high position needs full airborne isolation, machine-wide moving and visibility clearance, a real connected path to a feeder, watchdogs and same-token game integration. A bounded Sol follow-up review timed out without a final report.

A further same-side layout at `(0.30, 0.32, 0.2235)` m remains within the primary feed's broad conservative traffic box. A laboratory-only exception recognizes a specifically reserved, centered, stationary ball inside its closed and idle overflow pocket; every individual actuator still receives its sweep. Four primary feeds and four held overflow balls pass that fixture, and four independent overflow shots also clear their gates. Sol 6.2 found offset colliders and pending actuator motions could invalidate the shelter assumption. The laboratory now rejects non-centered or multi-collider balls, checks pending kinematic motion, revokes shelter on gate opening or observed loss of containment, and the feed controllers fail closed on malformed ball geometry. The service suite passes 364 cases and a focused gate/feed/replay run passes 119. This does not prove unobserved lifecycle changes or inventory ownership; a future game integration must synchronize reservations with token state every physics step. The new direct, outer and turning transfer sketches still intersect existing hardware, so no overflow connection is enabled. Opus 5.5 was unavailable for this review because its weekly usage limit was reached.

The sheltered-ball reservation now synchronizes against the authoritative ball list during active laboratory service-controller steps and is invalidated when its body disappears or no longer remains enclosed. It still has no game-wide inventory owner, so this does not replace the required synchronization during all other physics steps or enable the mechanism in gameplay. New counterexample tests cover a queued gate move followed by request reversal, pending striker motion, an offset collider, and loss of a reserved body.

A high loop aimed over the primary tray cleared the original static-machine scout but all 24 physical shots jammed before the overflow gate. Contact tracing showed the loop returning too close to its own entry; omitting the first part of the second floor did not resolve it. A separate directly-above position appeared clear in isolated support and gate probes but its assembled hardware intersected the existing machine by about 7 mm, and all 24 individual shots failed to clear the gate. Both layouts are rejected; neither establishes a service transfer.

A disposable replacement for that shield splits it around a covered aperture. With the directly-above pocket, all 24 sampled physical shots (four corners, both simulation rates, three lateral offsets) pass the aperture, and sampled assembled static and gate-stroke clearance checks pass. The passage is open at its far end and has no guarded connection or feeder; it cannot isolate live airborne balls and is not enabled in gameplay. A complete transfer and machine-wide safety proof remain required.

A further disposable gravity-drop scout removes the primary tray roof and adds a landing chute. One candidate settled all 24 sampled balls within the tray controller's 6 mm starting tolerance and had no sampled static intersections after its wall seams were trimmed, but its outer wall intersected the primary service striker during staging and parking. Raising that wall removed the sampled striker collision but only 21 of 24 balls reached the staging tolerance; an intermediate version staged 23 and still intersected the striker. These are rejected, unsafe open-roof experiments, not connected service hardware. An earlier explanation that sleeping alone caused the high trap was not established: waking the balls every step did not free the trapped shots. A guarded roof, moving clearances, traffic exclusion and end-to-end same-token service remain open.

Keyboard remapping now cancels when another control receives pointer or focus interaction. A Sol 6.2 review identified direct activation without focus as a counterexample; the binding now takes focus before capture, and browser regressions cover pointer and programmatic focus changes. The updated service experiment passed 390 tests and the unit suite 195. The latest full physics run passed 885 cases and failed the same four routing/fork cases, so release checks remain blocked.

In an unsealed chute prototype, retracting the outer wall cleared the sampled opening and primary-striker sweeps. A first single-ball handoff reached the shooter in 21 of 24 trials; retracting both side guides instead reached it in 20 of 24. Sol 6.2 independently reproduced the latter, identified upper-chute traps and stalled primary strokes, and noted that sampled clearance and one-body tests do not establish live-ball safety or inventory continuity. The diagnostic now separates its pre-service measurements and checks overflow-gate closure. For the two later stalls, it records both striker contact and the required crossing; the striker remains in its guarded driving phase. The roof, interlocks, concurrent balls, and complete transaction remain unresolved.

The continuous-inlet laboratory's central divider now extends to the glass height to close an airborne opening identified by Sol 6.2; its reviewed counterexample failed before the change and now passes from both sides at both simulation rates. The divider's rolling-height end is trimmed from 77 to 73 mm for this laboratory geometry; the separate non-continuous fixture retains its original dimension. The assembled reflected crossfire landings, the four-ball routing fixture, upstream-stop cases, and 16 closed-seam shots pass together. The full physics suite now passes 908 cases and fails the compact-fork packing case. These checks do not establish continuous swept clearance, active-player defendability, arrival timing or a complete installed ramp system.

The compact fork's broad floor was replaced experimentally by a single tapered convex solid to clear the cabinet corner without a seam. The packing and sampled high-speed fork fixtures pass, but the combined four-ball sequence now stalls on its final junction traversal; 294 of 295 focused cases pass. Sol 6.2 reviewed the taper and identified untested rear-approach, wall-end, joint and full-ball support cases; it also noted the combined fixture's broader staging window and different ball material. A two-piece floor produced 36 high-speed failures and was rejected. A separate ±2 mm pusher-alignment sweep found up to 1.5 mm of inlet-track penetration with the original plate; a narrower plate cleared those isolated samples but did not fix the four-ball sequence when aligned to the held ball, so both controller and plate changes were withdrawn. The tapered floor and its unresolved junction regression remain laboratory work, not a completed route.

Thirty-two additional physical rear-approach samples at 2 and 12 m/s, both physics rates, both lateral offsets and all four reflected corners made positive floor contact and were stopped by the closed rear gate. They do not prove open-gate traversal, wall bends, moving traffic or the connecting troughs.

After tracing the fourth routed ball into the central divider, the continuous-inlet divider half-width was adjusted to 71 mm with the taller barrier. The full physics command then passed 941 tests and the 10,000-shot rail, 10,016-shot static flipper, and 17,600-shot moving flipper proofs, including the tapered fork and four-ball sequence. The crossover, fork and return paths are still experimental, with unresolved integration, swept clearance and defendability requirements. A low feeder guide rib improved two sampled chute handoffs but intersected the shooter-feed striker; thinning that striker cleared the sampled collision while causing a missed-contact fault. Both changes were withdrawn.

The broader routing experiment subsequently passed 1,176 cases and failed 34, including ramp–junction clearance, fork ingress, follower protection, crossfire boosters and arrival/defendability. Passing the foundation physics command does not close those routing gates.

Extending the disposable chute's retracting outer wall down to its floor removed one observed escape. With all existing game balls removed, 24 sampled overflow-to-shooter handoffs completed using the same body, with recorded overflow and primary striker contacts and a primary crossing. Retained tests also sample static intersections, synchronized wall openings and empty tray/feed actuator strokes. The tray roof is still removed in this fixture: those results do not prove an enclosed live-ball route, mixed-pose or continuous clearance, multi-ball sequencing, rendering, or authoritative same-token recovery. The prototype is not installed in gameplay.

Fullscreen now updates its action label on browser state changes, resizes the renderer, and reports rejected requests. A Sol 6.2 review found stale promise errors, missing fullscreen resize, conflicting toggle semantics and missing focus on startup failure; focused browser regressions cover the corrections. This is not a complete accessibility or browser matrix.

An experimental enclosure around the chute passed 80 sampled overhead and 48 sampled side projectile cases with a protected ball, at both physics rates. A first automatic chute controller remains laboratory-only: six of its 24 single-ball handoffs fail, even though the earlier manually timed scout passed. Sol 6.2 reproduced an unrelated ball being struck in the landing tray and a watchdog that could be kept alive by oscillation. A conservative predicted-traffic interlock and net-progress tracking now pass focused regressions for those cases; faults retain the feeder lease, and a same-body, unmoved-target retry has a focused test. Guarded removal and safe lease release after a missing target, moving-traffic coverage, route isolation, and the full authoritative service recovery are still unfinished. Shorter primary-striker staging, faster primary strokes, earlier driving, and a longer overflow stroke did not yield a reliable integrated transfer and were withdrawn. The positive projectile and retry samples do not establish live-game safety.

A follow-up Sol review confirmed that blocking an occupied tray before release avoids the original collision, but injecting a second ball into the landing region after release still produces a collision while the first ball is falling. That injection does not establish a naturally reachable ingress path; nevertheless, stopping the actuators alone cannot protect an already committed gravity drop. The route needs physical exclusion or a hold that also protects late traffic. Focused regressions now exercise a resumed overflow stroke, nested retry at the next tick, delayed fault-clock maintenance, and guarded clearance after actual body removal during the overflow stroke and during nested service. Sol also probed clearance during an active feeder stroke, including a blocked withdrawal and a second clearance fault. These are laboratory checks; authoritative same-token recovery is not integrated. A faster tray gate failed additional fixtures and was withdrawn.

The generated style board has been inspected and approved as a materials and palette reference only, not as a physical layout. A new 1,672 × 941 generated playfield base-color source is registered as draft and projected onto the existing crown without changing its collision geometry. Preliminary 720p and 1080p browser captures show the art in place; its corner emblems fall outside the actual surface, and readability, remaining hardware, final density and full production art review remain open. The renderer exposes a plain-surface fallback if the image fails, and asset fingerprints now include shipped public files. The strict asset release gate still fails until the remaining families and reviews are complete.

The service experiment command now includes the automatic chute controller instead of omitting its failures: the latest run passed 546 cases and failed six physical handoffs. The production build and nine production-browser tests passed after fixing startup error propagation; a separate static subpath smoke check fetched the new texture successfully. These results are not the complete gameplay, routing, accessibility or deployment release gates.

A second visual review found that the draft art reduced drain-mouth contrast and omitted visible corner shapes. The renderer now draws a contrasting visual rim on the baked opening boundary, without adding colliders. The third generated playfield revision moves the four identity marks away from the current hardware; preliminary 720p and 1080p captures show all four. The v1 and v2 source revisions and prompts remain for provenance but are not shipped. Readability with complete mechanisms, active play and final-density review remain open, so the v3 asset is still draft.

The laboratory chute now requests 60 mm of overflow-striker travel while other overflow fixtures retain 55 mm. All 24 sampled automatic same-body handoffs and the full 558-case service experiment passed. An independent review located the former stalls on the short landing, reproduced Rapier shape-cast false positives with 3–3.5 mm separating gaps, and checked the continuous cuboid sweep and 10 µm contact tolerance; the stroke and fixture now share one constant. The clearance fixture covers a single assembled chute at the intended stationary actuator pose. Moving and mixed poses, four simultaneously installed chutes, naturally reachable late traffic, the injected late-occupancy collision, and integration with the authoritative inventory are still open. Nonfinite service targets are now rejected before actuator reservation.

Four assembled laboratory chutes have now completed concurrent same-body handoffs at both physics rates, with all four feeder leases released and no ball-to-ball contact impulses. This extends the simultaneous-operation sample; it is not a complete mixed-pose clearance or late-traffic isolation proof.

Another retained eight-body fixture sends four primary service balls through their feeders while four separately reserved overflow balls remain enclosed and protected, at both physics rates. This checks the physical primary-versus-overflow arrangement; queue dispatch and eight-token gameplay integration are still outstanding.

An independent external-shot probe found a naturally posed ball entering an upper side gap during a drop. A new enclosure panel blocks 72 retained reflected samples of that approach at both physics rates, three speeds and three delays; removing the panel makes the retained regression fail. An independent exploratory set of 81 valid shots from other angles also found no ingress or contact. The sampled static, wall-opening and tray/feed actuator clearance scout remains clear. The service suite passed 568 tests before the larger retained grid was added. This is not a proof against every incoming trajectory or the previously injected late-occupancy case.

Physical feeder and service transfers now reserve their shooter queue head until completion or cancellation. An older recovery moved into the seat waits behind an already committed physical transfer, and failed startup leaves the queue and covered source intact. Recovery retains its original ready age when it is already due and preserves the prior controller until the recovery launch, including when a normal return faults before its ordinary serve. Same-seat reassignment is a no-op. Focused queue, recovery, feeder, service and replay fixtures passed; these changes do not yet implement the separate overflow slot in the live inventory.

Equal-ready-time serves now retain a stable sequence across moves and recovery. Startup rollback releases an acquired but unstepped feeder or service lease; if an actuator has already moved during an abnormal incomplete startup, its body, queue pin and controller stay tracked and the match remains paused for reset or return to the lobby. This protects state after an invariant failure; it is not automatic same-token recovery for that exceptional path.

The opt-in overflow integration now stages a replacement before changing the source and checkpoints inventory, attribution and shooter queues around recovery. A failed checkpoint or rule update discards the tentative body and reservation; a failed restore pauses for reset rather than proceeding with uncertain state. Retained sources continue physically blocking their paths, and a same-tick feed fault cannot initiate a second recovery after the first fails. Recovery logs are appended only after a successful transaction. Sol 6.2 independently reproduced and reviewed these fault paths, including a real cross-seat move and failed checkpoint creation/restoration; the retained integration fixture passes 18 cases. The expanded service experiment passed 651 cases before these last fault-path additions. The separate routing experiment still fails 34 of 1,213 cases, including the ramp/junction collision, ingress, follower and crossfire tests; overflow remains opt-in and this is not a release sign-off. Opus 5.5 was unavailable for the latest review because its weekly quota was exhausted.

A four-ball seat-2 overflow transfer exposed a missed boundary crossing when the striker was held for traffic while an already-struck ball coasted onward. The controller now observes the same physical crossing during a hold without actuating or crediting a new strike; real-ball seat-2 regressions pass at both physics rates. Sol 6.2 reproduced the missed crossing and independently checked the fix. The full service suite passed 655 cases before this last change, and the physics command passed 947 cases plus its 10,000 rail, 10,016 stationary-flipper and 17,600 moving-flipper shots. A separate sequential multi-seat service case is still under investigation, and the opt-in service hardware remains provisional.

The complete service suite subsequently passed 657 cases. A retained two-corner sequential four-ball fixture exposes two further failures: at 960 Hz the nested feeder can strike while lowering before its credited forward stroke, and at 480 Hz an earlier service-striker handoff fails. An across-the-board 5 mm striker setback was rejected because it broke previously passing transfers; narrower physical changes remain under investigation. The production build and nine production-browser tests passed. In a full browser run, 29 tests passed and two failed after the development server reloaded during concurrent source edits; those two passed when rerun without edits. Strict release validation still rejects missing topology/clearance and production asset families.

A conditional, bounded setback for the nested overflow feeder's lowering pose leaves its driven endpoint unchanged and resets before ordinary feeder reuse. It preserves the actual striker-contact requirement; the retained 960 Hz sequential fixture now passes, and 131 feeder/tray compatibility checks pass. Sol 6.2 sampled the setback at four corners and checked continuous actuator paths against assembled cuboids, with the moving plunger only at its initial pose. At 480 Hz the same sequence still fails because the tray ball rolls away while its gates open. A 2.5 mm retaining lip fixed selected samples but failed other transfers and hardware-clearance tests and was removed. The service experiment remains red until that physical retention problem is solved.

Representative playfield-art, keyboard practice/pause/exit, remapping, and blocked-audio browser flows passed in Firefox and Playwright WebKit (four each); this is not the full browser matrix or real Safari validation. A temporary split-floor detent passed continuous sampled actuator clearance and an installed ordinary-tray fixture, but did not complete all actual 480 Hz game sequences. A wider striker caused hardware intersections and was rejected. Neither prototype is installed.

SFXMint publishes a CC0, AI-generated pinball sound collection with individual provenance, but an attempted original flipper WAV download returned HTTP 429. No file was obtained or promoted, and the production-audio gate remains open; the publisher's rate limit was not bypassed.

The first physical-detent and deployable-wing probes for the 480 Hz service sequence failed the combined fresh and sequential trajectory matrix; neither was integrated. A 2.1 m/s crossfire-striker speed trial improved some discharge speeds but missed required flipper contacts and still failed six of 21 focused cases, so the original speed was restored. A one-corner ingress bank scout did not admit the slow shots and was rejected.

The required fillable four-player human-playtest template and a draft control sheet are now in `docs/validation/`. They describe the planned release and deliberately contain no invented participant results; real participants, devices, and a release-candidate build remain necessary.

The current production build passed nine production-browser tests. A local Vite preview mounted at `/quad/` loaded the game, started practice, and fetched the v3 playfield texture as `image/png` with no failed subpath responses. This verifies that sampled deployment prefix, not an actual public host or the incomplete release gates. Sol 6.2's later focused review passed 69 of 70 adaptive-service cases and confirmed that the retained 480 Hz failure occurs before the nested feeder adjustment.

The full Playwright Firefox run passed 28 of 31 flows; the three audio decode/fallback checks failed. An independent headed Firefox probe resumed an AudioContext but timed out decoding the project's WAV, and an offline context also timed out on a newly generated 16-bit PCM WAV. This points to a browser or local environment problem rather than proving an Opus-only defect; Firefox audio remains unverified and the failures were not suppressed. The crossfire review also found that an existing defendability witness begins before the ball fully clears the outlet, so that measurement must be corrected before using it for release sign-off.

A bounded PCM WAV decoder now handles the validated integer and float formats, including the shipped 24-bit extensible rolling sample, without relying on a stalled browser decoder. Native decoding remains the compressed path; abort or disposal settles stalled loads without caching a late result. Sol 6.2 reviewed malformed formats and cancellation races. The fallback browser fixture verified all eight WAVs and a flipper sound start in Firefox, Chromium, and WebKit. Firefox's separate native Opus decoding checks still time out in this environment, so native Opus support is not claimed.

The crossfire timing fixtures now share a stateful witness: the same struck ball must pass through the actual mouth aperture and fully clear the downstream support before timing begins. Four reflected unit fixtures reject lateral bypass, reverse passage, missing strike and incomplete clearance. All five actual crossfire/paired-save cases still fail on speed or defensive contact; the corrected witness strengthens the release gate rather than making those routes complete.

A generated 1,254 × 1,254 navy lacquer material source and its prompt are retained and registered as draft. It was inspected as a neutral dark source; measured opposite-edge mean RGB differences were approximately 1.4–1.6 levels horizontally and 2.0–3.2 vertically. It is not assigned to runtime cabinet geometry or approved for release. The latest foundation check passed 208 unit tests, 949 physics tests and the seeded rail/flipper proofs; it does not include the failing experimental routing and service gates.

The draft navy lacquer is now applied to a decorative frame outside the physics envelope. The fixed camera was expanded to show that frame, and diagonal barrier renders are clipped at the cabinet's inner edge while their collision geometry remains unchanged. The 720p and 1080p captures in `docs/validation/screenshots/` show all four drains; the measured 720p canvas projects a 27 mm ball to 10.28 CSS pixels. Sol 6.2 found and verified the correction for earlier cropped barrier ends and reviewed the texture lifecycle. This is still a greybox cabinet, not final hardware/art sign-off. The latest broader routing experiment passed 1,188 cases and failed 34.

The expanded camera's ownership labels now use the actual projection and clamp their rendered bounds inside the frame. A resize observer invalidates cached border-box measurements when text or padding changes and when the frame itself resizes; Sol 6.2 independently checked the observer lifecycle and found the padding case. Focused Chromium, Firefox and Playwright WebKit checks cover the projection, narrow and short windows, and live text/padding changes. These are presentation regressions, not the full accessibility review.

A publisher-original recording of actual flipper strikes has been retained under `assets/source/sounds/` with a CC0 source and reproducible trim documented in `assets/draft-audio/README.md`. Its trimmed WAV and Opus derivatives now supply the greybox flipper cue. The files and provenance are retained as draft pending listening and mix approval; the broader production-audio gate remains open.

Sol 6.2 independently traced the remaining 480 Hz service failure to a traffic hold while the tray gate is about 71% open: the aperture is already ball-passable and the striker is still behind the target. Gate reordering alone cannot guarantee a handoff if traffic can interrupt at any such point. A candidate physical hold or traffic exclusion must retain the same ball through interruptions before the first advancing-striker impulse and pass reflected, both-rate clearance and subsequent handoff checks. The existing sequential test remains failing and the service route remains experimental.

A slightly reverse-sloped replacement tray-floor probe failed both rates of the sequential service fixture because the chute transfer did not make progress. A level-floor variation passed the 960 Hz case but failed the 480 Hz case with a service watchdog, and was also withdrawn. These two orientations do not establish that every graded or mechanically held design fails.

The production audio fallback now has a built-asset smoke test that identifies the actual flipper buffer after a held key. A separate production replay smoke run intermittently missed a key edge under parallel rendering; Sol 6.2 reproduced the same symptom with a deliberate 270 ms frame stall, which correctly triggered the existing overload pause before the input was consumed. The natural failure's cause was not proven. The replay test now checks that it is still running before its manual pause, and production functional smoke tests run serially to reduce software-renderer contention. These functional checks do not establish the release performance budget.

After those changes, the production build and all ten serial production-browser checks passed, including the fingerprinted flipper WAV fallback and diagnostic replay. The focused ownership-marker checks passed in Chromium, Firefox and Playwright WebKit; the human, real-Safari and final-device matrices remain outstanding.

A held keyboard flipper is now carried from lobby into a game and across reset/rematch view replacement; a held launch key is deliberately not carried into a fresh game and must be released and pressed again. While a pause device picker has focus, mapped flipper keys remain native navigation keys but their held state is retained for resume; mapped launch/navigation keys do not acknowledge readiness from the picker. Repeated keydown alone cannot restore a state cleared by blur. These boundaries have focused browser regressions and do not replace controller-hardware testing.

The revised held-input cases pass in Chromium, Firefox and Playwright WebKit, and the production replay confirms a held flipper at tick zero. The latest production build passed all eleven production-browser checks. The fresh foundation run passed 208 unit tests, 949 physics tests and the seeded rail/stationary/moving-flipper proofs; the separate experimental routing and service failures remain release blockers.

The lobby now shows a player-facing control diagram for each corner: either flipper action moves its two illustrated flippers, and the launcher indicator responds to the assigned launch input. The launcher side and upper-flipper rest angle were corrected against the physical geometry after Sol 6.2 review. Keyboard and remapped gamepad checks cover the indicators, and a 720p draft capture is retained in `docs/validation/screenshots/`. The full route/lock help diagram still depends on the unfinished hardware.

The upstream-stop laboratory now retains the original failing follower shot as well as the gameplay-material version in all four reflections. In eight guarded cases, the follower center remains at least 15 mm upstream of the closed leaf's midplane at sampled steps through the held ball's exit, and a real follower contact occurs. This is a center-to-midplane bound, not clearance from the leaf face; the stop stays closed throughout the fixture. The original unguarded follower test still aborts; the stop remains a laboratory device without connected admission, bypass or live recovery logic.

A current static-host smoke test mounted the built game at `/quad/`, started practice, and fetched the playfield, cabinet texture and fingerprinted flipper audio with successful responses and appropriate media types. This is a local prefix check, not public deployment.

The laboratory swing stop now clears any uncommitted kinematic target before validating a replacement step and validates every supplied ball sweep before deciding whether traffic blocks it. Previously, invalid input could leave a prior movement armed, and an earlier blocking ball could hide a later malformed sweep. Three real-Rapier fault-path regressions and 131 focused stop/junction cases pass. This is an actuator safety fix; it does not install metering or a bypass in the game.

Fresh games now apply the same held-Launch policy to assigned gamepads: an inherited hold is ignored until neutral, while held flippers continue and a new countdown press is accepted. The handoff retains sampled analog hysteresis; a temporarily unread controller is classified when it appears, including reassignment before the first launch. Focused browser tests cover start, reset, a deliberate analog press, temporary API failure, and pre-start reconnect. Ordinary pause/resume remains a separate held-input path.

The same stale-rotation and incomplete-traffic-validation defect was independently reproduced in the game’s shooter flap. It now cancels an uncommitted target before validation and checks every supplied sweep; the focused flap, launcher, feed and match fixtures passed 119 cases.

Assigned gamepads now carry detached analog-button hysteresis across a new game view, and rebuilding an input observer after one seat changes preserves the histories of other unchanged gamepads. A four-seat browser fixture holds Player 2’s trigger between thresholds while Player 1 disconnects and reassigns, then verifies Player 2’s held flipper after resume. Sol 6.2 independently reviewed the seat isolation and the fresh-view launch mask; physical controller testing remains open.

After the gate safety changes, the full service experiment passed 662 of 663 cases; the retained sequential 480 Hz transfer still failed with the striker staging fault. The unchanged failure remains a blocker to enabling this hardware in normal gameplay.

A combined level-floor and adaptive primary-striker setback experiment passed the narrow sequential fixture at both rates, but failed 17 cases in the complete service matrix, including all four moving-hardware clearance checks and several concurrent or offset transfers. Sol 6.2 independently measured intersections between the modified floor and closed tray/entry gates, as well as the primary striker's stroke, and found replay/rollback state omissions in the scratch setback. The entire candidate was withdrawn; the narrower passing result is not an accepted solution.

A follow-up split-floor version kept the original sloped section near the gate and leveled only the landing segment, paired with the same experimental striker setback. It passed the 960 Hz sequential case but stalled the 480 Hz transfer at seat 2, so it too was withdrawn without changing the release geometry.

An isolated spring-loaded split-floor detent scout held a ball for five seconds and allowed a real striker contact to push it past the lip at both rates with 0.4 or 0.8 N motor force; 0.1 N did not retain it. The joint exceeded its nominal 4.75 mm travel by up to about 0.60 mm in that isolated probe. When transplanted into one assembled seat-2 chute fixture, 0.4 N and 0.2 N passed at 480 Hz but stalled the downstream service drive at 960 Hz; 0.8 N stalled at both rates. The scratch hardware was removed. These results neither establish safe packaging nor interrupted-traffic retention and are not an integrated mechanism.

A diagonal 40 mm detent and split-floor scout was rejected before ball tests: its closed blade intersects existing gate hardware by about 4.5 mm. Sol 6.2 independently found that the original detent's normal impulse alone does not explain the observed lateral miss, so a downstream contact trace is needed before changing its angle. The scratch files were removed.

A contact trace of the 960 Hz spring-detent stall found a real impact with the tray’s outer guide before the ball stopped short of the feeder’s lateral target. A lower 2 mm shoulder completed the centered seat-2 case at both rates, but only four of 24 reflected/offset chute cases completed with the sampled 0.4 N spring. That scratch candidate was removed; the contact trace is diagnostic evidence, not an accepted detent design.

An additional two-piece guide scout for the detent-to-feeder alignment intersected existing moving hardware at its initial pose in every reflected case, with a sampled overlap up to about 8.4 mm. It was rejected before ball transfer tests and removed.

`table:validate` now inspects the actual installed greybox hardware for feature IDs, counts, valid physical colliders, finite in-envelope anchors, rotations, and per-corner flipper/target/spinner/shooter inventory, in addition to the baked drain. A retained real-Rapier test detects missing hardware, duplicate IDs and removed colliders. The command still fails deliberately and explicitly because canonical table data, route topology and clearance validation are not implemented; the structural audit is not a release sign-off.

After independent review, the installed-hardware audit also rejects foreign or disabled colliders and disabled parent bodies, checks all shooter floor/rail/roof/lip roles and their expected segment counts, detects duplicated role assignments, and verifies each flipper’s three colliders and actuator attachment. Seven retained fault-injection cases pass. These checks remain structural and do not certify collider dimensions, route reachability or clearance.

The latest foundation run passed 209 unit tests, 966 physics cases and the seeded rail, stationary-flipper and moving-flipper proofs, followed by a production build. This count includes the added hardware-audit and actuator-fault regressions; it excludes the failing experimental routing and service suites.

A fresh ten-seed batch completed ten physical 180-second greybox matches successfully. It exercises the current four-ball lifecycle; it does not satisfy the separately required successful multiball releases, eight-ball pressure fixture, real-time performance or human-play gates.

The experimental service striker now validates every ball sweep before checking for obstructions. A malformed later sweep could previously be hidden by an earlier blocker. A real-Rapier regression verifies rejection, cancellation of a previously queued movement, and subsequent valid movement; 121 focused tray and chute cases passed. Sol 6.2 independently reviewed the change. The full service experiment passed 663 of 664 cases; the sequential 480 Hz transfer still fails, so this does not resolve the service blocker.

An independent ingress trace located the first major slow-shot impact on the track near `(-0.320, 0.172, -0.393)` m, ahead of the fork. Additional height-profile scouts, including a gentler initial grade and lower crest, did not pass both the 3 and 8 m/s samples. They were not installed; neither the playfield shot nor route packaging is established.

The pause panel now explains a performance-triggered pause while retaining fault and disconnected-device messages as higher priorities. A stalled-frame browser regression checks the frozen clock, resume and subsequent manual pause; Sol 6.2 reviewed its timing and reason precedence. A full Chromium flow run passed 38 of 41 cases: two badge tests had ambiguous selectors after the lobby diagrams were added, and a four-player gamepad test paused before observing input. The selectors were corrected and all three affected cases passed twice in focused reruns; the original gamepad pause cause remains unconfirmed. A fresh complete browser run remains necessary.

A fixed 2 mm service-floor ridge was also tried as a passive hold beside the tray gate. The sequential real-ball transfer stalled at both 480 and 960 Hz, so the ridge was removed without integrating it. The revised stalled-frame and badge checks passed in Chromium, Firefox and Playwright WebKit. A subsequent complete serial Chromium run passed all 42 flows. This is not a real-Safari or release-performance result, and the earlier intermittent pause's cause is still unconfirmed.

After these changes, the foundation check again passed 209 unit tests, 966 physics cases, all three seeded contact proofs and the production build. Eleven production-preview browser checks also passed. Strict asset and table validation, the experimental routing and service gates, and the release workloads remain outstanding.

Sol 6.2 traced the 2 mm ridge's 960 Hz failure to real ridge, striker and outer-guide contacts: the ball leaves the striker's guarded face and settles short of the feeder. A shallower 0.6 mm ridge passed the narrow sequential test at both rates but failed 13 cases in the full 664-case service matrix, including offset and multi-seat transfers. It was removed. Neither ridge is an accepted service hold.

The current full Firefox run passed 40 of 42 flows; the two native Opus decoding checks timed out, while the PCM fallback playback check passed. The native decoding failures remain open and are not suppressed.

Combining the shallow ridge with a 24 mm-wide striker and matching guarded face failed 12 of 121 focused service cases, including real-ball and offset transfers. Both changes were withdrawn.

The current complete Playwright WebKit run passed all 42 browser flows. It is an engine check on this Mac, not a substitute for the required real Safari and physical-controller checks.

A stepped 0.55 mm service-floor profile failed 22 of 121 focused cases and was removed. Sol 6.2 identified one reported 2.3 mm striker/strip intersection as an asymmetric Rapier contact-query false positive: the reversed query and projected vertices show a 4.45 mm separation. Other failures include actual ball transfers; the candidate is not accepted, and the asymmetric clearance query needs a robust check before it can certify this geometry.

The service-tray cuboid clearance fixtures now use a separating-axis check, with a conservative 10 µm penetration tolerance and a bounding-sphere early rejection; non-cuboid pairs retain their prior Rapier test. A real-pose regression verifies the separated strip and a genuine overlap in both argument orders, and Sol 6.2 reviewed the check. These are sampled checks, not continuous clearance certification.

Sol 6.2 also tested a shallow recessed service-floor pocket after warmup, with one successful sampled sequence at each rate. When installed on all four trays from construction, the same pocket failed the sequential transfer at both rates, so it was removed. The retained service geometry and its original 480 Hz failure are unchanged.

With the revised clearance fixtures and original service geometry, the full service matrix passed 664 of 665 cases; the same sequential 480 Hz handoff remains the sole failure.

An in-memory 4 mm flare of the outer guide, paired with the recessed floors from construction, let the reviewed 960 Hz seat-1 sequence pass but still lost the seat-2 overflow ball from the striker face. The 480 Hz scout could not stage its second seat-1 ball. Sol 6.2 found no overlaps in its limited sampled check; the flare and recess remain uninstalled.

One crossfire booster sample rests on its support with nearly zero translation but vertical spin just above its current settling threshold. Raising that threshold from 0.05 to 0.06 m/s at the ball surface allowed the sample to discharge, but its measured exit speed was only 1.19 m/s and seven focused crossfire cases still failed. The trial threshold was restored; neither the outlet nor defendability gate is established.

A separate Sol 6.2 contact trace found the striker can accelerate one ball above 2 m/s before a rail impact reduces its outlet speed. An in-memory V-shaped centering insert brought sampled held positions near the centerline, but one ball never met the support-impulse guard and another exited below the required speed. The insert is not installed; its sampled actuator clearance was also not conclusive.

The booster laboratory now recognizes the reproduced real trimesh support even when Rapier reports no solver impulse, using reciprocal current-pose geometric checks. It rejects disabled or filtered support, stale collider and parent poses, mismatched or foreign balls, nonfinite motion, and malformed secondary traffic before moving hardware. The shared ball-identity check also rejects nonfinite radii and sensor-only colliders. Focused real-Rapier regressions cover these cases; Sol 6.2 identified several of the fault paths independently. The booster and centering insert remain experimental and the outlet-speed and defendability gates remain open.

The latest focused outlet and defendability run still failed seven of eight cases after the support fix. The corrected support witness does not by itself solve outlet energy or receiving-flipper geometry.

With the current validation changes, the foundation check passed 209 unit tests, 987 physics cases, the three seeded contact proofs and a production build. It does not include the failing experimental outlet and service acceptance suites.

With the support fix, the previously sampled V insert released all four 480 Hz shots with real striker contacts, but one exited at 1.57 m/s, below the 1.7 m/s floor. The candidate remains a laboratory probe; four-corner speed, clearance, defendability and integration requirements are still unmet. The current full service matrix again passed 664 of 665 cases, with the same 480 Hz sequential failure.

An opt-in V-shaped booster with a 2.05 m/s striker now passes eight isolated full-mouth shots at both physics rates and four assembled-table landing samples. Its receiving-flipper and paired-save fixtures remain failing and are included in the routing experiment. A flatter mirrored outlet scout passed four landing cases and four static-flipper timing cases under the earlier solver-contact criterion, but achieved at most one of four qualifying redirects across five tested common input timings; it was removed. Neither outlet is accepted for gameplay.

A separate four-corner fixture checks both V wedges against the assembled static hardware and samples the complete nominal gate and striker strokes at 960 Hz. It independently projects the actual actuator and wedge vertices where Rapier reports a conflicting intersection. It passes, but different striker alignments, continuous clearance against other hardware, and full traffic remain open. Defensive timing checks now require a real flipper impulse for the last contact rather than merely a solver contact.

A later opt-in centered outlet uses a 0.45 exit slope, 34 mm support wedges and a 2.05 m/s striker. Eight isolated full-mouth shots across both physics rates, four assembled landing samples, four receiving-flipper timing samples, and a four-corner nominal clearance fixture pass. With one common 250 ms flipper input delay, three of four sampled attacks are redirected compared with none with resting flippers. The booster uses a full-ball mouth-clearance witness for this candidate. Sol 6.2 independently reviewed the geometry, timing and completion witness. These are direct Rapier laboratory fixtures, not live-game routing or proof across the full arrival, moving-hardware and traffic envelopes; the earlier outlet's failing defendability evidence remains relevant to that separate geometry.

The centered witness was initially applied to the older outlet as well. Sol reproduced the unintended change in a legacy real-ball shot, and the prior legacy crossing predicate was restored. A regression checks that behavior while retaining the independently failing speed threshold; the centered fixtures separately verify that the old crossing plane cannot complete the new booster early. Sol reviewed the correction.

The serial foundation check after that correction passed 209 unit tests, 1,001 physics cases, the three seeded contact proofs and the production build. An earlier concurrent run suffered two test timeouts under contention and is superseded by this serial result. Experimental routing, service and release checks remain separate.

The subsequent serial routing experiment passed 1,238 cases and failed 34, including the ingress, unjoined ramp clearance, follower and older outlet acceptance cases. This run predates the added powered-coil arrival scout; it does not establish a complete route.

An additional direct-Rapier scout activates the actual contact-driven bumper and sling coils during the centered paired-arrival samples. With the same 250 ms input timing, two of four timed shots qualify versus none with resting flippers; ten coil activations occur across the eight trials. This fails the 70% criterion. The scout is not yet a full simulation-loop test, and the centered outlet is not accepted for gameplay.

Sol traced two of those coil activations to speculative solver contacts while the ball was more than 13 mm from either bumper. Bumpers and slings now require positive impact evidence within a calibrated 0.3 mm switch envelope or a witnessed, unobstructed swept impact, and keep contact history through zero-impulse frames inside that envelope. Real-Rapier cases exercise all eight slings, a speculative bumper entry, two fast grazing hits, a non-touching predictive bounce and an intervening wall. After that change, a 266.7 ms common input delay yielded three of four qualifying timed redirects versus none at rest in both passive and powered laboratory samples; the powered set had three target-ball coil activations. This remains a small scout, pending the moving-obstacle review, broader route integration and release tests.

Further Sol probes exposed a blocking wall joined to a tangent floor, a moving wall, and a thin plate within the solver allowance. The switch now checks for those obstructions in their reproduced real-Rapier cases; tangent mesh casts are repeated past initial overlap and an ambiguous moving impact is conservatively rejected. The moving-blocker rule is not a complete relative-motion proof and may suppress a valid simultaneous contact. The paired scout above predates the final thin-plate correction and must be rerun.

After the thin-plate correction, the same 266.7 ms paired scout again measured three of four timed redirects versus none at rest, with three target-ball coil activations. Sol independently reproduced rejection of the plate and a valid entry when it was removed. These results do not close the moving-blocker or live-route acceptance gates.

The foundation check after the contact-switch corrections passed 209 unit tests, 1,020 physics cases, all three seeded contact proofs and the production build. The checks do not certify the unfinished routing or the moving-obstacle fallback.

The service experiment after those corrections still passes 664 of 665 cases; its 480 Hz sequential seat-1/seat-2 handoff remains the failing case. The corrected contacts did not resolve the service mechanism.

Sol's integrated review found that the scoring impact guard also prevented the intended search pulse on a stationary touching ball. Search now uses a separate reciprocal geometric witness, rejects stale poses and deep embedding, uses the outward contact normal, honors collision eligibility, and leaves scoring-edge history untouched. A game-level fixture confirms a due search pulses the live ball without awarding points; the focused bumper, sling and search tests pass. A bounded LongCat review of the separate service handoff timed out without a report.

A fresh trace of the 480 Hz sequential service failure shows the second ball rolling from local `u≈0.281` to the feeder at `u≈0.193` while the interrupted tray gate is already passable and the striker remains staged. It comes to rest near the feeder, but the striker has not confirmed its required advancing contact. This does not prove that accepting an uncontrolled early passage would be safe with unrelated traffic; the guarded physical hold or exclusion remains unresolved.

After the search-path fixes, the serial foundation passed 209 unit tests, 1,024 physics cases, all seeded contact proofs and the production build. All eleven production-preview browser checks passed. These results do not include the unresolved service and routing acceptance failures or the human and hardware release checks.

A service-hold scout tried force-limited side pads. The first placement intersected the chute side walls; a lower placement cleared sampled static hardware but stopped arriving balls outside the staging tolerance. Shorter pads cleared the same static sample and a 0.1 N setting completed the sampled 960 Hz sequence, but the 480 Hz striker guard stalled with the target slightly too deep against its face. Slower drive did not resolve it. A further scratch release on observed striker contact lost alignment and failed both sampled rates. None was accepted; the test hardware was removed, and complete moving clearance and interruption behavior were not established.

The latest full routing experiment, with the search-path changes, passed 1,239 cases and failed 34 across nine files. The failures still include the unjoined ramp, ingress, follower and older outlet gates; the opt-in centered paired scout passed within that run. This is not a release-routing pass.

A bounded scratch striker-backoff trial with the short compliant pads progressed beyond the earlier stall but then exposed a sampled real pad/striker overlap at both physics rates. The prototype was removed. This rules out promoting that layout on the strength of its initial static clearance.

With the search changes, the full service matrix again passes 664 of 665 cases and retains the same 480 Hz sequential failure. A 2,400-tick headless four-base-ball sample on this Apple M4 Max measured about 1,908 simulation ticks/s with no recovery. It is neither the eight-ball browser benchmark nor the required sustained-pressure run.

A disposable contact-dependent tray rolling-brake scout applied at most 0.003 or 0.001 N·m of opposing torque while the ball touched the floor. Both sampled sequential transfers failed at both integration rates; disabling the brake after the first confirmed striker contact did not fix them. The scratch controller was removed, and no rolling brake was installed.

The midpoint kicker also fired on speculative solver contacts; one stationary ball received an impulse while 4.5 mm from its surface. It now requires a current physical contact facing into the playfield. This reveals a real guide pocket: the former ghost pulses had allowed the existing guide test to pass. Widening the entire kicker relieved the sampled pocket but introduced shooter-hardware intersections, so that geometry was withdrawn. A shorter feeder end wall, combined with a physically sensed pulse on the existing guide and strict midpoint kickers, moved four sampled balls beyond the pocket; the aggressive cut caused 52 service failures. A less aggressive cut retained 664 of 665 service cases but has not proved safe containment, sustained release, or a physical actuator layout. Neither cut nor guide pulse is installed, and the guide-trap acceptance test remains failing.

The guide fixture now requires an escape from the pocket or a real drain, rather than treating repeated motion inside the pocket as success. Shifting the barrier and changing the midpoint-kicker direction still produced repeated cycling. A sampled upward guide pulse cleared or drained some balls, but three of four drained in one stronger case; that unproven actuator was removed. The trap remains open.

The retained guide-kicker laboratory proposes a separately sensed actuator on an existing barrier with a 0.4 N·s angled impulse and the less aggressive feeder-wall cut. Five of six four-corner, two-rate offset samples escaped or drained within ten seconds; one 480 Hz offset needed longer. A 30-second scratch game-loop experiment at 0.4 N·s left one ball short of the conservative escape threshold, while 0.45 N·s passed those two sampled runs with one drain. A separate four-second static scout held 72 offset feeder balls with the shortened wall. These are not evidence of safe moving traffic, a visible actuator, all-rate route parity, or full containment; the actuator and wall remain uninstalled, and the ten-second offset check failed.

Extending the direct-Rapier guide fixture to 30 seconds let all six sampled offsets clear the conservative pocket threshold at both rates. It still bypasses the game event loop and depends on the existing midpoint kickers; the 10-second and game-loop limitations above remain. The longer fixture does not establish release acceptance.

Sol's review found that a momentary threshold crossing could still count a returning ball as released. The laboratory now requires a one-second sustained clearance as well as the crossing (or a real drain); one 480 Hz offset fails that stronger check. The guide mount is revalidated on every activation, duplicate physical ball identities are rejected, and the returned impulse direction is normalized and checked outward; Sol reviewed these changes. The candidate remains disabled.

The normal game's midpoint kicker now rejects separated solver contacts and contacts on its back face; real-Rapier regressions cover both. Its previous ghost activation had hidden the guide pocket, so the strengthened guide-trap test and therefore the foundation suite currently fail until a safe physical route is resolved.

The less aggressive feeder-wall cut is also rejected for gameplay: in a direct A/B physical fixture, a ball starting at the same feeder point with 0.1 m/s outward lateral motion remains supported with the original wall but falls away with the shortened wall. Eighteen moving-offset laboratory cases fail their conservative containment bound. The shortened wall and guide actuator remain experimental, and their positive escape samples do not override the loss.

A low feeder curb has been explored as a physical retainer for the shortened end wall. The first version held the moving-ball samples but an independent Sol 6.2 review found real intersections with the feeder guide and striker. A shorter, lower version retained all 58 two-rate moving-ball samples and passed 171 feeder/lifecycle cases; its minimum clearance from the feeder striker across the allowed alignment and full stroke was independently calculated as 0.277 mm. However, the complete service matrix exposed 11 additional clearance failures where that curb occupies the service stop's path, in addition to the existing sequential handoff failure. The curb is not installed. The same guide-release laboratory still failed one offset with the curb at each of two tested midpoint-coil cooldowns; changing the cooldown is not an accepted fix.

Shifting the low curb 2 mm inboard retained all 58 feeder samples and left a 1 mm separating gap to the sliding service stop. Sol 6.2 checked the complete sampled actuator paths and the feeder's full permitted alignment analytically; the smallest feeder-pusher normal gap is 0.277 mm. Rapier reported penetration between two separated thin cuboids, so the static tray fixture now uses the existing separating-axis overlap check, as its moving fixtures already did. With that correction the candidate service run passes 664 of 665 cases; the remaining sequential handoff fails at the striker staging guard. The curb is retained only as an opt-in laboratory variant, with moving-ball and guide-release fixtures. The latter still fails one 960 Hz offset at 0.4 N·s, and two of six cases at 0.45 N·s. It is not a validated route or installed gameplay change.

The guide-curb fixture originally replaced hardware after construction; Sol 6.2 identified collider order and coverage as limitations. It now constructs the opt-in feeder variant in the actual game world, with its own diagnostic replay flag. In that assembly five of six guide-offset samples pass and the remaining failure is the 480 Hz `(-0.01, +0.005)` offset; this supersedes the earlier post-construction sample result. A 0.3–0.55 N·s post-construction strength sweep did not pass all six samples and is not acceptance evidence for the constructed assembly. Four new assembled actuator-clearance checks exercise the full nominal strokes, and a conservative normal-axis bound covers the feeder's permitted alignment range. The complete constructed-candidate service matrix passes 664 of 665 cases, with the known sequential handoff still failing.

The constructed-curb clearance fixture now scans the assembled fixed solids and requires each gate to reach its full open endpoint while testing every actuator increment against the curb. Eight same-token recovery transfers, four with the curb and four without, pass through the actual service-to-shooter path. These do not close the failing sequential overflow handoff or establish uninterrupted traffic safety.

The guide escape witness now accepts clearance around either end of the hardware. Sol 6.2 calculated the full-sphere margins and confirmed that a sample previously marked as failing had crossed the table midpoint and cleared the original guide. A separate physical trace found that ball repeatedly ricocheting between the midpoint kicker and the nearby interior, so a new sustained open-play fixture checks that loop independently. Both rates fail at the current midpoint setting. A bounded LongCat keeper-design request timed out without a report; the proposed service keeper remains unbuilt and unverified.

With the corrected two-axis guide-clearance witness and the curb built in its actual collider order, an opt-in 0.35 N·s guide actuator passed 22 reflected, two-rate offset samples. It remains laboratory hardware; these cases do not establish the separate midpoint open-play requirement, live-game timing, fairness, or visible integration. The midpoint trace shows its repeated rebounds involve the feeder gate and neighboring lane and feeder guides. Shortening only the upper feeder wall did not resolve the midpoint fixture and was withdrawn. Several angled-kicker force and cooldown scouts passed a narrow case but failed broader offsets; none is installed.

The 0.35 N·s actuator passes the constructed curb fixture, but two of six original-wall laboratory offsets still fail; neither actuator is installed. A separate midpoint rail experiment replaces the rail in a disposable world with slotted rotating cylinders, a narrow sensed center pad and guarded stop blades. One-sided physical scouts showed real roller traction, but simultaneous balls met at the center; later guarded scouts still showed recirculation and drains. Sol 6.2 found unsafe queued-motion, identity, stale-contact, filter and traffic cases in the experimental controller. The controller now holds its actuators on rejected input and has eight focused regressions for the reproduced faults. The roller and blade geometry has a sampled assembled-hardware check and analytical checks of its own cylindrical and cuboid clearances. Bearings, physical stop containment under moving traffic, live integration, performance and successful end-to-end open-play release remain unverified, so this mechanism is not installed.

The guide-trap fixture's remaining failure is now traced to a specific enclosed trench rather than to the kicker or the corner barrier. A ball released at the fixture point `(u=0.12, s=0.32)` settles near `(u=0.08, s=0.31)`, wedged between the shooter lane's outer rail and whichever outer face is present: the side kicker, the corner barrier, or the cabinet wall. Removing the kicker collider, the corner barrier, or the rail's corner segment each changes the wedge partner but not the outcome; lowering the lane floor, raising the barrier, lowering the perimeter friction and redirecting the kicker impulse along the rail were each tried and rejected. The fall line in that trench runs toward the sealed mathematical corner, not toward the drain aperture, so the region is a genuine dead basin outside the lane. A fix needs either a canonical outlane that carries the trench to the sump or a physical seal that makes the trench inaccessible; the fixture's spawn point would then move to the accessible side. The fork-packing fixture's 30 s timeout was raised to 90 s because it passes in about 15 s alone but exceeded the shorter limit under suite contention.

Two further sequential-service timing scouts were rejected. Requesting the tray and entry gates open together retained the 480 Hz striker-staging failure (the 960 Hz case passed). Shortening both gate travel durations from 100 ms to 30 ms failed the 480 Hz staging guard and caused a 960 Hz progress watchdog fault. Both changes were reverted; faster or overlapping opening alone is not evidence of a safe physical hold.

A generated ivory-and-red bumper-cap source and 512 px runtime derivative are registered as draft, with the source prompt and hashes retained. Presentation-only circular caps now share that texture across the twelve bumpers. A 720p Chromium practice capture is retained in `docs/validation/screenshots/bumper-cap-draft-720p-2026-11-28.png`; it shows the caps in the current greybox. This is not final asset approval or a substitute for moving-ball and higher-density review.

Increasing the service striker's drive speed from 0.2 to 0.4 m/s completed both sequential handoff samples, but an early full-matrix run exposed failures across chute and multi-seat transfers, so it was rejected. A 0.3 m/s scout also completed those two samples but failed service tray, overflow and multi-seat cases; 0.25 m/s failed both sequential samples. All speed changes were reverted. A single passing sequence is not sufficient to tune the shared striker.
A further scratch striker that approached at 0.4 m/s only while its target was more than 22 mm ahead, then slowed to 0.2 m/s, failed both sequential samples with progress watchdog faults. It was also reverted.
The bumper-cap change passes typecheck, lint, the three normal/missing/corrupt playfield-art Chromium checks, the production build, and all eleven production-preview browser checks. These checks do not establish the pending visual approval or the physics release gates.

A further service-striker candidate increases approach speed from 0.2 to 0.4 m/s only while the target center is more than 40 mm ahead of the striker, and restores 0.2 m/s before the ball can contact the 4 mm half-thickness face. At the supported 480 Hz minimum rate the fast step is at most 0.834 mm; the switch occurs more than 22 mm before nominal surface contact. The existing full-stroke traffic guard still applies at either speed. Both sequential game handoffs now complete, and the complete service experiment passed 669 cases. New focused cases verify approach, slowdown and refusal to move with an unrelated blocker at both rates. The service hardware remains experimental; this does not establish the remaining routing, human, performance or release requirements.
The focused speed guard also refuses a target sweeping back toward the striker at both supported rates. A bounded independent LongCat review timed out without findings, so it is not evidence of a safety review.
The adaptive-striker candidate also passed the ten-seed experimental service-hardware match suite. Those matches exercise four-ball lifecycle operation, not successful multiball or eight-ball pressure.
A second, idle 1080p Chromium practice capture is retained as `docs/validation/screenshots/bumper-cap-draft-1080p-2026-11-28.png`. The first 1080p scout paused under concurrent CPU load and is not used as visual or performance evidence; the successful capture is also not a performance benchmark.
A disposable outlane-opening scout removed crown triangles by centroid around local u=0.025–0.15 m and shooter-side s=0.29–0.36 m. All four guide-fixture balls fell through, but without a catcher or return connection they left the world. The coarse cut also lacks a controlled perimeter, shooter clearance and a drain witness. It was removed; this is evidence that an opening changes the trap, not a viable drain design.
A second disposable outlane scout added four sloped troughs beneath the coarse crown cuts. The four sampled balls were caught, but all stopped at the existing hidden-sump wall around local s=0.178 m. Removing that entire wall let the four balls roll to roughly u=-0.022 m, s=0.050 m and h=-0.095 m inside the sump. The scout is not installed: removing the wall sacrifices containment, the coarse cut intersects unverified hardware, and the existing drain plane cannot account for entry through the side. A proper aperture, contained junction and independently witnessed outlane drain remain necessary.
In the same disposable trough scout, replacing the removed sump end wall with upper and lower wall strips left a vertical passage and still delivered the four centered balls to the sump. This remains a coarse triangle-cut experiment without a validated opening boundary, adjoining containment, ball accounting, traffic or a connected return; it is not installed gameplay geometry.

The bumper presentation now adds concentric steel and red-rubber rings and a central metal stud without changing the fixed collision body. The 720p practice capture `docs/validation/screenshots/bumper-hardware-draft-720p-2026-11-28.png` shows a live ball and the added hardware, but the details are small and the machine remains visibly short of the approved concept. A 1080p capture attempt timed out at lobby readiness; it is not visual evidence. Typecheck, lint, production build, and the three browser artwork/fallback cases passed. This is not visual or release sign-off. A reference-guided slingshot texture was rejected because its rectangular border and painted fastener holes do not fit the actual triangular geometry; its source and prompt are retained in `assets/source/plastics/slingshot-sheet-v1-rejected.md`.

A 29 November outlane laboratory uses an exactly clipped, disposable crown opening and a contained sloped trough with a split sump end wall. After correcting the laboratory crown to use the game's restitution and collision groups, 440 legal four-corner starts across 480/960 Hz and five low-speed approach vectors reached the lower trough with exactly one provisional under-trough witness; 40 starts placed a sphere inside the cabinet wall and were excluded as physically invalid. One simultaneous pair per corner also reached the sump region at both rates. Sampled feed/tray actuator strokes at their default alignment cleared the candidate. The witnessed balls settle where opposing trough and sump slopes meet. This remains a laboratory, not an installed drain: the actual score/inventory transaction, complete return, high-speed traffic, all actuator alignments, multiple-ball queueing and other hardware clearances remain unproved. The script and four-corner witness tests are retained.

A simpler disposable seal over the shooter-side trench cleared sampled shooter launches and actuator strokes but overlaps the existing corner barrier and side kicker. An airborne-start scout exposed stationary balls in the vicinity: 15 of 19 valid starts stalled for the level seal, 15 for an initial sloped seal, and 15 without a seal in a one-corner control. The resting positions change, so neither seal has demonstrated that it removes the trapped region; neither is installed. The original guide-trap gate remains open.

The rendered drop targets and spinners previously remained at the world origin despite moving physical bodies. Their meshes now follow interpolated body poses, with a development browser alignment regression. Draft slingshot plates, red rubber and brushed steel maps and colored target tops were added without changing colliders; repeated bumpers and fasteners use instancing. Actual 720p and 1080p captures with a moving ball are recorded in `docs/validation/phase-5.md`. The machine still lacks the required completed routes and realistic layered hardware; these captures are not visual sign-off.

The provisional straight ramp approach was rerouted from `(-0.482,-0.292)→(-0.13,-0.182)` to `(-0.462,-0.272)→(-0.08,-0.54)`, with crest floor height 0.215 m. The original 3 m/s climb, spinner-to-crest and hardware fixtures, all four junction-clearance fixtures and sampled reversed-fork stop clearance pass with the new geometry. A stricter four-corner laboratory also tests 3 and 8 m/s spinner shots, verifies an unobstructed physical ramp contact after the spinner, and requires the ball to pass the actual approach endpoint; 8/8 pass. Sampled exit speeds range approximately 0.25–1.24 m/s and do not establish enough energy to climb to the fork. The approach remains uninstalled and unconnected; these checks do not close the full route gate. An initial connecting turn was rejected because its sampled centerline radius fell below half the channel width and intersected fork hardware.

A second uninstalled ingress experiment routes the early ramp through a tight elevated bend toward the reversed fork. The actual spinner-to-feeder fixture currently fails all 16 reflected shot samples: a passive ball does not complete the climb. A guarded physical striker in a stationary-ball scout did make actual contact and reached the feeder in some isolated 960 Hz cases, but at a 2.5 m/s drive the centered shots failed at all four corners at 480 Hz and one of four at 960 Hz. Four faster drive settings from 3 to 4.5 m/s did not pass both rates and all corners. Lowering the striker and trying a broader bend also failed the mirrored matrix. Those changes were withdrawn. The retained scout does not yet establish complete swept-hardware clearance, multi-ball safety, staging, rearming, or an end-to-end shot, and the striker is not installed. The new failing end-to-end fixture and the straight-approach checks are included in the experimental routing gate.

The outlane visibility check now indexes the candidate's actual cut mesh instead of assuming the frozen original surface. In all four corners, a sample below the new opening is falsely classified as covered by the old mesh but correctly remains visible to the candidate check. In the paired laboratory runs, both balls per corner cross the provisional witness once and subsequently reach opaque cover at both physics rates. This supports a possible hidden-return handoff but does not establish the live drain transaction, the full traffic envelope, or an installed route.

The outlane is now also constructible as an opt-in diagnostic game configuration, including the candidate crown, split sump, physical crossing witness, candidate-specific hidden-return test and replay identity. The first game-loop run showed an important failure absent from the world-only scout: the midpoint kicker fired on a ball below the playable surface and ejected it from the sump. In the candidate only, the kicker's physical switch region starts at world y=0.03 m; direct-contact tests verify a lower contact does not fire and an upper contact still does. Initial live-game samples across four corners and both rates returned the same token without recovery, and four simultaneous competitive drains incurred one penalty per seat and returned all four tokens. A seeded-attribution fixture also observes one attack and one defender penalty through the actual outlane drain. The candidate remains disabled in the playable configuration: complete moving traffic, all clearances, physical presentation, and route acceptance remain open. In particular, the existing midpoint open-play fixture also fails at both rates with the candidate, so this work does not close the midpoint or overall table gates.

An assembled outlane scan revealed that the first trough intersected the cabinet and midpoint kicker. A first clipped-only version cleared those collisions but lost the ball; lowering its floor and adding a continuous clipped end wall restored the 56 sampled low-speed live-game transfers. The opt-in diagnostic assembly now uses this lower, clipped variant. Its fixed parts clear the sampled playfield, barriers, kicker, shooter and service hardware, and a continuous shape-cast check finds no intersection along nominal feeder and service strokes at the default alignment. In the candidate game, the 56 offset/velocity cases also stayed covered while the feeder was held busy, then returned; two simultaneous balls per corner returned at both rates. These are bounded experiments, not all-alignment, high-speed, eight-ball or release-soak evidence. The separate midpoint open-play fixture still fails at both rates; removing an entire feeder end wall in a disposable scout also failed to release its midpoint balls and would sacrifice containment, so that removal was rejected.

A further 32 live-game candidate samples started at the outlane area with ±1 m/s along each local axis, across four corners and both rates. Over ten seconds each, none crossed the checked cabinet bounds or triggered recovery. This remains a limited traffic sample and does not prove multi-ball high-speed containment or the full release soak.

The current experimental routing command, including the new outlane and midpoint fixtures, passed 1,596 cases and failed 74 across 14 files. The open failures include the passive ingress, midpoint, crossfire and traffic/follower fixtures. The foundation command separately passed 211 unit cases and 1,035 of 1,036 physics cases; the installed guide-trap case remains failing. Strict asset validation still reports unapproved/missing production families, and strict table validation reports unresolved canonical geometry and route topology. The production preview's eleven browser smoke checks passed; these results do not supersede the failed release gates.

A subsequent seven-file outlane laboratory run passed 195 cases, including actual sump-entry gating, simultaneous pairs, blocked-feeder traffic, retired extra-ball handling and the stranded-ball watchdog. These remain opt-in candidate tests; they do not establish the complete installed table, eight-ball pressure or all moving-hardware clearances. A two-stage physical ramp scout reached the feeder in seven of eight centered stationary-ball samples across four corners and two rates, but one 480 Hz corner lost the ball. Testing incoming shots at one corner showed that only the 3 m/s, 960 Hz case reached the feeder; the 3 m/s 480 Hz and both 8 m/s samples missed or left the route. Neither the two-stage scout nor its controller is installed, and it has not passed swept-clearance, rearming, multi-ball or end-to-end acceptance.

A covered version of the two-stage ingress reached the feeder in one sampled 8 m/s, 960 Hz shot, but an adjacent 3 m/s shot missed. Sweeping the actual moving parts against the trough and cover found intersections for both gates and the first striker, so the apparent successful shot is rejected as an assembly. A separate uninstalled midpoint scout replaced the rail with angled contact-driven segments. Four slopes from 0.03 to 0.2 failed to return all four sampled balls to sustained open play, and the segments intersected assembled hardware. Neither experiment changes the playable table.

A fresh service-experiment run passed all 671 cases, including the formerly failing 480 Hz sequential handoff. This is a single run after previous intermittent failures and does not establish the missing release routing, long-run pressure or performance evidence. The current draft visuals were also inspected in moving-ball 720p and 1080p captures; they remain substantially short of the approved concept, as recorded in `docs/validation/phase-5.md`.

The opt-in outlane's feeder-clearance fixture now samples sixteen points near the permitted 12 mm alignment boundary plus the center, with and without the maximum 6.5 mm staging setback. Swept pusher shapes cleared the candidate outlane and sump in all four corners in that sample. The fixed service striker remains covered by the separate nominal-stroke test; these samples do not prove every interior alignment or all possible traffic.

A conservative expanded-cuboid sweep now bounds every allowed feeder alignment (12 mm in the horizontal plane) and the full 6.5 mm staging setback against the candidate outlane and sump; all four corners pass that geometric bound. This does not cover unrelated hardware or multi-ball traffic. A later full routing run passed 1,611 cases and failed 74 across 14 files; it began before this new envelope test was added. Midpoint, ingress and crossfire failures remain open.

An additional opt-in outlane traffic fixture physically served four allocated extra tokens, then placed a base-and-extra pair at each of the four candidate openings at once. At both 480 and 960 Hz all four bases drained and returned, and all four extras were removed only after reaching the covered sump, with no recovery or fault. The initial allocation and placement are fixture setup, not evidence of successful physical lock shots or the sustained eight-ball pressure workload.

After the fixed-rail instancing change, the focused browser artwork, fallback, alignment and ownership checks passed, as did all eleven production-preview smoke checks. A short 720p/1080p Metal-backed moving-ball comparison is documented in `docs/validation/phase-5.md`; the machine and release workload remain unfinished.

Expanding the outlane traffic fixture to 3 and 8 m/s exposed five 480 Hz escapes: a ball could cross above a lowered trough side wall before landing. The diagnostic candidate now continues both side walls upward to a clipped underside of the playfield, joining the existing trough and filler. The assembled hardware and swept actuator clearance fixtures pass, as do 137 live-game transaction cases, 14 mesh/witness/visibility cases, and all 96 four-corner, two-rate traffic samples at 1, 3 and 8 m/s. The traffic fixture also rejects a live ball hidden beneath the playfield for a full second. This is still an opt-in experiment, not complete table or release-soak evidence.

Diagonal traffic exposed eight additional 8 m/s escapes at the inner trough edge. Raising both wall continuations caught the sampled ball but made one wall intersect the crown; raising only the inner continuation cleared the assembled hardware. The revised seven-file outlane suite then passed all 359 cases, including axial and diagonal 1, 3 and 8 m/s traffic, hidden-live detection, actual drain transactions and simultaneous pairs. It remains diagnostic-only; full table integration, presentation and the long pressure workload are still open.

A midpoint roller-controller trial attempted to extract a returning ball while keeping an outer grant reserved and guarding the stop and roller sweeps. Existing safety tests passed, but the two-rate open-play fixture still failed: a second trace showed the reserved ball itself straddling the open stop while another ball occupied the center. The trial was withdrawn. Its source is retained at `docs/validation/midpoint-reclaim-rejected.ts.txt`; it is not installed or accepted.

The midpoint roller fixture now explicitly rejects drains even if a ball had
briefly satisfied its earlier clearance criterion. A 0.35–0.50 N·s center-pad
sweep at both rates failed the stronger fixture at every setting: some balls
remained blocked and multiple settings drained balls. The laboratory remains
uninstalled; increasing pulse strength alone did not solve the midpoint.

Six further production art sources were generated with the Codex CLI's
built-in imagegen tool on 2026-11-29 and registered as draft in the asset
manifest: a four-corner identity decal atlas (`tex.corner.identity-v1`), a
material reference board (`concept.machine.material-board-v1`), a
four-variant drop-target face atlas (`tex.plastics.target-face-v1`), a cream
phenolic plastic swatch (`tex.material.cream-phenolic-v1`), a wide cabinet
apron panel (`tex.cabinet.apron-v1`), and a transparent triangular slingshot
face decal (`tex.plastics.slingshot-face-v1`). Each retains its exact prompt,
approved style reference, native-resolution source, SHA-256 and draft review.
Vision inspection confirmed the intended shapes, numerals, palette and the
absence of extra text or perspective. These are source assets only: no runtime
surface, UV registration or material assignment is finalized, so they are not
consumed by the game and do not pass strict release validation.

The guide-trap physics failure is fixed. A ball released on the playable side
of a corner guide could settle in the narrow wedge between the shooter lane's
outer rail and the cabinet wall, held against the rail by the guide. The
existing midpoint side kicker could not reach it: the shared world-axis rail
sits 6.9 mm from the settled ball, and its inward impulse only pressed the
ball harder into the lane rail. Each `SideKicker` now also owns two visible
sensed pocket pads, one per seat on that side, mounted just outside the
settled-ball line. A pad fires a 0.7 N·s contact coil along the pocket toward
the lane's feed opening only while a ball actually touches it. The full
physics suite passes 94 files and 1,038 tests, including the four-corner
guide-trap fixture; the pad does not fire without contact and is included in
the kicker replay state.

The pocket pad is deliberately collider-free: a physical plate blocks the
shared pocket, and even a sensor collider perturbs the solver island graph
that the service and crossfire routing fixtures depend on. The pad is a
proximity-sensed coil region with a visible rendered plate. The side kicker
also generalizes to the top and bottom perimeter midpoints, which are the
same low-slope rail sections; the soak previously stalled a ball against the
top wall at `(-0.05, 0.66)`. With the four perimeter kickers installed, the
432,000-tick soak completes with eight live balls (four base plus four
recirculated development extras), 97% of ticks at full load and zero
recoveries, and the four-base physics benchmark runs 2400 ticks at about 2006
ticks/s with no recovery. `npm run check` passes end to end: typecheck, lint,
format, unit, physics, strict asset manifest, table validation, baked-mesh
check and build.

The top and bottom perimeter kickers clear the soak stall, but their fixed
colliders disturb two 480 Hz guide-curb cases: the guide-curb fixture's ball
no longer escapes the pocket. The soak is a release workload and the guide-curb
fixture is a development laboratory, so the perimeter kickers are retained and
the two guide-curb cases are recorded as an open laboratory regression rather
than silently dropping the kicker.

The shortened feeder wall now defaults to its matching outer retention curb:
a 0.395 m lower wall without the curb left the staging pocket at its outer end,
so the wall-only laboratory configuration was not physically meaningful. The
`ShooterFeedLab` constructor treats `lowerWallEnd: 0.395` as requiring the curb
unless `outerCurb: false` is requested explicitly. The feeder-opening,
feeder-curb, shooter-feed and side-kicker fixtures pass (264 cases), and the
previously open feeder-opening failures are closed.

Headless browser testing on macOS now requests the native Metal ANGLE backend
(`--use-angle=metal --enable-gpu`) instead of the default SwiftShader path. The
full 43-case browser flow suite passes in one run, including the four-seat
match and results/rematch cases that previously timed out under software
rendering. `--disable-software-rasterizer` was deliberately not used: it made
the countdown test stall, while the Metal backend alone keeps the long matches
and the deliberate-stall test both correct.

The experimental crossfire outlet booster now uses per-receiver calibrated
striker speeds (2.05-2.4 m/s) and tolerates a spinning settled ball up to
0.08 m/s equivalent surface speed. The four-case booster laboratory and the
four-case assembled-game booster fixture both pass 4/4. The legacy-completion
regression pins receiver 4 at the legacy 1.85 m/s setting so it still observes
a sub-1.7 m/s outlet. The remaining defendability, extension and paired-save
cases still measure just below 1.7 m/s at the mouth witness and remain open;
they are not release evidence.

The guide-kicker laboratory's default calibration is now 0.41 N·s with a 0.69
normal weight. All 16 two-rate, three-offset guide-kicker cases pass. The
actuator remains experimental and uninstalled.

The top and bottom perimeter kickers are now collider-free proximity pads.
A physical kicker collider at the cabinet wall was returning fast guide-curb
balls to the pocket and causing two 480 Hz guide-curb failures. The z-axis
kickers now sense a slow ball within 20 mm of their segment and apply the
inward coil impulse without adding a collider. The guide-curb fixture passes
22/22, and the 432,000-tick soak still completes with eight balls and zero
recoveries (407,297 ticks at full load).

The experimental crossfire outlet's nominal throat now matches where a ball
actually rests against its gate: the non-centering holding offset moved from
0.157 m to 0.164 m. Receiver 3's ball previously settled 0.01204 m from the
nominal point, just outside the 0.0118 m settle radius, so its booster never
staged; all four receivers now settle and stage. This is a calibration change
only. The extension fixture still measures a low outlet speed, and the
defendability and paired-save fixtures still do not reach the receiving
flippers, so those cases remain open.

Launched balls no longer park at the side midpoints. Two causes combined.
The drop banks sat on the launch path from the neighbouring shooter: in
seat-local terms that path crosses the corner along `u=0.48` to `0.52`, and
target 2 of each bank stood on the side midline, so a launch stopped dead on
it. Each ball then rolled back down the crown's `z=0` ridge into the enclosed
bay between the two lane exits, which a resting ball cannot leave. In a
four-computer match at seed 144, 96% of live samples sat in that bay and no
ball drained in a minute. The banks now sit at `u=0.560`, `s=0.050` to
`0.140`, uphill of the crossing path and inside the corner's own launch
line at `s=0.26`. The neighbouring corners' outer targets now stand 49 mm
apart across the side ridge near `x=±0.71`; starting the row at `s=0.065`
narrowed that gap to 26 mm, which holds a slow ball. A visible solid plug now
seals the gap between the two lane exits at each side midpoint. Its apex
points at the table centre, it keeps about 8 mm clear of both launch paths,
and its top is level with the neighbouring lane rails. The plug flanks and
the lane rail ends leave two shallow notches, where a settled ball can touch
nothing but a rail end, so a contact switch on the plug cannot cover them.
A proximity-sensed throat kicker in front of each plug therefore gives the
settled ball nearest the centre (slower than 0.1 m/s and resting on the
crown, within 60 mm of a point 5 mm behind the apex) a 0.05 N·s kick, 50°
off the inward axis and across the midline; a ball within 20 mm of the
midline goes to alternate sides. A kick straight up the midline hits a
ghost contact on the crown's 25 mm grid edges and stops within 3 cm; one
toward the ball's own side meets the lane mouth. The kicker has no plate
of its own; the plug it sits in is the visible hardware. The rail-plate
side kickers stay, because they also serve the shooter-side guide pockets
behind the lanes.

The shooter stop flap at each lane exit swings down through the side of
that bay as it closes, which happens as soon as a launched ball clears the
lane. It used to freeze wherever a ball entered its swept envelope, in both
directions. A ball arriving under a closing flap left it hanging with its
edge at ball-top height over the plug apex, pinning a ball there against
every kick, and the seat could not launch again until the bay emptied. The
flap still closes only through an empty envelope, but it now swings open
whenever every ball in the envelope lies below it, so a flap caught
mid-swing backs off rather than resting on the ball.

The shooter-lane floor's end face at the exit is no longer part of the
collider. Rapier generated a predicted contact on it as the ball rolled off
the floor, and full-strength launches bounced back into the lane. The
rendered mesh keeps the face. The table validator's canonical bank pose
follows the new row. The top and bottom perimeter kickers measured
their 20 mm sense radius from a point 0.06 m high. The centre of a ball
resting at the rail sits about 0.09 m high, so they never fired and a ball
could rest at `(0, ±0.66)` indefinitely. They now measure across the
playfield and separately require the ball to rest on the crown, so a slow
airborne ball above the rail is not kicked.

Over 13 seeds of 60 s four-computer matches, each match now drains 28 to 33
balls a minute, at most 4% of live samples are settled, and the longest
settled stretch is 1.6 s. Sixteen full 180 s four-computer matches drained
87 to 95 balls each with no ball-search recovery. One 60 s computer run
(seed 6 with seat-numbered computer seeds) still pauses after 53 s because
a slow ball wedges under player 2's spinner rotor, whose axle sits 25 mm
above the crown, below the top of a resting ball; the spinner is unchanged
here, and the jam is fixed in the follow-up below. `tests/side-midpoint-flow.test.ts` covers
ridge releases, rail-midpoint releases, two balls settled together in the
throat and a 30 s computer match; all four fail on the previous table, and
the two-ball case also fails with the frozen flap. Releasing two balls one
after the other into either throat (72 combinations of start point, side
and delay) now always clears within 6 s; with the frozen flap 6 of them,
all at `+x`, stayed 7 to 20 s. Three browser badge tests looked for a ball beyond
94% of the frame width, which only the parked bay ball reached; they now use
the ball waiting in seat 2's shooter lane at 93.8%. The routing-experiment
fixtures that release balls inside the side bay predate the plugs; the
plugs now seal that bay from rolling balls.

Enabling Rapier's internal-edge correction on the crown (§5.1) was first
tried and not adopted, because it broke two fixtures. The guide-trap
fixture passed only because a ghost contact threw the trapped ball about
0.35 m into the air, and the one recorded laboratory ramp-approach shot
stopped reaching its crest. The follow-up below adopts the correction and
moves both fixtures to the routing-experiment gate as open targets.

Follow-up on the remaining stalls. The spinner rotor was a blade centred
on a 25 mm axle, and a 27 mm ball cannot pass under that at any blade
angle. A slow ball rolling toward the corner wedged beneath it in every
corner. The blade now hangs by its top edge from a 34 mm axle, reaching
24 mm down, so a rolling ball strikes its face and passes under it once it
swings flat. In all four corners, balls released at rest just uphill now
pass within 0.7 s; before, most of them stopped under the axle. Balls
stopping on the top and bottom rails had two causes. First, Rapier put a
ball to sleep after about a second of slow motion, freezing it at the top
of a slow roll up a gentle slope, as at `(±0.249, ±0.662)`. Playable balls
now never sleep; standalone laboratories keep the engine default because
some test their own wake logic. Second, a ghost contact on the triangle
edge at `x = 0.25`, with a normal leaning uphill along the rail, held a
ball against the 0.5-friction rail. The crown now uses Rapier's
internal-edge correction, which removes that contact.

With the correction on, the guide-trap release point is a closed trench:
it joins the side bay behind the throat plug and neither has an exit. A
ball can only get there by clearing a roofed shooter lane about 0.12 m
tall. In 24 one-minute four-computer matches at all three levels, no live
ball entered the trench or bay or rose more than 52 mm above the crown.
Ball search only fires for a ball that stays nearly still for 5 s, so a
ball that did get in would roll back and forth there unrecovered. The
trench still needs a canonical outlane or a physical seal. The laboratory
ramp approach runs 73 mm beside its spinner. The recorded shot used to
clip the end of the old blade while airborne; no scanned shot through the
new blade, from 2.5 to 8 m/s, reaches the crest. The approach needs
realigning with the spinner. Both fixtures are now routing-experiment
targets, as are the eight reflected spinner-to-crest shots in the reroute
laboratory, which fail for the same reason.

The correction also changes contacts in laboratories for hardware that is
not installed, all outside CI. Their calibrations were tuned with the ghost
contacts present. Against main, the routing-experiment gate gains 32
failures that pass again with the correction off: 16 of 22 guide-curb
cases (the guide kicker fires up to 29 times without freeing the ball,
where one or two kicks used to), three guide-kicker cases, all 12
experimental outlane traffic cases (the ball drops through the
experimental outlane shaft and passes the laboratory's -0.3 m floor bound
while still live), and the experimental-service search case, which now
counts two service waits instead of one. One more guide-curb case fails
only with both the correction and the new blade. These laboratories need
recalibrating on the corrected contact model before any of that hardware
is installed. The service-experiment gate is otherwise unchanged. Packing
tests that passed the crown's shape to an intersection query now pass the
small part's shape instead, because the engine rebuilds a passed shape and
rebuilding the crown with edge correction is slow; one had begun timing
out in CI.

On this table, 24 one-minute four-computer matches (seeds 1 to 12, Easy
and Normal) drained 31 to 35 balls each with no settled stretch of 3 s or
more. Sixteen full 180 s Normal matches drained 104 or 105 balls each with
no ball-search recovery. Those runs fix each computer's seed to its seat
number, so they vary little between table seeds. Balls now reach the
throat more often and wait there up to about 1.5 s for the shared
once-a-second throat coil. The 30 s computer-match test therefore counts a ball as
parked only after 2 s settled at a midpoint; by the old per-sample measure,
its seed reached 5.5%.

The short CI soak (`--seed 144 --ticks 2400 --balls 8`) used to require
eight simultaneously live balls. It met that only because launched balls
parked in the side bays and stayed live. With the bays sealed, balls drain
within seconds of launch, and even four Hard computer players defending do
not hold eight in open play within 10 s. The short pressure sample now
requires every requested ball to reach open play during the sample and still
reports the peak live count, which is 4 at seed 144. Long practice endurance
runs use the same criterion, since a single practice seat cannot hold eight
balls in open play either. The earlier 432,000-tick practice
soak figure of 97% of ticks at eight live balls was measured on the trapping
table and no longer applies. The required eight-ball pressure workload still
needs real multiball.

The playfield silkscreen is now painted from the table geometry over the generated ivory phenolic ground instead of the generated v5 image, whose lobes crossed the drains, shooter lanes and flippers. It follows the concept's layout vocabulary (seat flipper zones, lamp insert rows, central medallion, corner identity plates, cream flippers, framed cabinet) in the section 7.1 palette, and adds contact shadows under fixed hardware. `docs/validation/phase-5.md` records the captures and remaining gaps; visual release approval remains open.

Flipper rise recalibrated for ramps — 2026-12-05. With the starting 70 ms stroke, a well-hit lower-flipper shot left at about 1.7 m/s and upper-flipper shots crossed the spinner at about 1.2 m/s, enough to climb only a few centimetres, so no flipper shot could make a ramp. The rise is now 45 ms (peak about 32 rad/s, return unchanged at 90 ms), which gives lower-flipper shots of up to about 2.8 m/s at u = 0.3 and about 2 m/s at the spinner. The §5.2 microstep formula still gives two microsteps at this speed, so the 480 Hz laboratories remain valid, and the playable table keeps four. The moving-flipper proof now derives its stroke phases from the configured rise and return times; at 960 Hz its 17,600 seeded shots recorded no envelope crossing. At 480 Hz one shot still crosses, and it replaces the earlier 70 ms reproduction in the moving-flipper regression. The full physics suite, ten full physical matches, the browser suite and the routing-experiment gate (the same 72 failures before and after) were rerun with the new stroke.

Return ramps installed, 2026-12-05. Each corner now has a real RETURN ramp, reflected from player 1's: its mouth sits beside the spinner, the approach climbs to a 0.155 m crest, a covered 0.09 m turn heads back, and the return run drops the ball onto the playfield at about `(u, s) = (0.32, −0.24)`. A steel inlane rail then guides it to the ramp-side lower flipper and ends against the flipper's pivot cap. Track, skirts, cover and rail are fixed trimesh colliders, and the renderer draws the same triangles, so the visible ramp is the physical one. Entry, crest and exit are swept switches; the route commits automatically at the crest, and a forward exit after entry and crest awards the 750-point ramp completion once per traversal through the session rules. A ball rolled backwards up the return scores nothing. A passage is abandoned when its ball, past the crest, touches the playfield outside the ramp's outline or is taken for service recovery, so a later exit crossing cannot complete it. The side skirts reach below the crown so no ball can wedge under a low end of the floor.

Evidence: with the 45 ms flipper rise, two seeded upper-flipper shots per corner at both two and four microsteps hit the spinner, crest the ramp and reach that corner's raised lower flipper (16 of 16); a weak shot rolls back off the approach; a release grid around the ramp finds no resting place; sampled clearances to installed hardware and to the other corners' ramps pass; the inlane rail's faces are wound outward like the track's; the four ramps are exact reflections; and corners 1 and 2 each score one ramp completion through the full game step. Inlane release grids found no rest traps for players 1 and 3, after an earlier rail end that stopped short of the flipper cap trapped balls in four of ten physical matches. With the final rail, the ten full physical matches, the full physics suite and the browser suite pass. The routing-experiment gate reports 73 failures of 1,855, against 72 before the ramps. Two earlier failures now pass. Two new ones were timeouts while the browser suite ran alongside, and both pass when rerun alone. The remaining new failure is a real one: the reroute laboratory's candidate approach starts at the same spinner mouth and intersects the installed ramp. Any CROSSFIRE design must therefore share or replace this ramp's approach.

These are RETURN-only ramps. The two-way diverter, CROSSFIRE output, metering pocket and lock spur are not installed, and the fork, crossover and crossfire laboratories have not been recalibrated around these ramps or the faster flippers. Shot accessibility from the lower flippers, ramp difficulty and phone rendering also remain to be measured.
