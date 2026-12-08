extends TestCase


func test_varied_shots_earn_repeatable_jackpots() -> void:
	var rules := MatchRules.new(MatchRules.Mode.SCORE_ATTACK)
	check(rules.score_feature(&"pop", 0) == 0 and rules.jackpot_progress.is_empty(), "neutral shots do not advance goals")
	for i in 4:
		rules.score_feature(&"pop", 1)
	for i in 3:
		rules.score_feature(&"spinner", 1)
	check(rules.jackpot_progress[&"pop"] == 3 and rules.jackpots == 0, "repeating completed goals still scores but cannot complete another goal")
	rules.score_feature(&"ramp", 1)
	check(rules.jackpots == 1 and rules.jackpot_progress.is_empty(), "three different goals pay and reset")
	check(rules.scores[1] == 1450 + MatchRules.JACKPOT_POINTS, "ordinary shot points and jackpot both count")
	for i in 2:
		rules.score_feature(&"target", 1)
	for i in 3:
		rules.score_feature(&"pop", 1)
	rules.score_feature(&"ramp", 1)
	check(rules.jackpots == 2 and rules.ledger.back()["reason"] == &"jackpot", "a different combination earns the next jackpot")


func test_competitive_play_has_no_jackpots() -> void:
	var rules := MatchRules.new()
	for kind in MatchRules.JACKPOT_GOALS:
		for i in MatchRules.JACKPOT_GOALS[kind]:
			rules.score_feature(kind, 2)
	check(rules.jackpots == 0 and rules.jackpot_progress.is_empty(), "the competitive score table is unchanged")


func test_score_attack_launches_and_recovers_two_balls_for_one_seat() -> void:
	build_world()
	game.seat_input.assign(3, SeatInput.Kind.KEYS, 3)
	game.start_score_attack(3)
	check(game.balls.size() == 1 and game._returning.size() == 1, "the next ball waits off the channel")
	await step(Game.COUNTDOWN + 0.25)
	check(game.rules.elapsed > 0.0, "the automatic opening launch starts the clock")
	await step(2.25)
	check(game.balls.size() == 2 and game._returning.is_empty(), "both physical balls have been served")
	if game.balls.size() != 2:
		return
	var ball := game.balls[0]
	ball.global_position = TableGeometry.local_point(1, -0.02, 0.0, -0.08)
	var score: int = game.rules.scores[3]
	game._watch_drains()
	check(game.rules.drains[1] == 1 and game.rules.scores[3] == score, "any corner drain stays penalty-free")
	check(game.balls.size() == 1 and game._returning.size() == 1, "the drained ball rejoins the queue once")
	await step(Game.SCORE_ATTACK_RETURN_DELAY + 0.25)
	check(game._ball_waiting(3), "the ball comes back at the active seat")


func test_finishing_and_retrying_score_attack_resets_the_table() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.start_score_attack(1)
	await step(Game.COUNTDOWN + 0.2)
	var ball := game.balls[0]
	table.banks[1].target_hit(0, ball)
	table.spun.emit(1, 1, ball.global_position)
	check(game.rules.jackpot_progress.get(&"target") == 1 and game.rules.jackpot_progress.get(&"spinner") == 1,
		"actual table signals credit the goal display")
	game.pause()
	var elapsed := game.rules.elapsed
	await step(0.1)
	near(game.rules.elapsed, elapsed, 0.0, "the clock stops during pause")
	game.resume()
	await step(Game.COUNTDOWN + 0.1)
	game.rules.elapsed = MatchRules.SCORE_ATTACK_SECONDS - 0.01
	await step(0.05)
	check(game.state == Game.State.RESULTS and game.rules.finished, "the timer ends the game")
	var final_score: int = game.rules.scores[1]
	table.spun.emit(1, 1, Vector3.ZERO)
	check(game.score_attack_best == final_score and game.new_score_attack_best and game.rules.scores[1] == final_score,
		"the result stores the score and ignores later feature events")
	game.rematch()
	check(game.state == Game.State.COUNTDOWN and game.solo_seat == 1, "retry keeps the same mode and seat")
	check(game.rules.jackpot_progress.is_empty() and table.banks[1].down_count() == 0, "retry resets shot goals and drop targets")
	check(game.rules.scores[1] == 0 and game.score_attack_best == final_score, "retry starts scoring from zero and keeps the record")


func test_a_joined_pad_can_retry_if_the_solo_pad_disconnects_at_results() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.PAD, 7)
	game.seat_input.assign(2, SeatInput.Kind.PAD, 8)
	game.start_score_attack(1)
	game._finish()
	game._on_joy_connection_changed(7, false)
	var front := Front.new()
	front.game = game
	front._pad_button(8, JOY_BUTTON_A)
	front.free()
	check(game.state == Game.State.COUNTDOWN and game.solo_seat == 2, "Play again starts at the remaining pad's corner")
	check(game.seat_input.seat_of_pad(8) == 2, "the remaining pad keeps its seat")
