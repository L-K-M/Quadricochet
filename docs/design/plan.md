# The plan: making Quadricochet fun

12 December 2026. Built on [research.md](research.md) and
[review.md](review.md). Numbers here are starting values, to be tuned with
the telemetry harness and with people.

## The game we are making

**Four corners. One machine. Everything you build, someone else can take.**

Each player has a complete, lively pinball game in their corner: a skill
shot after a drain, shots that light up and pay more, combos, a bonus that
grows with every good shot, multiball that actually happens and pays
jackpots. Everything a player builds is at stake: drain, and the player who
sent the ball takes your bonus. In the middle of the table a shared pot
grows with every point anyone scores, and the next player to finish their
adventure claims it, so all four race and all four watch each other. The
match has a shape: a calm start, a rising middle, a loud final thirty seconds
at double scoring, and an electromechanical bonus count at the end that can
still change the winner. The machine rings a chime for every score, knocks
for the big moments and lights up in the colour of whoever did it. No player
ever waits more than a few seconds for a ball, and the computer players play
the game the same way.

All of it stays inside PLAN.md's physical contract: real balls, real
contacts, visible mechanisms, no magic, no invisible forces, no disabling an
opponent's flippers. New rules act on real switch events; new balls come up
real shooter lanes.

## Design pillars

1. **Every corner is a complete game.** A player alone in a corner has a
   goal every few seconds.
2. **Nobody waits.** Every seat has a ball within a few seconds.
3. **What you build is at stake.** Your bonus grows with good play; a drain
   loses it, and an attacker takes it.
4. **The centre belongs to everyone.** A shared, visible prize that everyone
   races for.
5. **Attacks are real balls.** The way to hurt another player is to beat
   them with a ball; the way to answer is to save it, and take it.
6. **The match has three acts and a finale.**
7. **The machine speaks.** One lamp language, chimes by magnitude, a knocker
   for the moments everyone should notice, events in the scorer's colour.
8. **Scores only go up.** Drains cost what you were building, never points
   you already have.
9. **Computer opponents play to win.** They aim at lit shots, race for the
   pot and attack.
10. **Measure everything.** Every change is checked against telemetry targets
    before and after.

## Part 1: nobody waits

### 1.1 Remove the centre-line trap

The paired shooter lanes meet on the table's mirror line, and their exit
arcs curve apart uphill of it, leaving a V that opens toward the centre. Any
ball rolling down within about 10 cm of the centre line slides along the
backs of the arcs into the V and wedges there (review finding 2). Fill the V
with a lane guide: a rubber-faced wedge whose faces meet the arcs just past
their noses, so no pocket is left, and whose point sits a few millimetres off
the mirror line (toward the upper row at the left end and the lower row at
the right, so neither row is favoured) so a ball rolling straight down the
line cannot balance on it. Regression test: balls released at rest on and
beside the centre line above each pair of lanes must all leave within
4.5 seconds, on every table.

### 1.2 Ball service for an empty corner

A seat whose corner and shooter lane have had no ball for **4 seconds**, and
that has no ball returning to it, is served a ball up its own shooter by the
ball feeder under the apron (an extra token, as multiball balls are). Extras
retire when they drain; base balls behave as now. The eight-ball cap holds.
Service is announced at the shooter ("New ball") so it never looks like a
ball appearing from nowhere. It is a fifth serve reason in PLAN.md 2.6's
terms: the ball belongs to the served seat (its controller from the start,
so it scores) and is not attack-eligible until a flipper strikes it.

**Target** (the telemetry run of three matches per table): median
empty-corner share under 10%, no corner empty over half a match, and zero
recoveries.

## Part 2: the corner game

Each table already names its features. `TableRules` gains a short list of
each table's **major shots** (for example on Midnight Salvage: spinner turn,
drop target, bank, ramp, saucer), its **super shot** and its **skill shots**.

### 2.1 Lamp language

Every major shot gets an insert per seat, lit in that seat's colour. One
meaning everywhere, documented on the apron card:

| State | Meaning |
| --- | --- |
| Off | Normal value |
| Solid | Lit: worth more now (super shot, collect) |
| Slow blink, 1.5 Hz | Your next adventure step |
| Fast blink, 3 Hz | Hurry: skill shot, jackpot, last call |
| Chase toward the shot | Combo window open: shoot it now |

Flashing stays at or under three flashes a second per region.

### 2.2 Skill shot

A plunger-strength sweep (eleven strengths on every table) found that on
five of the eight tables a plunge at any strength reaches only bumpers and
slings in its first four seconds, so a plunge skill shot would need new
hardware (skill lanes at the top of each row). The skill shot is an aimed
shot instead: when a ball served after a drain leaves its lane, one of the
corner's major shots is lit for that player (fast blink) for **10
seconds**, rotating each time. Making it pays **SKILL SHOT 2,500** and
advances the bonus multiplier. A player gets at most one lit skill shot
every **30 seconds**. Only drain returns (and the first ball of practice)
light one: automatic opening launches, service balls, multiball balls,
recovered balls and balls returned by the ball save do not.

### 2.3 Bonus, multiplier and the stake

- Every major shot by a ball you control adds to your **bonus**: drop target
  +200, bank +1,000, ramp +1,000, scoop or saucer +750, spinner turn +50,
  captive ball +300, rollover +100; bumpers and slings +10 (every shot does
  something).
- Completing the corner's lock-lighting feature (a bank, a lane set, a rivet
  line) advances the **bonus multiplier**: 2X, 3X, 4X, 5X. Skill shots advance
  it too.
- The apron shows it: **BONUS 7,400 × 3**.
- The bonus is **collected** into your score when you complete your
  adventure (banked, the multiplier stays), and at the end of the match in
  the bonus count.
- **Drain at your corner:** you lose the unbanked bonus and the multiplier
  resets to 1X. Scores never go down. The old -1,000 drain penalty is
  removed.
- **Ball save:** a drain within **5 seconds** of your serve is saved: the
  ball comes straight back up your shooter, nothing is lost, and the apron
  lights SHOOT AGAIN (*F-14 Tomcat*'s Flight Insurance). A saved ball is the
  same ball, not a new serve: it lights no new skill shot and has no ball
  save of its own, so a quick drain cannot farm skill shots. Any later
  drain, on purpose or not, costs the bonus and multiplier, and earns at
  most one skill-shot chance in 30 seconds, which still has to be aimed and
  made.

### 2.4 Combos

Two different major shots by the same player within **5 seconds** make a
combo: **COMBO ×2** pays 500, ×3 pays 1,000, ×4 pays 2,000, and each adds
the same to the bonus. Switches that one shot always makes together count
as one shot: a bank's targets and its completion, a lane set's lanes and
its completion, and on Midnight Salvage the spinner in front of the ramp
and the ramp. A rising chime marks each step; the combo window lights the
corner's other shots with chase arrows.

### 2.5 Super shot ("when lit")

Advancing the multiplier also lights the corner's **super shot** (solid) for
**15 seconds**: its value is multiplied by five. On tables with a spinner it
is the spinner (100 becomes 500 a turn, as on *Aztec* and *Grand Prix*); on
the others, the pop bumpers.

### 2.6 Multiball that happens, and pays

- **Lock lit** by the corner's lock-lighting feature, as now. Tables whose
  feature almost never completes get a reachable one (measured: no table may
  light its locks less than twice a match).
- **The first capture holds** until multiball or until the lock window
  ends. The window is lengthened from PLAN.md 2.5's 20 seconds to 30 and
  the 12-second first-ball hold is dropped, since it is the deadline that
  binds today (recorded in PLAN.md section 0 when it lands). The second
  capture starts multiball. Admission still requires two
  other free balls.
- **During multiball** every major shot by the multiball's owner (the
  controller of the ball that made the second capture) scores a
  **JACKPOT**: 2,500, then +1,000 for each one collected (fast blink on every
  major shot in the owner's colour). Jackpots count shots, not switches: a
  spinner pays once per shot (its first turn after a second without one),
  and switches that one shot makes together pay once (2.4). The third
  jackpot lights a **SUPER JACKPOT** for 10 seconds at the ramp or scoop of
  the corner whose lock started the multiball: 10,000.
- Multiball lasts until all but one of its balls (the stored balls it
  released and the two it fed) have drained or been recovered; service
  balls do not keep it going. Jackpots stay collectable for 2 seconds after
  it ends (grace).
- **Lock stealing.** A lit lock with a ball in it accepts anyone's ball. The
  holder is the controller of the stored ball. If another player's ball
  makes the second capture, that player steals the multiball: it starts for
  them, the two new balls are theirs, the stored ball keeps its controller
  (PLAN.md 2.6), and the holder gets a 1,000 lock toll. The lock lamp
  fast-blinks in the holder's colour so everyone sees the target.

**Target:** at least one multiball per match on average, on every table.

### 2.7 The adventure

The three-beat adventures stay, with their hero toys. The next beat's shot
slow-blinks in the seat's colour. Completing an adventure pays its jackpot
(×1, ×1.5, ×2 for the first, second and later completions by that player),
banks the bonus and claims the pot (Part 3). Beat counts are retuned per
table until every table averages at least two completions a match.

## Part 3: the shared game

### 3.1 The pot

A shared pot starts at **5,000** and grows by **10% of every point anyone
scores**. Its value is shown over the rosette on the timer plate, rolling up
like a score reel, and the twelve rosette lamps fill as it grows. **The next
player to complete their adventure claims it** (knocker, rosette lamp show,
banner), and it resets to 5,000. Every apron shows how far each player is
through their adventure (three small lamps), so everyone can see who is
about to claim it, and go after them.

### 3.2 Attacks pay, and steal

An attack drain (your flipper was the last to strike the ball, it drained in
another corner) pays **2,500 plus the defender's unbanked bonus**: you steal
what they were building. The event shows at both corners in the attacker's
colour ("TEAL STEALS 6,200 FROM AMBER").

### 3.3 Taking the ball

When your flipper takes control of a ball another player controlled, you get
**STEAL +250** and a bonus step. Defending well against an incoming ball is
rewarded, not just survived.

### 3.4 Revenge and bounty

- **Revenge:** an attack drain against the player who last attacked you,
  within 30 seconds, pays **+1,000**.
- **Bounty:** the leader, when ahead by 5,000 or more, wears a lit crown on
  their apron. An attack drain against them pays **+2,500** more. Visible,
  bounded, earned by play: the research's acceptable form of catch-up.

### 3.5 Lock stealing

See 2.6. The physical lock is a shared object, as on *Black Knight 2000*.

## Part 4: the match arc

| Time | Phase | What changes |
| --- | --- | --- |
| 3:00 to 2:30 | Opening | The pot starts; skill shots light on drain returns (2.2) |
| 2:30 to 0:30 | Middle | Normal play; the pot grows |
| 0:30 to 0:00 | **Last call** | A bell; all scoring ×2; the pot grows twice as fast; ball saves last 10 seconds instead of 5; the timer plate turns red and the rosette chases; the last ten seconds count down on the bell |
| 0:00 | **Bonus count** | Each player's unbanked bonus × multiplier counts into their score, lowest score first, on the chimes; the ranking updates live; then the winner, with the knocker |

The results card then shows the ranking and short awards drawn from the
match: top attacker, most stolen, longest combo, pot claimed, skill shots,
jackpots.

## Part 5: the machine speaks

### 5.1 Sound

- **Chime box**: three tuned chimes for tens, hundreds and thousands, struck
  once per digit step as the score reel advances (a 2,500 award rings the
  thousands chime twice and the hundreds chime five times, quickly). Pitch
  carries value, as on Gottlieb's machines.
- **Knocker** for the pot, a super jackpot, a stolen multiball and the
  winner.
- **Score reel clatter** under the chimes, **a bell** for last call and the
  final ten seconds, a **bonus count** run, a rising combo chime, a soft
  buzzer for a lost bonus.
- Sounds pan toward the corner that caused them. Volumes are capped so four
  players' chimes stay musical rather than noisy.
- Sources: chimes and bell synthesised offline from tuned bell partials by a
  committed script (Unlicense, reproducible); knocker and reel clatter from
  CC0 recordings with provenance, or synthesised the same way.
- Controller rumble for the player's own big events (the shaker motor).

### 5.2 Light

- Per-seat shot inserts in the lamp language above.
- **Corner flash**: a short warm flash of the seat's general illumination in
  the seat's colour for that player's big events.
- **Lamp shows** across the whole table, reserved for shared moments:
  multiball start, pot claimed, last call, the winner. Attract mode in the
  lobby runs a slow show.

### 5.3 The apron and the screen

- Each apron: score (rolling like a reel), **BONUS × X**, three adventure
  lamps, SHOOT AGAIN when the ball save is lit, the crown when the player is
  the bounty.
- Event banners in the scorer's colour at the scorer's corner; shared events
  (pot, multiball, last call) in the centre over the rosette.
- The pot value on the timer plate.
- Short, legible labels; follow the project's type scale (nothing a player
  must read under 21 px).

## Part 6: computer players that play

1. **Aim model.** Measure, per table and flipper, which flip timing sends a
   ball where: a headless calibration sweeps cradled and rolling balls and
   flip delays and records the first major-shot switch each shot reaches.
   Store it per table and load it with the table.
2. **Cradle and aim.** Catch a controllable ball, wait for it to settle, then
   choose a target: a skill shot, a jackpot, the next adventure step, a lit
   lock, a combo shot, or an attack over the ridge at the player most worth
   attacking (the leader, a player with a big bonus, revenge).
3. **Go for the lit skill shot** first after a drain return.
4. **Levels** differ by reaction time, aim error and how often they cradle.
   Easy should miss a lot; Hard should be a real opponent for a good player.

## Part 7: later

These are worth doing after the above is measured and played:

- **Nudge and tilt per player**, modelled as cabinet motion (as Visual
  Pinball does), with a tilt bob per seat; tilting kills only that player's
  flippers for a few seconds. The shared cabinet makes a nudge an
  interaction in itself, so it needs its own fairness pass.
- **Team play (2v2)**, opposite corners together, aligned with the crossfire
  pairs.
- **Geometry**: an orbit in every corner that feeds the opposite flipper;
  RETURN and CROSSFIRE diverters on all eight tables, with a crossing hub that
  keeps the ball moving.
- **Match formats**: a three-table medley; first to three adventures.
- **Per-table champions** with initials.

## Telemetry targets

Measured by `scripts/godot.sh telemetry` over four computer players, three
matches per table, before and after each change. "Now" is this pull
request's tool run on the game as of `main` at `8dd061b` (the tool adds no
game code); the review's figures came from an earlier version of the
harness and differ by a point or two.

| Measure | Now | Target |
| --- | --- | --- |
| Recoveries per match | 7.7 | 0 |
| Median share of match with an empty corner | 32% | under 10% |
| Player-matches with an empty corner more than half the match | 22% | 0 |
| Multiballs per match | 0 | 1 or more on every table |
| Adventure completions per match | 0.4 | 2 or more on every table |
| Share of points from bumpers, slings and kickbacks | 42% | under 25% |
| Share of points from interaction (attacks, steals, revenge, bounty, lock tolls) | 3% | 15% or more |
| Player-matches with a negative final score | 26% (25 of 96) | none (scores cannot fall) |
| Player-matches with a 30 s scoring drought | 64% | under 10% |

## Order of work

Each step is its own pull request with tests, telemetry before and after,
and review, merged before the next.

1. **This plan**, the research and review, and the telemetry harness.
2. **Nobody waits**: the lane guide and ball service (Part 1).
3. **The corner game**: bonus, multiplier, no negative scores, ball save,
   skill shot, combos, super shot, adventure scaling (Part 2.2 to 2.5, 2.7).
4. **The shared game and the arc**: pot, attack steals, ball steals,
   revenge, bounty, last call, bonus count (Parts 3 and 4).
5. **Multiball that happens**, jackpots and lock stealing (Part 2.6).
6. **Lamps and screen**: per-seat inserts, corner flashes, lamp shows, apron,
   banners, results (Parts 2.1 and 5.2, 5.3).
7. **Sound** (Part 5.1).
8. **Computer players** (Part 6).
9. **Part 7**, one item at a time, each judged by play.

PLAN.md §0 records each change to its contracts as it lands, as it does for
the port.
