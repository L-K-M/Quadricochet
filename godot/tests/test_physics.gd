extends TestCase
## Real physics on the full table (Jolt at the project's fixed tick rate).


func _local(seat: int, ball: Ball) -> Vector2:
	return TableGeometry.world_to_local(seat, Vector2(ball.global_position.x, ball.global_position.z))


## Play state without the opening launch sequence, so tests fire plungers
## themselves.
func _play() -> void:
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()


func test_served_ball_rests_against_the_plunger() -> void:
	build_world()
	_play()
	for seat in TableGeometry.SEATS:
		game._spawn_in_lane(seat)
	await step(1.0)
	for ball in game.balls:
		var seat := TableGeometry.seat_at(ball.global_position.x, ball.global_position.z)
		check(game._in_lane(seat, ball), "seat %d ball stays in its lane" % seat)
		check(ball.linear_velocity.length() < 0.05, "seat %d ball at rest (%.3f m/s)" % [seat, ball.linear_velocity.length()])


func test_automatic_launch_clears_the_lane_into_play() -> void:
	build_world()
	_play()
	for seat in TableGeometry.SEATS:
		game._spawn_in_lane(seat)
	await step(0.5)
	for seat in TableGeometry.SEATS:
		table.plungers[seat].auto_launch()
	await step(1.2)
	for ball in game.balls:
		var p := ball.global_position
		var seat := ball.controller
		var l := _local(seat, ball)
		check(not game._in_lane(seat, ball), "seat %d ball left the lane" % seat)
		check(l.x > 0.45, "seat %d ball reached the upper field (u = %.2f)" % [seat, l.x])
		check(absf(p.x) < TableGeometry.HALF_WIDTH and absf(p.z) < TableGeometry.HALF_DEPTH, "seat %d ball on the table" % seat)


func test_ball_between_the_flippers_drains_at_that_corner() -> void:
	build_world()
	_play()
	var balls := {}
	for seat in TableGeometry.SEATS:
		var at := TableGeometry.local_point(seat, 0.13, 0.0, TableGeometry.BALL_RADIUS + 0.002)
		var down := TableGeometry.inward(seat) * -0.4
		balls[seat] = spawn_ball(at, Vector3(down.x, 0, down.y))
	await step(1.5)
	for seat in TableGeometry.SEATS:
		check(game.rules.drains[seat] == 1, "seat %d drained once (drains %s)" % [seat, game.rules.drains])
		check(not is_instance_valid(balls[seat]), "seat %d ball removed" % seat)


func test_flipper_strike_sends_the_ball_up_the_field() -> void:
	build_world()
	_play()
	for seat in TableGeometry.SEATS:
		var pair: Dictionary = table.flippers[seat]
		var f: Flipper = pair["left"]
		# Rest a ball against the uphill face of the bat, halfway along.
		var up := TableGeometry.inward(seat)
		var side := 1.0
		var probe := f.global_transform * Vector3(f.length * 0.55, 0.0, 0.02) - f.global_transform * Vector3(f.length * 0.55, 0.0, 0.0)
		if probe.x * up.x + probe.z * up.y < 0.0:
			side = -1.0
		var beside := f.global_transform * Vector3(f.length * 0.55, TableGeometry.BALL_RADIUS + 0.001,
			side * (Flipper.BASE_RADIUS * 0.8 + TableGeometry.BALL_RADIUS + 0.002))
		var ball := spawn_ball(beside)
		var other: int = seat % 4 + 1
		ball.controller = other
		await step(0.25)
		check(ball.controller == other, "seat %d resting contact keeps the attribution" % seat)
		var before := _local(seat, ball)
		f.pressed = true
		var best := 0.0
		for i in 60:
			await tree.physics_frame
			best = maxf(best, ball.linear_velocity.length())
		f.pressed = false
		var after := _local(seat, ball)
		check(best > 2.0, "seat %d strike speed %.2f m/s" % [seat, best])
		check(after.x > before.x + 0.05, "seat %d ball moved up the field (%.3f -> %.3f)" % [seat, before.x, after.x])
		check(ball.controller == seat and ball.attack_eligible, "seat %d flipper took control" % seat)
		game.balls.erase(ball)
		ball.queue_free()


func test_reflected_shots_follow_reflected_paths() -> void:
	build_world()
	_play()
	var balls := {}
	for seat in TableGeometry.SEATS:
		var at := TableGeometry.local_point(seat, 0.95, 0.05, TableGeometry.BALL_RADIUS + 0.001)
		var v2 := TableGeometry.local_to_world(seat, -0.9, 0.35) - TableGeometry.local_to_world(seat, 0.0, 0.0)
		balls[seat] = spawn_ball(at, Vector3(v2.x, 0, v2.y))
	await step(0.6)
	var ref := _local(1, balls[1])
	for seat in [2, 3, 4]:
		var l := _local(seat, balls[seat])
		check(l.distance_to(ref) < 0.01, "seat %d path %s matches seat 1 %s" % [seat, l, ref])


func test_four_computer_players_keep_every_ball_on_the_table() -> void:
	build_world()
	game.start_demo()
	var escaped := 0
	for i in int(40.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		for ball in game.balls:
			var p := ball.global_position
			if absf(p.x) > TableGeometry.HALF_WIDTH + 0.01 or absf(p.z) > TableGeometry.HALF_DEPTH + 0.01 \
					or p.y < -0.05 or p.y > Table.GLASS_Y:
				escaped += 1
				game.balls.erase(ball)
				ball.queue_free()
	check(escaped == 0, "%d balls escaped the cabinet" % escaped)
	var activity := 0
	for seat in TableGeometry.SEATS:
		activity += absi(game.rules.scores[seat])
	check(activity > 0, "the computers scored or drained something")
	check(game.balls.size() + game._returning.size() == 4, "four balls in play or returning (%d + %d)" % [game.balls.size(), game._returning.size()])


func test_a_ball_flying_over_the_apron_is_not_a_drain() -> void:
	build_world()
	_play()
	var under := spawn_ball(TableGeometry.local_point(1, -0.03, 0.0, TableGeometry.BALL_RADIUS + 0.001))
	var over := spawn_ball(TableGeometry.local_point(1, -0.03, 0.0, 0.14))
	check(Table.is_drained(under) == 1, "a ball under the apron drains")
	check(Table.is_drained(over) == 0, "a ball in the air above the apron is still in play")
