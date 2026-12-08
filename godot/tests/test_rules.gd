extends TestCase
## Scoring and match rules.


func test_neutral_ball_scores_nothing() -> void:
	var r := MatchRules.new()
	check(r.score_feature(&"pop", 0) == 0, "neutral pop")
	check(r.score_feature(&"pop", 2) == 100, "controlled pop")
	check(r.scores[2] == 100, "pop credited to the controller")


func test_drain_penalty_and_attack_bonus() -> void:
	var r := MatchRules.new()
	r.drain(3, 1, true)
	check(r.scores[3] == -1000, "defender penalty")
	check(r.scores[1] == 2000, "attacker bonus")
	r.drain(3, 3, true)
	check(r.scores[3] == -2000, "own drain costs the defender only")
	r.drain(4, 2, false)
	check(r.scores[2] == 0, "no bonus without a qualifying flipper shot")
	check(r.drains[3] == 2 and r.drains[4] == 1, "drain counts")


func test_practice_has_no_penalties_or_clock() -> void:
	var r := MatchRules.new(MatchRules.Mode.PRACTICE)
	r.drain(1, 2, true)
	check(r.scores[1] == 0 and r.scores[2] == 0, "practice drains do not score")
	check(r.drains[1] == 1, "practice still counts drains")
	check(not r.tick(10000.0), "practice never ends on time")


func test_match_ends_at_three_minutes_and_freezes() -> void:
	var r := MatchRules.new()
	check(not r.tick(179.9), "still running before 180 s")
	check(r.tick(0.2), "ends at 180 s")
	check(r.score_feature(&"bank", 1) == 0, "no scoring after the end")
	check(r.time_left() == 0.0, "no time left")


func test_shared_win_on_a_tie() -> void:
	var r := MatchRules.new()
	r.score_feature(&"bank", 1)
	r.score_feature(&"bank", 4)
	var w := r.winners()
	check(w.size() == 2 and w.has(1) and w.has(4), "tie between 1 and 4: %s" % [w])


func test_timings_follow_the_plan() -> void:
	near(Game.RETURN_DELAY, 2.0, 0.0, "drained balls return after two seconds (PLAN.md 2.6)")
	near(DropTargetBank.RESET_DELAY, 0.75, 0.0, "banks reset after 750 ms (PLAN.md 2.5)")
	near(PopBumper.COOLDOWN, 0.1, 0.0, "pop bumpers have a 100 ms coil interval (PLAN.md 2.4)")
	near(Game.STUCK_TIME, 5.0, 0.0, "ball search starts after five seconds (PLAN.md 2.6)")
