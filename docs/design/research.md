# What makes pinball and four-player games fun

Research for Quadricochet, 12 December 2026. It answers two questions: what
makes a pinball table good to play, and what makes a four-player competitive
game good to play together. The last section turns the findings into design
principles; [review.md](review.md) applies them to the current game and
[plan.md](plan.md) turns them into work.

## How this was researched

Six helper research agents searched the web and opened primary and
practitioner sources: designer interviews and retrospectives (Kineticist,
Pinball Primer, Pinball News, Game Developer), rule sheets, PinWiki, Pinside
threads, Visual Pinball's developer documentation, GDC talk pages, reviews and
academic texts. Each wrote a sourced report; this document condenses them and
adds the author's own knowledge of pinball and game design where marked.
Sixteen load-bearing claims were re-checked against their pages by a separate
agent (see [Verification](#verification)). The five strongest reports,
with every source they opened, are kept in
[research-notes](research-notes/README.md).

Claims are cited inline. "Unsourced" marks statements that come from general
knowledge rather than an opened page.

## Summary: the twelve findings that matter most

1. **Head-to-head pinball has been tried for 70 years and mostly failed,
   for one reason.** Kineticist lists only about nine machines that put
   players at opposite ends of one playfield at once (Exhibit _Electric
   Hockey_ 1953, Bally _Boot-A-Ball_ 1966, Taito _Crown Soccer Special_ 1967,
   Komputer Dynamics _Invasion Strategy_, Viza _War_ 1978, Williams _Joust_
   1983, Alvin G. _Soccer-Ball_ 1991, Bandai Namco _Super Panic Ball_ 2019,
   Killdozer _Monster League Hockey_). In a Pinside thread, an operator
   reports they earned "just OK" and then "absolute zero", and a veteran
   player calls them "awful one-player games, and nothing more than a
   gets-old-quick novelty in two-player" (quoted by one research agent;
   Pinside blocks automated readers, so the re-check could not open it). The
   exception that drew queues, _Joust_, made each half a real game and gave
   both players a shared finale.
   ([Kineticist head-to-head tag](https://www.kineticist.com/tags/head-to-head),
   [Pinside thread](https://pinside.com/pinball/forum/topic/will-there-be-any-head-to-head-pinball-comeback),
   [PinWiki: Joust](https://pinwiki.com/wiki/index.php/Joust))
2. **Each seat must be a complete, satisfying pinball game first.** Multi-
   player is a layer on top. Every failed head-to-head machine was a weak
   single-player game; every successful one also played well alone.
3. **A pinball table is a set of shots, not a set of bumpers.** Good layouts
   fan five to eight distinct, readable shots from the flippers, mix
   stop-and-go shots with flow shots that return the ball to a flipper, and
   decide carefully what a missed shot does.
4. **Rules turn geometry into goals.** "Shoot the blinking lights" is the
   universal beginner rule. Lit shots, skill shots, combos, bonus
   multipliers, multiball with jackpots and timed hurry-ups give a player a
   reason to aim every few seconds, at every skill level.
5. **Lamp language is the interface.** Solid means lit, slow blink means
   available, fast blink means urgent or valuable, chasing arrows mean "go
   here". It must mean the same thing everywhere on the table.
6. **Sound carries magnitude.** Electromechanical machines rang a different
   chime for 10, 100 and 1,000 points, and fired a knocker for a replay that
   everyone in the room heard. Players read value by ear.
7. **Interaction must be physical, telegraphed and attributable.** The one
   historical head-to-head mechanic that directly disabled an opponent's
   flippers (_War_, _Invasion Strategy_) is the one later designers treat as
   the anti-pattern. Everything that worked was hardware the other player
   could see and answer: gates, locks, crossing lanes, shared targets.
8. **Tune interaction bandwidth.** Too little and four players are
   "multiplayer solitaire". Too much and the leader is ganged up on, second
   place sandbags and losers become kingmakers.
9. **Catch-up mechanics work when they are visible, bounded and turned into
   play.** Mario Kart's item odds depend on distance from the leader, and the
   blue shell is accepted because everyone understands it. Hidden score
   manipulation feels rigged.
10. **Matches need an arc and a climax.** Escalation in the final phase,
    sudden death only for real ties, and a reveal at the end keep the
    outcome open and memorable.
11. **No player should wait.** In a three-minute simultaneous match even 15
    seconds without a ball is a long time. One report proposes the test that
    no human seat should go more than five seconds without ball contact
    except while plunging.
12. **Trap-and-aim beats rally chaos.** The developers of _Creature in the
    Well_ abandoned a two-player ball rally as "too chaotic" and added
    possession: hold the ball, then aim. Pinball already has the verb (the
    cradle); the game must reward using it.

## 1. The pinball playfield

### 1.1 Shots, not obstacles

A layout is a _shot map_: the graph from each flipper's aiming arc to the
targets and lanes it can reach, and from each of those back to a flipper.

- **Count and spacing.** On the standard 20.25-inch (51.4 cm) playfield,
  John Trudeau says the width "just seems to be the optimal width for
  getting a nice selection of shots". Classic fan layouts place five to
  eight major shots: _Attack from Mars_ has six lanes and ramps plus the
  centre saucer; _Medieval Madness_ fans eight from left to right (catapult,
  left orbit, left ramp, castle lock, drawbridge, Merlin's saucer, right
  ramp, right orbit).
  ([The Ball is Wild: Trudeau](https://theballiswild.net/interview-with-john-trudeau/),
  [Kineticist: Medieval Madness](https://www.kineticist.com/post/medieval-madness-tutorial))
- **Forehands and backhands.** Most ramps and orbits are cross-flipper
  forehand shots; a backhand is a same-side shot made by flipping when the
  ball sits near the bat's base. Steve Ritchie makes many shots reachable
  from either flipper so that combinations stay possible.
  ([Pinball Primer glossary](https://pinballprimer.github.io/glossary.html))
- **Which flipper gets the ball back.** The difference between a monotonous
  shot and a rhythm is the return. _Medieval Madness_'s ramps return to the
  same side and its orbits cross to the other flipper; _Attack from Mars_
  changes the return by game state; Pat Lawlor's ramps drop the ball onto an
  upper flipper to set up a horizontal jackpot shot.

### 1.2 Flow and stop-and-go

Designers place tables on a spectrum from flow (orbits, loops and ramps whip
the ball back to the flippers for combinations: Steve Ritchie's _High Speed_,
_F-14 Tomcat_, _Black Knight 2000_) to stop-and-go (scoops, saucers and locks
pause the ball so the player can read the state and re-aim: Pat Lawlor's
_FunHouse_, _The Addams Family_, _Twilight Zone_). Lawlor named the designer's
task as "how to mix stop and go shots with nice return flow shots".
([Game Developer: Lawlor](https://www.gamedeveloper.com/pc/interview-lawlor-on-modern-pinball-market-small-team-creativity),
[Pinball Makers: Design](https://pinballmakers.com/wiki/Design))

### 1.3 Risk, reward and what a miss does

Lawlor's five kinetic checks: middle shots are easiest for beginners; mix
stop-and-go with flow; very fast games punish beginners; "When a shot is
missed, what happens to the ball? Is it a bad, clunky thing? Does the ball
come back in my face?"; and shots should represent the theme rather than just
be there. Good tables tie value to danger (the _Attack from Mars_ saucer pays
hugely because its rebounds spray toward the centre drain) and pay a
_completed_ shot with a clean, readable feed. Stern's _Ghostbusters_ is the
cautionary tale: reviewers found that "nearly every major shot ... doesn't
return the ball to the flippers in a predictable way ... they often kill you
on successful shots", and Stern patched in a second ball save years later.
([Kineticist: Ghostbusters](https://www.kineticist.com/news/ghostbusters-pinball-tutorial))

When a table adds a dangerous, fast shot it also adds forgiveness: Ritchie's
_F-14 Tomcat_ (1987), "the first game with a ball save feature", paired its
violent Yagov kicker with "Flight Insurance", a brief ball save for when the
kickout sends the ball straight down the middle.
([Pinball Primer: F-14](https://pinballprimer.org/f14_GRY2O.html))

### 1.4 Control: the skills a layout must allow

The "Italian bottom" (an inlane on each side feeding its flipper, slings
above, outlanes outside) dates from Gottlieb's _Bank-A-Ball_ (1965), "the
first games to feature 'flipper return lanes'", and took its name when
foreign players told Bally they preferred a return lane on each side "for a
playfield skill shot". ([Pinball Primer: history](https://pinballprimer.github.io/history.html)) It enables the control vocabulary competitive players
rely on: the cradle (trap), the dead bounce, the live and drop catch, the
post pass, the tap pass, the alley pass, the nudge and slap save. Standard
geometry puts the flipper shafts about 17.8 cm apart with 3-inch bats.
([Kineticist: Italian bottom](https://www.kineticist.com/news/understanding-the-italian-bottom),
[Pinball Makers: Design](https://pinballmakers.com/wiki/Design),
[Dead Flip tutorials](https://www.deadflip.com/tutorials))

Control is what turns chaos into choices. Without it, aiming is luck, and
every rule that asks for a particular shot becomes noise.

### 1.5 Readability

"Shoot the blinking lights" is the universal beginner rule. Bowen Kerins
describes strict lamp discipline on Multimorphic's _Final Resistance_: "if
there's a lamp on the playfield, it doesn't move, it doesn't change its name".
Physical state changes act as world-space interface: Rudy's jaw opens at
midnight, the _Addams Family_ bookcase swings to show the vault, the
_Medieval Madness_ drawbridge drops. Kerins recalls first-time _World Cup
Soccer_ players seeing the goal, shooting it, hearing "Goal!" and being
hooked. Dense layouts lose this: early impressions of _Fallout_ found that
"Nothing else said, 'shoot this'".
([Kineticist: Kerins](https://www.kineticist.com/post/catching-up-with-bowen-kerins),
[Kineticist: Fallout](https://www.kineticist.com/news/fallout-pinball-hands-on))

### 1.6 The electromechanical heritage

Quadricochet's period look comes with a period toolbox that achieved
tension without ramps or software:

- **Zipper flippers.** Ted Zale's _Bazaar_ (Bally 1966) and _Fireball_
  (1972) moved the flippers together when a target was hit, closing the
  centre drain until another switch opened it. Rally and Bally added the
  simpler centre up-post.
  ([Kineticist: Ted Zale](https://www.kineticist.com/news/ted-zale-bally-designer))
- **Drop-target banks, roto-targets, vari-targets and spinners** from Wayne
  Neyens and Ed Krynski at Gottlieb; Krynski's _Sing Along_ chained four
  saucers that kicked the ball across the playfield.
- **Lit-value escalation.** Steve Kordek's _Grand Prix_ (1976) raised its
  spinners from 100 to 1,000 a turn once the bonus was full.
  ([Kineticist: Grand Prix](https://www.kineticist.com/games/pinball/grand-prix))
- **Lock-and-release multiball** first appeared on Kordek's _Beat the Clock_
  (1963); outlane kickback gates on Zale's _Six Sticks_ (1966).
  ([Kineticist: Steve Kordek](https://www.kineticist.com/news/steve-kordek-exploring-ems))

### 1.7 Ridge tables: Quadricochet's direct ancestors

Quadricochet's layout (two head-to-head machines side by side, falling away
from a central ridge) has real ancestors:

- **Williams _Joust_** (1983, Barry Oursler, 402 made): a cocktail cabinet
  with two symmetrical halves facing each other, four flippers, each player
  working only the flippers facing the opponent. Spinner gates let the ball
  cross to the other side. After the normal balls drain, "players each get
  30 seconds of unlimited multiball play". A Pinside poster reports that
  wherever one stood, people queued to play it. (One research report also
  says that hitting targets on one side resets the other side's targets; the
  re-check found no source for that.)
  ([PinWiki: Joust](https://pinwiki.com/wiki/index.php/Joust))
- **Alvin G. _Soccer-Ball_** (1991) used a peaked playfield with six flippers
  and deliberately no pop bumpers or slingshots, to keep rallies fast and
  shot-driven; in one-player games the opponent's flippers auto-flip.
- **Gottlieb _Challenger_** (1971, 110 made) tilted its whole playfield like
  a seesaw against the player who was behind. It "can not be played with one
  player", and a Pinside legend says it ruined a distributor who bought most
  of the run. ([pinrepair: Challenger](https://www.pinrepair.com/arcade/gchall.htm))
- **Viza _War_** (1978) and _**Invasion Strategy**_ let one player disable
  the other's flippers by hitting a target: the mechanic Quadricochet's own
  rules already forbid.
- **Bally _NBA Fastbreak_** (1997) linked two cabinets for timed play with
  unlimited balls in which drains did not count: the shape of Quadricochet's
  timed match. ([Wikipedia](<https://en.wikipedia.org/wiki/NBA_Fastbreak_(pinball)>))

The lesson the layout report draws from them: ridge tables work best when
the crest is an active battleground with crisp passing and shooting lanes,
and when actions at your end visibly change hardware or values at the other.

## 2. Rules, scoring and progression

### 2.1 Layers for every player

Real rule sets serve four kinds of player at once: the newcomer who flips
at whatever comes, the novice who learns that blinking means "shoot this",
the enthusiast who plans shot order, and the expert who stacks modes and
controls the ball (Hilton Jones, in
[Kineticist](https://www.kineticist.com/post/hilton-jones-interview)). The
first satisfying event must need no explanation. Depth is discovered, not
taught: Matt Thorson designed _TowerFall_ so that friends discover its
techniques one at a time and teach each other.
([Game Developer: TowerFall](https://www.gamedeveloper.com/design/the-magic-of-i-towerfall-i-depth-simplicity-community))

### 2.2 The standard toolbox

These are the rule devices pinball has refined over seventy years. Each
gives a player a reason to aim within the next few seconds.

| Device                             | What it does                                                                                                                 | Why it works                                                        |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| Skill shot                         | On the plunge, one lane or target is lit; hitting it pays and often lights something                                         | A goal from the first second of every ball; rewards plunger control |
| Lit shot (when lit)                | A shot is worth more, or advances something, only while its insert is lit                                                    | Tells the player where to aim; creates order                        |
| Combo                              | Two or more major shots in quick succession pay extra, escalating                                                            | Rewards control and flow; experts chase it                          |
| Inlane-lit window                  | Rolling through an inlane lights the opposite major shot for a few seconds (_High Speed_ Freeway: 9 s; _Addams Family_: 3 s) | Turns every return into an immediate, timed goal                    |
| Bonus and multiplier               | Shots add to a bonus; lanes or banks raise its multiplier (2X to 5X); the bonus is counted out at the end of the ball        | A visible stake that grows and can be lost                          |
| Lock and multiball                 | Lock balls, release them together, light jackpots on the major shots, escalate toward a super jackpot                        | The table's biggest moments; chaos with a goal                      |
| Hurry-up                           | A value counts down until a lit shot is made                                                                                 | Urgency and a visible clock                                         |
| Ball save                          | A drain soon after a serve gives the ball back                                                                               | Removes the cheapest losses (first on _F-14 Tomcat_, 1987)          |
| Kickback, up-post, zipper flippers | Physical drain protection earned by play                                                                                     | Defence that is visible and can be planned for                      |
| Specials and the knocker           | Rare, loud rewards                                                                                                           | A moment everyone hears                                             |
| Mode and wizard mode               | Timed objectives; completing them leads to a final mode                                                                      | Long arcs for long games                                            |

Kordek's _Grand Prix_ spinners and _High Speed_'s Freeways show the classic
escalation pattern: a feature is cheap until play lights it, then worth ten
times as much for a while.
([Kineticist: High Speed](https://www.kineticist.com/post/high-speed-tutorial))

### 2.3 What the electromechanical era already knew

Machines without a microprocessor built almost every rule pattern from
relays, steppers and lit inserts:

- **"When lit" amplification.** On Gottlieb's _El Dorado_ (Krynski, 1975)
  unlit targets and lanes pay 500 and lit ones 5,000; only one target per
  bank is lit at a time and a rollover rotates which, so the player is always
  solving where to aim. Williams' _Aztec_ (1976) pays 100 a spinner turn, or
  1,000 once the centre top lane has lit it.
  ([Pinball Primer: El Dorado](https://pinballprimer.github.io/eldorado_GrEZ5.html),
  [Pinball Primer: Aztec](https://pinballprimer.github.io/aztec_GRpLk.html))
- **Lane sets that upgrade the board.** On _Jacks Open_ (1977) each unlit top
  lane adds 1,000 to every drop target and the fourth lane resets them, so
  skilled players deliberately collect three lanes and avoid the fourth.
  ([Pinball Primer: Jacks Open](https://pinballprimer.github.io/jacksopen_GrPpb.html))
- **Bonus and multipliers.** The end-of-ball bonus ladder (Gottlieb _Snow
  Queen_, 1970) gave every switch a lasting stake, and tilting forfeited it.
  Many machines doubled or tripled the bonus on the last ball, so the end of
  a game could swing. Flipper lane change (Williams _Firepower_, 1980) let
  players steer rollovers to build 2X to 5X.
  ([Kineticist: 150 pinball firsts](https://www.kineticist.com/news/150-pinball-firsts),
  [Pinball Primer: Firepower](https://pinballprimer.github.io/firepower_G5VDd.html))
- **Values left on the table.** On Gottlieb's _Dodge City_ (1965) a gate
  multiplier built by one player carried over to the next, so setting it up
  and draining handed a rival a payday. Turn-based pinball has always had
  shared state worth fighting over.
  ([Pinball Primer: Dodge City](https://pinballprimer.github.io/dodgecity_GrJen.html))

### 2.4 Multiball needs a purpose

Larry DeMar recalled that _Firepower_ (1980), the first solid-state
multiball, raised the question "you knock down the targets, lock the balls
and start multiball, but what do you do then?". His answer on _High Speed_
(1986) was the jackpot: a value only multiball can collect, which grows
until someone does. Later games escalate to super jackpots, let modes stack
with multiball, and keep jackpots collectable for a moment after the last
extra ball drains, a deliberate grace period.
([Pinball News: DeMar at Expo 2003](https://www.pinballnews.com/shows/expo2003/index7.html),
[Pinball Primer: High Speed](https://pinballprimer.github.io/highspeed_GRvzd.html))

### 2.5 What rules designers say

- **Bowen Kerins**: "If the game's not appealing to both [hardcore and
  casual] types of players, we messed up." Put the ball in play at once, no
  selection screens ("I just want the ball"); make neutral shots fun ("What
  happens if you shoot the spinner when nothing's happening? That should
  still be fun"); never move or rename an insert; avoid rules that keep
  punishing a struggling player.
- **Lyman Sheats**: generous hidden grace periods, and "every shot does
  something".
- **Keith Elwin and Rick Naegele** (_Iron Maiden_, _Godzilla_): jackpots
  laddered by colour, multipliers the player chooses when to start, explicit
  push-your-luck choices, and mercy for a struggling player.
- **Larry DeMar** named omitting a ball save on _Twilight Zone_ one of his
  biggest mistakes, and saw _World Cup Soccer_'s Magna-Goalie button go
  unused because players will not take their fingers off the flipper
  buttons in a crisis.

([Kineticist: Kerins](https://www.kineticist.com/post/catching-up-with-bowen-kerins),
[Pinball News: DeMar at Expo 2003](https://www.pinballnews.com/shows/expo2003/index7.html))

### 2.6 Timed formats

A clock changes incentives from survival toward points per second. Williams'
_Travel Time_ (1972) ran on a playfield clock and recycled drained balls
while time remained; the _NBA Fastbreak_ head-to-head mode ran three-minute
quarters with unlimited ball save and one-minute overtimes for ties; the
IFPA heads-up championship races two players to concrete objectives and
falls back to a two-minute points drill.
([Pinball Primer: Travel Time](https://pinballprimer.github.io/traveltime_GrJED.html),
[Pinball Primer: NBA Fastbreak](https://pinballprimer.github.io/nbafastbreak_GrO0D.html),
[IFPA heads-up rules](https://www.ifpapinball.com/headsup/rules/))

Timed formats have their own failure modes: an unreliable feature invites
deliberate drains, and an unrewarding timed mode invites cradling the ball
until it runs out. A cradle is legal and should stay legal; the rules must
make holding the ball the less attractive choice.

### 2.7 Scoring psychology

- **Scores go up.** Pinball never subtracts points: losing a ball costs the
  bonus and the rest of the turn, not the score (unsourced, standard across
  eras). The stake is what you might lose, not a debit.
- **Scale matters.** Scores grew from three digits in the early 1960s to
  billions in the 1990s before being cut back. _NBA Fastbreak_'s realistic
  basketball scores (about 100 to 150 a game) felt so alien that the game
  offered a "Pinball Points" display multiplying them by 100,000. Retro
  games such as _Total Nuclear Annihilation_ use five to seven digits, where
  every digit still means something and a tenfold jump is felt.
  ([Pinball Primer: history](https://pinballprimer.github.io/history.html))
- **The knocker and the score to beat.** The knocker (first on Rock-Ola's
  _Big Game_, 1935) tells the whole room that something happened; the
  "score to beat" and initials on a high-score table give the next game a
  target.
- **Value must be honest.** _Ghostbusters_ "screamed and flashed lightshows
  for 'Super Jackpots' that were worth minimal points", training players to
  distrust the cues.
- **The end-of-ball bonus count** is a small ceremony that converts progress
  into score in front of the player (unsourced).

### 2.8 Rules on a shared table

The historical shared tables used rules to tie the halves together:
_Joust_ gave each player a timed round of unlimited multiball after the
normal balls drained; NBA Fastbreak gave both
players the same lit features at the start and kept the match timed with
unlimited balls; Pinside players advised keeping the ball in the pops
because pops score without helping the opponent. Physical locks shared
between players create _lock stealing_, a celebrated feature of _Black
Knight 2000_: "you can absolutely steal locked balls in this game!".
([Pinball Primer: BK2000](https://pinballprimer.org/bk2000_GrxPP.html))
Players distinguish hard lock stealing (the next player's ball releases your
locked balls: _Fireball_, _Taxi_, _Black Knight 2000_, _Total Nuclear
Annihilation_), soft stealing and lock blocking; _Alice Cooper's Nightmare
Castle_ pays the victim a consolation when a lock is stolen.
([Tilt Forums: lock and point stealing](https://tiltforums.com/t/games-with-lock-point-stealing/7040))

Catch-up has to be earned, not handed out. Competitive players hate
unearned swaps such as _Back to the Future_'s "take highest score" skill shot
or _Bugs Bunny's Birthday Ball_'s score swaps, because they erase leads that
were won by play (same source).

## 3. Presentation and feedback

### 3.1 Light

Real machines have two lighting systems. General illumination is strings of
warm incandescent lamps (#44 and #47 bulbs) that simply light the
playfield. Controlled lamps under coloured plastic inserts "highlight
features, indicate status, guide gameplay". Flashers, bigger lamps pulsed
briefly, were added in the later 1980s for big events.
([flippers.be: lamps](https://www.flippers.be/basics/101_pinball_lamps.html))

The lamp language that follows, with the Stern _Rush_ rulesheet as a modern
example: solid means lit and scoring now; slow blink means an available
objective; fast blink means urgent or more valuable ("recommended shots
flash faster"); chasing arrows mean "progress flows this way". Bowen Kerins'
rule applies: a lamp keeps its meaning and its place.
([Stern: Rush rulesheet](https://www.sternpinball.com/wp-content/uploads/2022/09/Rush-Rulesheet.pdf))

### 3.2 Sound

An electromechanical chime box has one tuned bar per score tier: on Gottlieb
games, "a chime for 10 points, 100 points, and 1000 points". The pitch tells
the player the value. The score reels clatter as they step, and the knocker
(a cabinet solenoid) fires for a replay or special so everyone in the room
knows. Early solid-state games kept chimes until about 1977; speech arrived
with _Gorgar_ (1979), seven words in under 12 KB.
([PinWiki: Gottlieb System 1](https://pinwiki.com/wiki/index.php/Gottlieb_System_1),
[What is a pinball knocker](https://retroonly.com/what-is-a-pinball-knocker/),
[Maya Pinball: Gorgar](https://mayapinball.com/blog/gorgar-speaks/))

### 3.3 Art and materials of the period

Playfield art was screen-printed in spot colours, light to dark with the
black keyline last, then lacquered; cabinets were spray-painted through
stencils until the early 1980s. The artists worth studying for
Quadricochet's era are Roy Parker and Art Stenholm (Gottlieb 1940s to 1960s),
Gordon Morison (Gottlieb 1970s), Christian Marche (Williams and Bally),
Dave Christensen and Kevin O'Connor (Bally).
([Big Print World](https://bigprintworld.com/how-are-pinball-playfield-graphics-printed/),
[flippers.be: cabinets](https://www.flippers.be/pinball_cabinets.html),
[Kineticist: Gordon Morison](https://www.kineticist.com/pinball-people/gordon-morison))

### 3.4 Digital pinball

- **Physics is the presentation.** Reviewers praised _Pokémon Pinball_'s
  presentation and still criticised its "incorrect physics"; Ernest Adams
  writes that pinball physics "must be impeccable" and that the best camera
  duplicates the real situation, "a fixed point of view that shows at least
  three-fourths of the table".
  ([Game Developer: Adams](https://www.gamedeveloper.com/design/designer-s-notebook-the-unique-design-challenge-of-pinball-simulations))
- **Nudge is cabinet motion.** Visual Pinball models a nudge as an
  acceleration of the table's reference frame that the ball reacts to through
  normal physics, never as a force on the ball.
  ([VPE: nudge](https://docs.visualpinball.org/developer-guide/nudge-system.html))
- **Readability under load.** _Demon's Tilt_ reviewers found that "when
  things are in full swing it can be hard to keep track of what's going on",
  and the game ships a ball-trail option.
  ([Nintendo Life](https://www.nintendolife.com/reviews/switch-eshop/demons_tilt))
- **Frame rate and latency beat resolution** for perceived realism.

### 3.5 Juice, and its limits on a shared table

"Juice it or lose it" (Jonasson and Purho, GDC Europe 2012) and "The art of
screenshake" (Nijman, 2013) show the same rules feeling transformed by
easing, particles, flashes, sound and shake. Two cautions apply to a
four-player shared table:

- **No hit-stop.** Freezing time is a single-player tool. All four players
  share one simulation; freezing it for one player's jackpot moves every
  other player's flipper timing.
- **Local beats global.** If everything shakes, nothing does. Global effects
  (camera shake, full-table lamp shows) are for events everyone should look
  at; everything else stays at the event's location and in its owner's
  colour. Keep flashes under three a second per region for photosensitivity
  (WCAG 2.2, criterion 2.3.1).

## 4. Four-player competitive design

### 4.1 Feedback loops decide whether matches stay close

Marc LeBlanc's model (GDC 1999) treats a game as a control system. Negative
feedback (helping whoever is behind) keeps the outcome uncertain; positive
feedback (helping whoever is ahead) ends games. Tension depends on
uncertainty, and closeness governs tension. Good contests use negative
feedback for most of the match and let positive feedback close it.
([LeBlanc workshop handout](https://8kindsoffun.com/algorithmancy/Workshop/2009/Handout.pdf),
Salen and Zimmerman, _Rules of Play_, ch. 18)

### 4.2 Catch-up must be visible and earned

Mario Kart 8's item odds are keyed to distance from the leader; the blue
shell attacks the leader and is accepted because everyone sees it coming.
Mario Party's director wanted "the outcome of the game ... up for grabs right
until the very end" while admitting the dice are pure luck. _Ultimate
Chicken Horse_ rebuilt its scoring because a leader only had to keep
finishing and last place could never catch up. The pattern that works: an
announced event, bounded in size, that still has to be played.
([Mario Wiki](https://www.mariowiki.com/Mario_Kart_8_item_probability_distributions),
[Game Developer: blue shell](https://www.gamedeveloper.com/design/-sometimes-life-isn-t-fair-i-mario-kart-i-director-defends-blue-shell-game-design),
[Game Developer: Ultimate Chicken Horse](https://www.gamedeveloper.com/business/don-t-fear-game-design-change-))

### 4.3 Interaction bandwidth, leader-bashing and kingmaking

Lewis Pulsipher's analysis of multiplayer design: pure racing avoids
kingmaking because a hopeless player cannot reach the leader, but it feels
like solitaire; direct conflict creates revenge, fear and laughter, but a
visible leader becomes everyone's target, second place becomes the safest
seat, and a losing player may choose the winner. The design problem is not
"add interaction" but tuning how much. Spreading influence across several
opponents dilutes grudges, and attacks should cost or expose the attacker.
([Pulsipher](http://pulsiphergamedesign.blogspot.com/2007/11/design-problems-to-watch-for-in-multi.html))

### 4.4 Attacks as a by-product of playing well

In Puyo Puyo and Tetris versus play, clearing lines sends "garbage" to an
opponent: the attack is a side effect of good play, not a separate action.
_Tetris 99_ lets each player choose where attacks go (random, attackers,
players about to be knocked out, players with the most badges), which turns
targeting into strategy and turns revenge into a menu option (unsourced,
widely documented). This maps directly onto pinball, where the natural
attack is a real ball sent at someone.

### 4.5 Contested centres and multiple ways to win

_Killer Queen_ gives teams three victory conditions (berries, queen kills,
the snail) so that newcomers can take simple roles while experts coordinate.
Shared central resources (Hungry Hungry Hippos' marble pool, the snail, a
ball in the middle of an arena) are the strongest drivers of contact between
players in a free-for-all.
([Game Developer: Killer Queen](https://www.gamedeveloper.com/design/killer-queen-is-an-effortlessly-scalable-esport))

### 4.6 Possession, not rally chaos

Atari's _Warlords_ (1980), the classic four-corner arena game, let each
player catch the fireball on their shield and release it, aimed: intent
added to deflection (unsourced). _Creature in the Well_'s developers tried a
two-player ball rally first and found it "too chaotic, akin to trying to play
a pinball table without strategically depressing the flipper to 'trap' the
ball", and fixed it with possession and aimed shots.
([Game Developer: Creature in the Well](https://www.gamedeveloper.com/design/blending-i-zelda-i-with-pinball-mechanics-in-i-creature-in-the-well-i-))

### 4.7 Arcs, climaxes and endings

- **Escalation.** _Lethal League_'s ball speeds up with every hit; _Gang
  Beasts_ stages deteriorate; Bomberman closes its walls at two minutes. The
  arena gets more dangerous, not the referee more arbitrary.
- **Sudden death only for deadlock.** Rocket League's overtime is golden
  goal; applied to every close game it would cheapen the match.
- **Endings that reveal.** A visible count at the end (an EM bonus count,
  the final lap's music) turns the result into a show.

### 4.8 The couch is a stage

Douglas Wilson's thesis on _Johann Sebastian Joust_ argues that local games
work as "social alibis": excuses to perform, shout and play the fool.
Nicole Lazzaro separates hard fun (challenge, mastery, triumph) from people
fun (competition, schadenfreude, spectating). Players should have reasons to
look up from the screen at each other: revenge, rivalry, the shared groan
when a big pot slips away.
([Wilson thesis](https://researcher.itu.dk/ws/files/109063787/Thesis_received_120927_Designing_for_the_Pleasures_of_Disputation_v3.pdf),
[XEODesign: Why we play games](http://www.xeodesign.com/whyweplaygames/xeodesign_whyweplaygames.pdf))

### 4.9 Layered depth and readability

_TowerFall_'s dodge becomes a catch, then a parry, then a movement
technique, each discovered in play; Thorson added trails and particles when
expert play became too fast for spectators to follow. In a four-player game
every important change of state must be readable by all four players and a
spectator while it happens.

## 5. What this means for Quadricochet

These principles drive the [review](review.md) and the [plan](plan.md):

1. **Every corner is a complete table.** A clear shot map of five or six
   shots per seat, each with an insert; a skill shot on every plunge; combos;
   a bonus that grows; multiball that happens and pays jackpots. A player
   alone in a corner should have a goal every few seconds.
2. **Every seat always has a ball.** No player waits more than a few seconds
   for something to do.
3. **The table speaks lamp language.** Solid, slow, fast, chase; in the
   shooting player's colour; the same everywhere.
4. **Attacks are real balls with real stakes.** Sending a ball into an
   opponent's corner is the natural pinball attack. Make it deliberate,
   rewarded, legible and answerable: the defender can save it and steal it.
5. **What you have built is at risk.** A visible bonus that an attacker can
   take when you drain is a stake, a bounty and a natural leader check in
   one, with no hidden rubber band.
6. **The centre belongs to everyone.** A shared, visible prize that all four
   players can race for creates direct contest without disabling anyone.
7. **Locks can be stolen.** Shared physical locks are one of pinball's own
   interaction mechanics.
8. **The match has three acts and a finale.** An opening, a middle, a loud
   final thirty seconds and an end-of-match bonus count that can still change
   the winner.
9. **Sound and light carry the score.** Chimes by magnitude, a knocker for
   the moments everyone should notice, lamp shows that stay out of other
   players' way.
10. **Scores go up.** Drains cost what you were building, not points you
    already earned.
11. **Computer players play the game.** They aim at lit shots, go for the
    centre and attack, so that one person with a Steam Deck gets a real match.
12. **Keep the physical contract.** No magic: every interaction is a
    visible mechanism or a rule on a real switch, as PLAN.md requires.

## Verification

Sixteen load-bearing claims were re-checked by a separate agent that opened
each page and quoted it. Thirteen were confirmed as stated. Two were partly
supported and are corrected above: no source supports the report that
_Joust_'s targets reset the other side's, and the _Bank-A-Ball_ origin of
the inlane comes from Pinball Primer's history rather than the Kineticist
article first cited. One could not be re-checked: Pinside refuses automated
readers, so the operator quotes in the summary rest on one agent's reading.

| Claim                                                                | Result                              |
| -------------------------------------------------------------------- | ----------------------------------- |
| _Joust_: head to head, own flippers only, 30 s multiball finale      | Confirmed (target reset: not found) |
| Kineticist lists nine head-to-head machines, 1953 to 2026            | Confirmed                           |
| Pinside operator and player quotes on head-to-head machines          | Could not be opened                 |
| Lawlor: mix stop-and-go with flow; what does a miss do               | Confirmed                           |
| Kerins: lamp discipline; the _World Cup Soccer_ goal                 | Confirmed                           |
| _F-14 Tomcat_: first ball save; Flight Insurance                     | Confirmed                           |
| Ted Zale: zipper flippers on _Bazaar_ (1966)                         | Confirmed                           |
| Italian bottom: _Bank-A-Ball_ (1965); named for foreign demand       | Partly (sources corrected)          |
| Gottlieb chimes for 10, 100 and 1,000 points                         | Confirmed                           |
| Visual Pinball: nudge as cabinet motion                              | Confirmed                           |
| _Creature in the Well_: rally too chaotic, possession added          | Confirmed                           |
| Mario Kart 8 item odds by distance from the leader                   | Confirmed                           |
| Adams: impeccable physics; fixed view of three-fourths of the table  | Confirmed                           |
| _Black Knight 2000_: locked balls can be stolen                      | Confirmed                           |
| _Ultimate Chicken Horse_: scoring rebuilt so last place can catch up | Confirmed                           |
| _NBA Fastbreak_: linked machines, unlimited balls, timed             | Confirmed                           |

## Sources

The main sources opened by the research agents, by topic.

**Pinball design and history.**
[Kineticist head-to-head tag](https://www.kineticist.com/tags/head-to-head) ·
[PinWiki: Joust](https://pinwiki.com/wiki/index.php/Joust) ·
[pinrepair: Gottlieb Challenger](https://www.pinrepair.com/arcade/gchall.htm) ·
[Pinside: head-to-head comeback thread](https://pinside.com/pinball/forum/topic/will-there-be-any-head-to-head-pinball-comeback) ·
[Pinside: 4-sided pinball table](https://pinside.com/pinball/forum/topic/4-sided-pinball-table) ·
[Pinball Makers: Design](https://pinballmakers.com/wiki/Design) ·
[Game Developer: Pat Lawlor](https://www.gamedeveloper.com/pc/interview-lawlor-on-modern-pinball-market-small-team-creativity) ·
[The Ball is Wild: John Trudeau](https://theballiswild.net/interview-with-john-trudeau/) ·
[Kineticist: Bowen Kerins](https://www.kineticist.com/post/catching-up-with-bowen-kerins) ·
[Kineticist: Hilton Jones](https://www.kineticist.com/post/hilton-jones-interview) ·
[Kineticist: Understanding the Italian bottom](https://www.kineticist.com/news/understanding-the-italian-bottom) ·
[Kineticist: Ted Zale](https://www.kineticist.com/news/ted-zale-bally-designer) ·
[Kineticist: Steve Kordek](https://www.kineticist.com/news/steve-kordek-exploring-ems) ·
[Kineticist: Grand Prix](https://www.kineticist.com/games/pinball/grand-prix) ·
[Kineticist: High Speed tutorial](https://www.kineticist.com/post/high-speed-tutorial) ·
[Kineticist: Medieval Madness tutorial](https://www.kineticist.com/post/medieval-madness-tutorial) ·
[Kineticist: Attack from Mars tutorial](https://www.kineticist.com/post/attack-from-mars-pinball-tutorial) ·
[Kineticist: Ghostbusters tutorial](https://www.kineticist.com/news/ghostbusters-pinball-tutorial) ·
[Kineticist: Fallout hands-on](https://www.kineticist.com/news/fallout-pinball-hands-on) ·
[Kineticist: Monster League Hockey](https://www.kineticist.com/games/pinball/monster-league-hockey-2026) ·
[Pinball Primer: glossary](https://pinballprimer.github.io/glossary.html) ·
[Pinball Primer: F-14 Tomcat](https://pinballprimer.org/f14_GRY2O.html) ·
[Pinball Primer: Black Knight 2000](https://pinballprimer.org/bk2000_GrxPP.html) ·
[Dead Flip tutorials](https://www.deadflip.com/tutorials) ·
[Wikipedia: NBA Fastbreak](<https://en.wikipedia.org/wiki/NBA_Fastbreak_(pinball)>) ·
[Kineticist: tournament formats](https://www.kineticist.com/news/pinball-tournament-formats)

**Rules.**
[Pinball Primer: El Dorado](https://pinballprimer.github.io/eldorado_GrEZ5.html) ·
[Pinball Primer: Aztec](https://pinballprimer.github.io/aztec_GRpLk.html) ·
[Pinball Primer: Jacks Open](https://pinballprimer.github.io/jacksopen_GrPpb.html) ·
[Pinball Primer: Dodge City](https://pinballprimer.github.io/dodgecity_GrJen.html) ·
[Pinball Primer: Firepower](https://pinballprimer.github.io/firepower_G5VDd.html) ·
[Pinball Primer: High Speed](https://pinballprimer.github.io/highspeed_GRvzd.html) ·
[Pinball Primer: Travel Time](https://pinballprimer.github.io/traveltime_GrJED.html) ·
[Pinball Primer: NBA Fastbreak](https://pinballprimer.github.io/nbafastbreak_GrO0D.html) ·
[Pinball Primer: history](https://pinballprimer.github.io/history.html) ·
[Pinball News: Larry DeMar at Expo 2003](https://www.pinballnews.com/shows/expo2003/index7.html) ·
[Kineticist: 150 pinball firsts](https://www.kineticist.com/news/150-pinball-firsts) ·
[Tilt Forums: lock and point stealing](https://tiltforums.com/t/games-with-lock-point-stealing/7040) ·
[Tilt Forums: rules overload](https://tiltforums.com/t/rules-overload/7217) ·
[IFPA heads-up rules](https://www.ifpapinball.com/headsup/rules/)

**Presentation.**
[flippers.be: lamps](https://www.flippers.be/basics/101_pinball_lamps.html) ·
[flippers.be: playfields](https://www.flippers.be/pinball_playfields.html) ·
[flippers.be: cabinets](https://www.flippers.be/pinball_cabinets.html) ·
[Big Print World: printing playfields](https://bigprintworld.com/how-are-pinball-playfield-graphics-printed/) ·
[Stern: Rush rulesheet](https://www.sternpinball.com/wp-content/uploads/2022/09/Rush-Rulesheet.pdf) ·
[PinWiki: Gottlieb System 1](https://pinwiki.com/wiki/index.php/Gottlieb_System_1) ·
[How old pinball machines work](https://how-old-pinball-machines-work.mattmakai.com/) ·
[Retro Only: the knocker](https://retroonly.com/what-is-a-pinball-knocker/) ·
[Maya Pinball: Gorgar](https://mayapinball.com/blog/gorgar-speaks/) ·
[Kineticist: Roy Parker](https://www.kineticist.com/pinball-people/roy-parker) ·
[Kineticist: Gordon Morison](https://www.kineticist.com/pinball-people/gordon-morison) ·
[Kineticist: Christian Marche](https://www.kineticist.com/pinball-people/christian-marche) ·
[Kineticist: Dave Christensen](https://www.kineticist.com/pinball-people/dave-christensen) ·
[VPE: nudge system](https://docs.visualpinball.org/developer-guide/nudge-system.html) ·
[VPE: threading model](https://docs.visualpinball.org/developer-guide/threading-model.html) ·
[Game Developer: Ernest Adams on pinball simulations](https://www.gamedeveloper.com/design/designer-s-notebook-the-unique-design-challenge-of-pinball-simulations) ·
[Nintendo Life: Demon's Tilt](https://www.nintendolife.com/reviews/switch-eshop/demons_tilt) ·
[TechRaptor: Pinball FX3](https://techraptor.net/gaming/reviews/pinball-fx3-review-88-multiballs-per-hour) ·
[Wikipedia: Pokémon Pinball](https://en.wikipedia.org/wiki/Pok%C3%A9mon_Pinball) ·
[GDC Vault: Juice it or lose it](https://www.gdcvault.com/play/1016487/Juice-It-or-Lose) ·
[The art of screenshake](https://gamedesign.gg/watch/art-of-screenshake/)

**Competitive and multiplayer design.**
[LeBlanc workshop handout](https://8kindsoffun.com/algorithmancy/Workshop/2009/Handout.pdf) ·
[Rules of Play excerpt](https://attachments.are.na/9758246/edcf27925b28839279faa7493e199392.pdf?1607024217=) ·
[Mario Wiki: Mario Kart 8 items](https://www.mariowiki.com/Mario_Kart_8_item_probability_distributions) ·
[Game Developer: the blue shell](https://www.gamedeveloper.com/design/-sometimes-life-isn-t-fair-i-mario-kart-i-director-defends-blue-shell-game-design) ·
[Nintendo Everything: Mario Party 10](https://nintendoeverything.com/mario-party-10-devs-on-the-difficulty-of-ensuring-balanced-gameplay/) ·
[Game Developer: Ultimate Chicken Horse](https://www.gamedeveloper.com/business/don-t-fear-game-design-change-) ·
[Pulsipher: multiplayer design problems](http://pulsiphergamedesign.blogspot.com/2007/11/design-problems-to-watch-for-in-multi.html) ·
[Game Developer: TowerFall](https://www.gamedeveloper.com/design/the-magic-of-i-towerfall-i-depth-simplicity-community) ·
[Game Developer: Killer Queen](https://www.gamedeveloper.com/design/killer-queen-is-an-effortlessly-scalable-esport) ·
[Game Developer: Overcooked](https://www.gamedeveloper.com/design/game-design-deep-dive-building-truly-cooperative-play-in-i-overcooked-i-) ·
[Game Developer: Creature in the Well](https://www.gamedeveloper.com/design/blending-i-zelda-i-with-pinball-mechanics-in-i-creature-in-the-well-i-) ·
[Messhof: Nidhogg](https://www.messhof.com/nidhogg) ·
[Medium: Beau Blyth on Samurai Gunn](https://medium.com/subpixelfilms-com/big-stakes-and-small-details-beau-blyth-on-samurai-gunn-hyper-light-drifter-and-the-joys-and-7c6f51cbb8fa) ·
[Douglas Wilson's thesis](https://researcher.itu.dk/ws/files/109063787/Thesis_received_120927_Designing_for_the_Pleasures_of_Disputation_v3.pdf) ·
[Johann Sebastian Joust](http://www.jsjoust.com/) ·
[XEODesign: Why we play games](http://www.xeodesign.com/whyweplaygames/xeodesign_whyweplaygames.pdf) ·
[MDA](https://users.cs.northwestern.edu/~hunicke/pubs/MDA.pdf) ·
[Raph Koster: balancing novices and experts](https://www.raphkoster.com/2014/02/06/balancing-novices-and-experts/) ·
[Wikipedia: Metroid Prime Pinball](https://en.wikipedia.org/wiki/Metroid_Prime_Pinball) ·
[GitHub: FlipperFrenzyFour](https://github.com/grummpy/FlipperFrenzyFour)
