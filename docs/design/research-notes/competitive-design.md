# Design theory for engaging local four-player competition

Scope: principles for simultaneous couch competition, then concrete applications to Quadricochet's shared-table, physics-only, four-player pinball design. URLs below are sources opened during research. Memory-only claims are marked `[unsourced]`.

## 1. Key principles

### 1. Feedback loops are the throttle and brake of competitive drama

Marc LeBlanc's 1999 GDC model treats a game as a control system: measure state, compare it with a target, then act on the game. Negative feedback stabilizes; positive feedback snowballs. Salen and Zimmerman's _Rules of Play_, chapter 18, illustrates this with two basketball variants. In negative-feedback basketball, a trailing team receives extra players, driving the score difference toward zero and producing close games. In positive-feedback basketball, the leading team receives extra players, producing runaway victories. The important design lesson is not "negative good, positive bad." Negative feedback sustains uncertainty; positive feedback creates acceleration, collapse, and endings. A good contest usually needs both, at different timescales.

Salen and Zimmerman also warn that feedback can remove agency. If players perceive the game itself as reversing their accomplishments, they may feel cheated even when the match remains mathematically close. Feedback must preserve the feeling that actions matter. Source: <https://attachments.are.na/9758246/edcf27925b28839279faa7493e199392.pdf?1607024217=>. The same chapter ties this to meaningful play: if a player falls so far behind or ahead that the outcome is foregone, decisions stop mattering because uncertainty is gone.

### 2. Catch-up works best when it is visible, bounded, and converted into play

Mario Kart's item system is not a crude "last place wins" switch. In _Mario Kart 8_, item probabilities are keyed by distance from the leader. The published table rows use distance bands such as 400, 1000, 2000, 3300, 5500, 8000, 13000, and 26000 units, with each probability encoded as twice a percentage. Powerful recovery items become more probable only at large deficits. Source: <https://www.mariowiki.com/Mario_Kart_8_item_probability_distributions>.

The blue shell is the emotionally legible extreme of this design: it attacks the leader, everyone understands it, and it creates a table-wide event. In a _Game Developer_ interview, director Kosuke Yabuki says that without it the game feels as if something is missing, while Hideki Konno emphasizes that item distribution is balanced rather than pure luck. Source: <https://www.gamedeveloper.com/design/-sometimes-life-isn-t-fair-i-mario-kart-i-director-defends-blue-shell-game-design>. The principle: players tolerate a harsh catch-up event when they can see it coming, understand the rule, and sometimes counter or exploit it. Hidden score manipulation feels cheap; an announced physical event feels like part of the contest.

Mario Party's developers make the same point from the casual end. Nd Cube director Shuichiro Nishiya says they added ways to help lagging players so "the outcome of the game is up for grabs right until the very end," while producer Jumpei Horita stresses that the dice themselves are pure luck. Source: <https://nintendoeverything.com/mario-party-10-devs-on-the-difficulty-of-ensuring-balanced-gameplay/>. Randomness can keep hope alive, but players should know which parts are random and which parts reward skill.

### 3. Short rounds need immediate stakes; long matches need arcs

One-hit-kill games create meaning quickly. Beau Blyth says _Samurai Gunn_ grew from a "one-hit-death principle" because high stakes force every action to be meaningful. He also used jump and landing flashes to communicate state changes, and cinematic streaks on kills to give other players a moment to reorient. Source: <https://medium.com/subpixelfilms-com/big-stakes-and-small-details-beau-blyth-on-samurai-gunn-hyper-light-drifter-and-the-joys-and-7c6f51cbb8fa>.

_Nidhogg_ generalizes the idea into a territorial tug-of-war. There are no health bars, score, or timer in its core exchange: kill the opponent, gain right-of-way, run toward your end zone, and expect the victim to respawn in front of you. Messhof's own description emphasizes fleeting advantage and in-real-life yelling. Source: <https://www.messhof.com/nidhogg>. The useful pattern is alternating local victories with global position. A kill is not itself victory; it creates a brief opportunity whose value depends on how much ground is converted before the counterattack.

Rocket League supplies the endpoint: official RLCS rules define a game as ending when the timer reaches zero or overtime is resolved by the first goal scored. Source: <https://kcgb5f9l.media.zestyio.com/Rocket-League-Championship-Series-2024-Season-Official-Rules--1-.pdf>. Sudden death is powerful because it collapses the possibility space to one event, but it should be reserved for genuine deadlock; applying it to every close score would devalue the preceding match.

_Duck Game_ compresses the same idea into a series rather than one continuous contest. Landon Podbielski says he wanted it quick and accessible: one-shot deaths, rounds around 30 seconds, roughly 50 weapons that work immediately when picked up, and a repeated "just one more round" rhythm. Source: <https://gamecritics.com/john-vanderhoef/an-interview-with-duck-game-developer-landon-podbielski/>. The lesson for a three-minute game is not to fragment it into rounds, but to create many small, complete dramatic beats inside the larger match.

### 4. Depth should be discoverable in layers, not dumped as a tutorial

Matt Thorson describes _TowerFall_'s depth as hidden and layered. The dodge first helps movement, then becomes an arrow catch or parry, then dodge-cancelling enables expressive movement. He designed for a group of friends discovering techniques one at a time, ideally taught by one another. He also says he changed physics and added trails and particles in _Dark World_ because high-level play had become too fast for spectators to follow. Source: <https://www.gamedeveloper.com/design/the-magic-of-i-towerfall-i-depth-simplicity-community>.

_Windjammers 2_ shows the importance of preserving microbehavior while adding depth. Dotemu reverse-engineered the original game so every movement, disc direction, angle, and even disc speed matched before adding only a few iterated mechanics; creative director Stéphane Perez says the invisible micro-features were what made it true _Windjammers_ rather than simple _Pong_. Source: <https://www.siliconera.com/windjammers-2-interview-dotemus-stephane-perez-on-making-a-faithful-sequel/>. For a physics game, feel is part of the rules.

The principle is especially relevant to pinball. Novices should survive and score by flipping reactively. Intermediate players should learn aiming, control, and risk. Experts should discover advanced interactions: dead flips, post passes, banked cross-table attacks, controlled multiball separation, and deliberate feeding of dangerous balls to opponents. None of that should be required knowledge on the first match.

### 5. Local multiplayer is a social performance, not merely simultaneous input

Douglas Wilson's thesis argues that intentionally open-ended or incomplete games can encourage negotiation, improvisation, physical comedy, and spectatorship. He describes _Johann Sebastian Joust_ as a highly physical dueling game whose system is intentionally open-ended so players negotiate rules and improvise new ones. His larger claim is that games can act as social alibis: culturally accepted excuses to act out, perform, and play the fool. Source: <https://researcher.itu.dk/ws/files/109063787/Thesis_received_120927_Designing_for_the_Pleasures_of_Disputation_v3.pdf>.

_Johann Sebastian Joust_ makes the mechanism concrete: the goal is to be last remaining; slow music makes controllers very sensitive, fast music relaxes the threshold and creates a window to dash at opponents; moving beyond the threshold eliminates you. Source: <http://www.jsjoust.com/>. The game is watchable because the audience reads bodies, timing, intention, and betrayal without parsing a complex screen. Couch games should create moments where players look up from the screen and at one another.

The practical couch constraint matters too. Bennett Foddy says the platform for couch multiplayer is players who have more than one controller, and contrasts local immediacy with online multiplayer's ordering and latency problems. Source: <https://www.gamedeveloper.com/design/the-challenges-and-rewards-of-designing-local-multiplayer-games>. Quadricochet's four-controllers-on-one-Deck premise is therefore not a limitation to apologize for; it is precisely the social form the design should exploit.

### 6. Interaction must be consequential, but not so consequential that it destroys agency

Direct conflict creates revenge, fear, laughter, and table talk. Indirect conflict creates racing and parallel optimization. Lewis Pulsipher's multiplayer analysis shows why pure racing avoids some social failure modes: in a race it is hard for a hopeless player to affect the leader, reducing kingmaking. But he also identifies the cost of direct multiplayer conflict: when the leader is visible and easy to attack, everyone gangs up; players may sandbag in second place; and a hopeless player may decide which rival wins. Source: <http://pulsiphergamedesign.blogspot.com/2007/11/design-problems-to-watch-for-in-multi.html>.

Thus the design problem is not "add interaction" but "tune interaction bandwidth." Players need enough ability to affect one another that revenge and defense matter, but not enough that a trailing player becomes a kingmaker or that the leader becomes a mandatory target. In a four-player free-for-all, spreading influence across multiple opponents also dilutes any single grudge.

### 7. Multiple objectives and fluid roles let players choose an achievable contribution

Killer Queen combines simple moment-to-moment controls with three victory conditions: economic berries, military queen kills, and the snail tug-of-war. Its workers can become soldiers, ride the snail, or gather resources, so newcomers can choose simpler jobs while experts coordinate the whole system. A design analysis emphasizes that roles are fluid and ordered by complexity rather than importance. Source: <https://www.gamedeveloper.com/design/killer-queen-is-an-effortlessly-scalable-esport>. The designers describe the game as an expansion of playground spectacle into greater depth, while keeping moment-to-moment interaction simple and intuitive. Source: <https://www.gamedeveloper.com/design/road-to-the-igf-joshua-debonis-and-nikita-mikros-i-killer-queen-i->.

Overcooked offers the cooperative counterpart: cooperation became rote when players settled into fixed jobs. The designers fixed it by creating more actions than players, adding delays that forced multitasking, and introducing disruptions that changed layouts mid-round. Players had to keep communicating because roles could not remain static. Source: <https://www.gamedeveloper.com/design/game-design-deep-dive-building-truly-cooperative-play-in-i-overcooked-i->.

### 8. Escalation creates memories; predictability creates mastery

_Lethal League_ uses a deliberately simple escalating object: hitting the ball increases its speed, and smashing doubles the current speed. At high speed, hitlag gives both sides time to read and prepare. Bunting sacrifices pressure for control. A technical guide gives the implementation vocabulary: basic attacks increase speed by one step, aerial power attacks double speed, hitlag scales with speed, and parry consumes meter. Source: <https://steamcommunity.com/sharedfiles/filedetails/?id=307010458>. The principle is exponential danger with legible cause and counterplay.

Gang Beasts demonstrates environmental escalation. Boneloaf wanted stages to deteriorate rather than rely on an arbitrary timer: an elevator malfunctions and falls; a truck might veer into a billboard; hazards increase the chance that even skilled players are upset. Source: <https://mcvuk.com/business-news/when-we-first-started-we-didnt-really-know-what-we-were-doing-how-gang-beasts-became-an-international-success/>. Escalation should feel like the arena becoming more dangerous, not like the referee randomly choosing a winner.

### 9. Fun is mastery plus social emotion

Raph Koster's theory is that games teach underlying patterns; players enjoy mastering them and lose interest when the pattern is fully understood. Source: <https://www.gamedeveloper.com/design/book-excerpt-a-theory-of-game-design---what-games-aren-t>. His practical novice/expert article lists many interventions: pre-match handicaps, in-play handicaps, better powerups for losers, penalties for winners, randomness, resetting or time-bounding rankings, and multiple orthogonal goals. Source: <https://www.raphkoster.com/2014/02/06/balancing-novices-and-experts/>.

Nicole Lazzaro separates Hard Fun, the frustration-to-fiero cycle of challenge and mastery, from People Fun, the social emotions of competition, cooperation, performance, schadenfreude, and spectatorship. Source: <http://www.xeodesign.com/whyweplaygames/xeodesign_whyweplaygames.pdf>. MDA frames the same relationship formally: mechanics produce dynamics, dynamics produce aesthetics such as competition, fellowship, expression, discovery, and sensation. Source: <https://users.cs.northwestern.edu/~hunicke/pubs/MDA.pdf>. Jesse Schell's elemental tetrad similarly asks whether mechanics, story, aesthetics, and technology reinforce one another; a lens collection based on that framework is available at <https://www.cs.vu.nl/~eliens/create/collect-lens.pdf>. For Quadricochet, the core aesthetic should not be merely "score more points." It should be close control, readable danger, revenge, spectacle, and last-second uncertainty.

## 2. Mechanics worth borrowing

1. **Distance-ranked assistance table.** Maintain continuous standings, map the deficit into bands, and change only visible, physically justified opportunities. Example implementation: `gap = leaderScore - playerScore`; bands at 0, 1500, 3000, 5000; each band lights additional kickback inserts or shortens one adventure prerequisite. This mirrors Mario Kart's distance bands without copying items that cannot exist in pinball.

2. **Announced leader attack.** When a player becomes leader by at least 2000, raise a physical center ramp diverter or open a cross-table gate that makes attacks on that player easier for eight seconds. Flash the leader's corner lamps. This is a pinball-machine blue shell: legible, bounded, and mechanically real.

3. **Tug-of-war conversion.** Treat successful attacks as creating a temporary opportunity rather than victory directly, as in Nidhogg. Example: forcing a drain awards points, but also opens the attacker's rosette gate for five seconds. If the attacker converts a cross-table ramp during that window, the payoff doubles. The victim can "respawn in front" by hitting a target that closes the gate early.

4. **Escalating speed with counterplay.** Do not change gravity or ball physics per player. Instead, increase mechanical energy sources over the match: pop bumper coils move to high power, spinners remain open longer, center kickers fire harder, and additional locked balls release. Each change is embodied in a solenoid, gate, or post. Counterplay is control: catching, dead-flipping, shooting away, or locking balls.

5. **Hitlag-equivalent readability.** Do not pause the shared simulation; four players are live. Instead, add presentation-only impact framing for 150-300 ms: lamp flash, color streak, knock, and large corner flash when a bounty or jackpot occurs. Samurai Gunn's kill streaks are the model: communicate state change without hiding the game.

6. **Autobalance as equipment, not score theft.** _TowerFall_'s exact default autobalance is described in secondary community material as fewer starting arrows for leaders and a shield for players three or more points behind `[unsourced]`. Borrow the shape only: trailing players receive lit physical saves; leaders are not directly handicapped or denied control.

7. **Comeback scoring with a cap.** Ultimate Chicken Horse redesigned scoring because the old system meant an ahead player only had to keep finishing; the last-place player had no way to catch up. The redesign awarded more points for first place and trap kills, plus a comeback bonus after sustained failure. Source: <https://www.gamedeveloper.com/business/don-t-fear-game-design-change->. Implementation shape: comeback value exists only when a player both trails by a threshold and has scored below a minimum for 30 seconds; it triggers once per match and then re-arms only after another drought.

8. **Overtime only for deadlock.** If two or more players are exactly tied at time zero, enter sudden death: first scoring event wins. If not tied, never overwrite the leader. Rocket League's golden-goal overtime is the model.

9. **Round segmentation.** A three-minute match can contain three legible phases: 0:00-1:00 normal coils and one ball per player; 1:00-2:00 center cross-gates open and first lock multiball becomes available; 2:00-3:00 bumper power increases and unclaimed locked balls auto-release. This is Gang Beasts escalation translated into mechanical pinball states.

10. **Fluid team roles.** In 2v2, do not create wizard-like powers. Let partners choose complementary physical objectives: one player locks and transfers balls while the other attacks ramps or defends drains. Allow a teammate to hit a lit transfer lane that kicks a locked ball into the partner's shooter lane. Roles remain optional and reversible, following Killer Queen.

11. **More affordances than attention.** Following Overcooked, there should generally be more valuable shots than a player can cover. A player cannot simultaneously defend both outlanes, shoot the adventure step, watch an incoming cross-table ball, and cash a timed rosette gate. Choosing what to neglect creates drama without scripted chaos.

12. **Open-ended table talk affordances.** Joust pinball already demonstrates shared-head-to-head hardware: Williams's 1983 _Joust_ was a two-player head-to-head pinball machine, with players controlling only their side, spinner gates between sides, scoring incentives to keep balls on one's own side, and 30 seconds of unlimited multiball after normal balls drained. Source: <https://www.pinwiki.com/wiki/index.php/Joust>. Quadricochet can extend this vocabulary to four corners: gates, shared spinners, opposing targets, and timed multiball are historically plausible.

13. **Physical save equipment.** Kickbacks, up-posts, ball savers, gate diverters, magnets, lock saucers, captive balls, and upkickers are the full catch-up inventory. A magnet must visibly grab and release a ball and must affect any ball entering it, not only a selected victim. No invisible steering.

14. **Comeback through reversible state, not permanent damage.** A trailing player should get more chances to create a swing: lit kickback, easier adventure step, temporary gate access. Avoid giving them direct power to destroy another player's score. That keeps kingmaking low because a loser cannot simply donate victory to a chosen rival.

15. **Mechanical final-thirty-seconds climax.** At 2:30, open every cross-gate and begin a visible countdown lamp chase. Do not multiply all points invisibly. If a jackpot is already lit, its value can double because that is an explicit insert state. The table becomes more dangerous and opportunity-rich, so the final score can swing through play rather than through arithmetic.

## 3. Anti-patterns and failure modes

- **Runaway leader with no counter-state.** Ultimate Chicken Horse's original scoring demonstrates the failure: once ahead, merely repeating the basic success condition preserved victory. Players behind lose hope before the game ends.
- **Unbounded positive feedback.** Positive feedback is useful for ending a match but fatal if active throughout. Powerstone-style devastating combos are tolerable only because they are bounded, as Salen and Zimmerman note; unbounded snowballs remove agency.
- **Invisible rubber-banding.** If physics, flipper strength, drain probability, or score multipliers secretly change, attentive players eventually detect it. The result feels like a rigged referee rather than a dramatic table.
- **Leader-bashing.** If everyone can always attack the clear leader, second place becomes the safest strategic position. Sandbagging follows. Attacks must be distributed, timed, costly, or mechanically constrained.
- **Kingmaking.** A hopeless player must not be able to decide which of two rivals wins at negligible cost. Keep attack payoffs smaller than self-improvement payoffs, require positional commitment, and avoid winner-take-all end conditions.
- **Permanent elimination or downtime.** In a three-minute simultaneous match, even 15 seconds with no meaningful input is huge. Drains should cost points and create a revenge opportunity, not bench the player.
- **Multiplayer solitaire.** Four independent pinball games projected onto one table is not enough. If balls rarely cross territory and opponents cannot affect one's objectives, players correctly conclude that interaction is decoration.
- **Random final reversal unrelated to play.** Mario Party-style surprise awards can preserve hope but can also make skill feel irrelevant. The Mario Party developers themselves distinguish pure luck from turnaround opportunities in minigames; do not blur that line.
- **Rote stationary roles.** Overcooked's lesson applies to 2v2: if one partner always defends and the other always attacks, communication disappears. Layout changes, timed gates, and multiball should force reassessment.
- **Unreadable state.** Fast balls, four scores, mode timers, bounty attribution, multiball ownership, and final countdowns cannot all compete equally for attention at 1280x800. If spectators cannot tell who is winning, leader-bashing and dramatic tension both weaken.
- **Complexity before control.** If novices cannot reliably aim a flipper, advanced interactive machinery is noise. The base pinball loop must first offer control, flow, saves, and clear cause/effect.
- **Escalation without counterplay.** Faster bumpers and more balls are exciting only if players can catch, clear, lock, or send them away. Pure chaos produces laughter once and frustration thereafter.

## 4. Implications for Quadricochet

1. **Build the standalone pinball loop before more interaction.** Tune each lower playfield around control: predictable flipper angles, catchable ramp returns, meaningful nudge, visible lane guides, slings that are dangerous but escapable, and outlanes with at least one save path. A boring solo table will not become interesting merely because three other people are present.

2. **Use one shared ball economy, not four sealed economies.** Balls should be tagged by last-flipper attribution, not owned forever. Any player may play any ball that enters their territory; drain bounty uses the last real flipper contact. This is both physically coherent and the simplest route to meaningful interaction.

3. **Make attribution impossible to miss.** Tint the last 0.4 seconds of a ball's motion trail and flash the rim of the responsible flipper. Keep colors constant per seat for the whole session. Add a small event line such as `RED flip -> BLUE drain +2000`. This is presentation, not physics.

4. **Create deliberate cross-table shots.** Put at least two shots per seat that intentionally send balls toward a chosen opponent: a banked side ramp and a center rosette lane. The rosette should use visible rotating gates or diverters; the selected exit is indicated by inserts before the shot. Avoid accidental chaos as the only interaction.

5. **Give every attack a cost or exposure.** A cross-table attack should require shooting away from local defense or abandoning a scoring lane. For example, the rosette gate remains open for five seconds after use, allowing the victim to counterattack through the same aperture. Interaction becomes a duel rather than free griefing.

6. **Implement bounded physical catch-up.** If a player trails the leader by 1500 points, light one outlane kickback for 12 seconds or one use. At a 3000-point deficit, light both. At 5000, reduce that player's current adventure step requirement by one shot. All states are lit inserts, announced by sound, and mechanically embodied. Never alter flipper strength, gravity, drain physics, or score arithmetic.

7. **Use leader pressure sparingly.** When the leader is ahead by 2500 or more, light a leader-bounty insert: the next successful drain bounty against them pays an extra 1000, once per 30 seconds. This creates a blue-shell-like target but caps leader-bashing. The bonus rotates off if no one converts it within 12 seconds.

8. **Prevent kingmaking structurally.** Keep self-scoring jackpots at 3000-4000 and drain bounties at 2000, so attacking is strong but not automatically superior to playing well. Require positional commitment for attacks. Do not let one player repeatedly drain a chosen opponent without the ball first passing through shared territory and being re-attributed.

9. **Make the center rosette the social heart.** It should visibly rotate or index among four exits. Hitting a three-target bank steps it clockwise; hitting a rare center shot steps it counterclockwise. Players can therefore plan, shout, bluff, and steal exits. This creates Wilson-style social performance using real machine state.

10. **Turn multiball into contested territory.** Locking two balls in a seat's saucer lights a release shot. On release, one ball returns locally and one is upkicked through the center toward an opponent selected by the rosette. Multiball thus increases both scoring opportunity and defensive danger. Cap simultaneous balls at a level the Deck simulation handles deterministically, and test at 60 Hz.

11. **Design a three-phase three-minute arc.** Phase one establishes control and adventures. At 1:00, cross-gates open and the first multiball release becomes available. At 2:00, bumper coils step up, rosette indexing accelerates, and unreleased locked balls auto-release. Players must know the schedule; insert lamps and a mechanical announcement teach it.

12. **Create a final-30-second physical climax.** At 2:30, all cross-gates open and already-lit jackpots double. Do not double ordinary switch scores. This rewards preparation: players who built a jackpot enter the climax with a meaningful weapon, while trailers still have more balls and gates to work with.

13. **Use sudden death only on exact ties.** If the scoreboard is tied at 3:00, normal scoring continues but the first new point wins. Add a loud overtime bell and center lamp sweep. Do not use sudden death merely because the match is close; a 500-point gap should be resolved through play under the normal rules.

14. **Add explicit rivalry memory without grudge automation.** Track mutual drain bounties during the match. After RED causes BLUE's second drain, label that pair `RIVALRY` in the event feed and light both players' cross-gates toward each other for ten seconds. The reward is reciprocal opportunity, not a one-sided punishment. This produces revenge and table talk while limiting bullying.

15. **Make spectators and other players read state changes instantly.** Use Samurai Gunn's lesson: on a bounty or jackpot, flash large corner-colored bars, play a mechanical knocker, and freeze only the UI badge animation, never physics. Keep the four score strips at the corners in fixed positions; add rank chevrons and a center leaderboard only when a major event occurs.

16. **Layer skill discovery.** Include a practice mode with progressive drills: catch and aim, lane combos, cross-table attack, controlled multiball, then revenge defense. In normal matches, do not explain every rule at once. Reveal a short lamp/insert hint the first time a state becomes available, following TowerFall's layered-discovery philosophy.

17. **Add a 2v2 mode through shared physical objectives.** Adjacent partners share score but retain separate drains. Hitting your partner's lit transfer lane sends one locked ball to their shooter lane. Team jackpots require one partner to lock a ball and the other to complete a ramp. Because both roles are exposed and reversible, teams must communicate rather than settle into permanent jobs.

18. **Measure interaction, not just balance.** During playtests record: cross-territory ball entries per minute, drain bounties, counterattacks within ten seconds, kickback saves, adventure completions, score gaps at 1:00/2:00/2:30, and number of players still within one jackpot of first at 2:30. Targets for tuning: at least six meaningful cross-table events per match; fewer than 25% of matches decided before 2:30; at least two players within one jackpot at 2:30 in most evenly skilled games; no player without ball contact for more than five seconds except while plunging.

19. **Use period-authentic presentation as a readability system.** Represent state through incandescent lamp chases, chimes, bells, solenoid knocks, score reels or early alphanumeric displays, screen-printed insert arrows, chrome rails, and red rubber flashes. Avoid modern holographic arrows, purple energy trails, and floating explanatory cards. Video-game-only clarity aids should look like plausible machine behavior: color-coded ball glints, insert reflections, brief lamp strobes, and corner score housings.

The central recommendation is directional: Quadricochet should stop treating multiplayer interaction as extra scoring spice. The table itself should be a contested physical system, with visible gates, locks, diverters, saves, and exits creating attack, defense, revenge, and comeback arcs. Preserve real pinball causality, but make every important causal state loud enough for four players and spectators to understand while it is happening.
