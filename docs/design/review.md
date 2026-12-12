# Review: why Quadricochet is not fun yet

Review of the Godot build at `main` `8dd061b`, 12 December 2026, against the
findings in [research.md](research.md). The fixes are in [plan.md](plan.md).

## How it was reviewed

- **Measurement.** A headless telemetry harness ran 32 full three-minute
  matches with four computer players: three on each of the eight tables,
  plus one more per table with position, lock and centre-traffic logging.
  It recorded every score, drain, flipper strike, recovery, lock event and
  ball position. The repository keeps a trimmed version as
  `godot/tools/telemetry.gd` (scores, drains, recoveries, multiballs,
  adventures, and the empty-corner shares and crossings it works out from
  sampled ball positions); the extra logging of the eight
  extended matches was a one-off and is not committed.
- **Play and screenshots** of the lobby and matches at the Steam Deck's
  1280x800.
- **Reading the code**: rules (`match_rules.gd`, `table_rules.gd`), the match
  flow (`game.gd`), every table design, the computer player, sound, lamps
  and the overlay.

The computer players flip at any ball that comes down and never aim, so the
numbers understate what skilled people can do with aimed shots. They do
describe what a Steam Deck owner sees most often, one person against three
computers, and the structural findings (waiting, stuck balls, unreachable
multiball) do not depend on aim.

## What is already good

Keep all of this.

- **The premise.** Four people, one machine, everyone playing at once, with
  real flippers striking a real ball. Nothing else is quite like it.
- **The physics.** Jolt at 480 Hz, kinematic flippers, coils that fire on
  contact, honest attribution from flipper contacts. Pinball fans notice bad
  physics immediately; this is the hard part and it is done.
- **The look.** Eight tables with printed artwork under lacquer, chrome,
  red rubber, starburst caps, a mechanical hero toy in the centre of each,
  reflections and baked shadows. The screenshots look like a machine.
- **The bones of a rule set.** Per-table three-beat adventures, locks and
  multiball, Score Attack with goals and hurry-ups, ramp diverters on two
  tables.
- **Controllers.** Press A to join, any mix of the Deck's own controls and
  external pads, computers in empty seats.

## Findings

### 1. Players wait with nothing to do

A seat only gets a new ball when a ball drains at its own corner. Balls
wander across the open centre into the other row and stay there, so a
player whose ball left can wait a long time for another.

| Measure (96 player-matches)                                        | Value |
| ------------------------------------------------------------------ | ----- |
| Median share of the match with no live ball in the player's corner | 33%   |
| Player-matches with no ball for more than half the match           | 21    |
| Player-matches with no ball for more than 80% of the match         | 3     |
| Player-matches with a scoring drought longer than 30 seconds       | 60    |

In one Jade Jaguar run both top-row players' balls crossed to the bottom row
within seconds of the opening launch and never came back: those two players
made no flipper contact for 40 seconds. The research is blunt about this: in
a three-minute simultaneous match even 15 seconds without input is a long
time.

### 2. Balls get stuck, and are lifted off the table, every 20 seconds

The stuck-ball service recovery fired **185 times in 24 matches**, 7.7 per
match, and up to 18 per match on the diagonal tables. Each one shows "Ball
back to ..." and teleports a ball to a shooter. PLAN.md treats any recovery
as a release-gate failure.

Nearly every one happens at the same place: between each pair of shooter
lanes, on the table's centre line (z = 0). The two lanes run side by side
along that line, and at their tops their exit arcs curve apart, leaving a V
between them that opens uphill toward the centre. A ball rolling down within
about 10 cm of the centre line meets the back of an arc, slides along it into
the V and wedges there, touching both arcs, about 8 cm uphill of the
divider's end. Nothing ever moves it: the V holds the ball from both sides.
These stuck balls are also part of finding 1: a ball parked on the centre
line is in nobody's corner.

### 3. The rules are flat: shooting is barely better than bouncing

| Source of points, all 24 matches                | Share |
| ----------------------------------------------- | ----- |
| Pop bumpers, slingshots and kickbacks (passive) | 42%   |
| Spinners                                        | 15%   |
| Drop targets, banks and standups                | 23%   |
| Scoops and saucers                              | 10%   |
| Adventure jackpots                              | 5%    |
| Attack drains                                   | 3%    |
| Captive balls and lanes                         | 1.3%  |
| Ramps                                           | 0.5%  |

The ramps, the most beautiful hardware on the table, earn half a percent.
There is no skill shot, no combo, no bonus or multiplier, no lit-shot
amplification and no hurry-up in a match (hurry-ups exist only in Score
Attack). Every feature is worth the same whether the player aimed at it or
not, which is the "flat, unamplified switch values" trap the rules research
describes. Adventure jackpots came 0.4 times per match; three of the eight
tables produced none in three matches.

### 4. Multiball never happens

**Zero multiballs in 32 matches.** Locks were lit 28 times and saucers
caught 42 balls in the eight logged matches, but a multiball needs two
captures at the same lit corner, the second within 12 seconds of the first
(the first ball is ejected after that) and inside the 20-second window,
while two other balls roll free. Three tables never lit a lock at all, because their lock
lights from a feature (glyph lanes, rivet line) the players almost never
complete. The game's biggest moment is effectively unreachable.

### 5. Interaction is accidental

Balls do cross between corners, 25 to 60 times a match over the ridge and 8
to 32 times between rows. But crossing has no purpose:

- **Attack drains are rare.** 11 of 452 drains (2.4%) were attacks, paying 3%
  of all points. An attack needs the ball to drain in another corner after
  the attacker's flipper was the last to touch it, which mostly happens by
  luck.
- **Nothing an opponent does affects you except a ball arriving.** Each
  player's adventure is private, the locks are effectively private, there is
  no shared prize, and nothing in the rules rewards taking a ball from
  someone else.
- **The centre is decorative.** The hero toy over the rosette reacts to
  whoever is furthest along, but no player can win anything there.

This is the research's "multiplayer solitaire": four games projected onto
one table.

### 6. Drains dominate, and scores go negative

Each drain costs 1,000. On Switchback Express the average player finished at
-2,763 and on Solar Observatory at -4,200; across all tables the drain
penalty took between 3,000 and 45,000 points per match. Negative scores feel
bad and are foreign to pinball, where scores only go up and a drain costs
what the player was building.

### 7. The match has no shape

Three minutes of the same rules from the first second to the last. Nothing
escalates, nothing changes in the final minute, and the results screen is a
table of scores, attacks and drains. There is no reveal, no climax and no
reason to shout. Lead changes do happen (3 to 10 a match) but players cannot
see them building.

### 8. Feedback is thin

- **Sound.** Nine draft samples. Every chime, jackpot and multiball fanfare
  is one bell sample pitch-shifted; there is no score-magnitude chime box,
  no knocker, no score-reel clatter, no music and no attract sound.
- **Lamps.** The rosette counts down the clock, arrows show bank progress
  and a saucer glows while its lock is lit. The shot inserts are one material
  per shot type shared by all four corners, and they light only in Score
  Attack. Nothing tells a player in a match which shot to make next except a
  line of small text on the apron.
- **Events.** Score popups of 24 px rise and fade. A jackpot, a multiball and
  a bumper hit read at roughly the same volume.

### 9. Computer players do not play the game

`ComputerPlayer` flips whichever flipper a descending ball is over, after a
reaction delay. It never cradles, aims, shoots a lit shot, goes for a lock
or attacks. On a Steam Deck one person against three computers is the most
common match, so the opponents' behaviour is most of what that person
experiences.

### 10. Each corner is a thin pinball table

The layout research counts five to eight major shots on a good two-flipper
table. Each Quadricochet corner has three to five features (a bumper group,
a bank or lanes, a spinner and ramp or scoop, a saucer) and no orbit or loop
that returns the ball to a flipper. Ramp diverters (RETURN and CROSSFIRE)
exist on two of the eight tables, and the crossing hub stops balls for 0.3 s
and relaunches them at 1 m/s. The lower-flipper pivots are 21 cm apart,
wider than the usual 17.8 cm, though the tip gap is close to standard.

### 11. Readability on a seven-inch screen

The 27 mm ball is about 12 px across at 1280x800. The attribution marker is
a small numbered disc. A player can see their own score and next shot on
their apron, but not what the others are close to, what is at stake, or who
is threatening whom.

## Verdict

The owner's suspicion is right on both counts, and there is a third cause.

1. **It is not yet a good pinball game for each player.** Flat scoring, no
   skill shot, combo, bonus or multiplier, an adventure that rarely
   completes, multiball that never happens, few shots per corner and almost
   nothing lit to aim at.
2. **Players barely interact.** Attacks are accidental and rare, every goal
   is private, the centre is decoration and nothing rewards taking a ball
   from someone.
3. **Players spend a third of the match waiting,** because balls wander off
   and get stuck between the shooter lanes, and nothing guarantees each seat
   a ball.

None of this is a physics or art problem. The table, the hardware and the
look are good foundations. What is missing is what the research says turns
pinball hardware into a game: rules that give every player a goal every few
seconds, stakes that other players can take, a shared prize, a shape to the
match, and feedback that makes all of it audible and visible.
