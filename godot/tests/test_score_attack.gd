extends TestCase

var SALVAGE := TableRules.midnight_salvage()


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
	for kind in SALVAGE.jackpot_goals:
		for i in SALVAGE.jackpot_goals[kind]:
			rules.score_feature(kind, 2)
	check(rules.jackpots == 0 and rules.jackpot_progress.is_empty(), "the competitive score table is unchanged")


func test_score_attack_launches_and_recovers_two_balls_for_one_seat() -> void:
	build_world()
	game.seat_input.assign(3, SeatInput.Kind.KEYS, 3)
	game.start_score_attack(3)
	check(game.balls.size() == 1 and game._returning.size() == 1, "the next ball waits off the channel")
	await step(Game.COUNTDOWN + 0.25)
	check(game.rules.elapsed > 0.0, "the automatic opening launch starts the clock")
	# Wait for the second serve rather than sampling at a fixed time: by
	# then the first ball is in open play and may already have drained.
	var served := false
	for i in int(2.25 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if game.balls.size() == 2 and game._returning.is_empty():
			served = true
			break
	check(served, "both physical balls have been served")
	if not served:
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
	await step(DropTargetBank.FALL_DELAY + 0.01)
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


func test_hurry_ups_pay_once_per_window_for_the_called_device() -> void:
	var rules := MatchRules.new(MatchRules.Mode.SCORE_ATTACK)
	for i in SALVAGE.hurry_shots.size():
		var kind: StringName = SALVAGE.hurry_shots[i]
		var start := MatchRules.HURRY_FIRST + i * MatchRules.HURRY_INTERVAL
		rules.elapsed = start - 0.01
		check(rules.hurry_shot() == &"" and rules.hurry_value() == 0, "dark before the call")
		rules.tick(0.01)
		check(rules.hurry_shot() == kind and rules.hurry_value() == 1500, "new shot starts at full value")
		rules.score_feature(kind, 0)
		rules.score_feature(&"sling", 3)
		check(rules.hurry_collections == i, "neutral and uncalled features cannot collect")
		rules.tick(4.2)
		rules.score_feature(kind, 3)
		var reward: Dictionary = rules.ledger.back()
		check(reward == {"seat": 3, "points": 1100, "reason": &"hurry_up"}, "called shot pays its current value")
		rules.score_feature(kind, 3)
		check(rules.hurry_shot() == &"" and rules.hurry_collections == i + 1, "a second hit only earns base points")
	rules.tick(90.0)
	check(rules.finished and rules.hurry_value() == 0, "results offer no bonus")


func test_hurry_ups_expire_and_leave_other_modes_alone() -> void:
	for mode in [MatchRules.Mode.PRACTICE, MatchRules.Mode.COMPETITIVE, MatchRules.Mode.SCORE_ATTACK]:
		var rules := MatchRules.new(mode)
		rules.tick(MatchRules.HURRY_FIRST + MatchRules.HURRY_WINDOW - 0.25)
		check(rules.hurry_value() == (100 if mode == MatchRules.Mode.SCORE_ATTACK else 0), "only solo attack has a last chance")
		rules.tick(0.25)
		rules.score_feature(&"pop", 1)
		check(rules.scores[1] == 100 and rules.hurry_collections == 0, "the closing boundary pays ordinary points")


func test_called_shot_reaches_the_score_signal_and_survives_pause() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.start_score_attack(1)
	await step(Game.COUNTDOWN + 0.1)
	game.rules.elapsed = MatchRules.HURRY_FIRST + 21.0
	var value := game.rules.hurry_value()
	game.pause()
	await step(0.25)
	check(game.rules.hurry_value() == value, "pause freezes the called shot")
	game.resume()
	await step(Game.COUNTDOWN + 0.1)
	var reasons: Array[StringName] = []
	game.scored.connect(func(_seat: int, _points: int, reason: StringName, _at: Vector3) -> void:
		reasons.append(reason))
	table.banks[1].target_hit(0, game.balls[0])
	await step(DropTargetBank.FALL_DELAY + 0.01)
	# Balls in play may score other features while the hit resolves.
	var awards := reasons.filter(func(r: StringName) -> bool: return r in [&"target", &"hurry_up"])
	check(awards == [&"target", &"hurry_up"], "the physical target switch delivers both awards to the cabinet (%s)" % [reasons])
	game.rematch()
	check(game.rules.hurry_collections == 0 and game.rules.hurry_shot() == &"", "a retry relights all four opportunities")


class SoloInput extends SeatInput:
	func actions(seat: int) -> Dictionary:
		return {"left": seat == 3, "right": false, "launch": true}


func test_one_player_can_return_a_shot_from_any_corner() -> void:
	build_world()
	game.seat_input = SoloInput.new()
	game.seat_input.assign(3, SeatInput.Kind.KEYS, 3)
	game.start_score_attack(3)
	game._drive_seats(0.01, false)
	for seat in TableGeometry.SEATS:
		var pair: Dictionary = table.flippers[seat]
		check(pair["left"].pressed and not pair["right"].pressed, "left flips the player's left bat at corner %d" % seat)
	var ball := game.balls[0]
	game._on_flipper_struck(table.flippers[2]["left"], ball)
	table.banks[2].target_hit(0, ball)
	await step(DropTargetBank.FALL_DELAY + 0.01)
	check(game.rules.scores[3] == 250 and game.rules.scores[2] == 0, "an away-corner return still belongs to the solo player")
	game.start_practice(3)
	game._drive_seats(0.01, false)
	check(not table.flippers[2]["left"].pressed and table.flippers[3]["left"].pressed, "practice drives only the chosen corner")
