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
	# Where the ball is after the lane depends on the bumpers it meets, so
	# record how far up the field it got rather than where it ends.
	var highest := {}
	for i in int(1.2 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		for ball in game.balls:
			highest[ball] = maxf(highest.get(ball, -1.0), _local(ball.controller, ball).x)
	for ball in game.balls:
		var p := ball.global_position
		var seat := ball.controller
		check(not game._in_lane(seat, ball), "seat %d ball left the lane" % seat)
		check(highest[ball] > 0.6, "seat %d ball reached the upper field (u = %.2f)" % [seat, highest[ball]])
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


func test_a_computer_releases_its_flipper_with_a_ball_still_in_range() -> void:
	build_world()
	var ball := spawn_ball(TableGeometry.local_point(1, 0.12, 0.05, TableGeometry.BALL_RADIUS))
	var cpu := ComputerPlayer.new(1)
	var side := "left" if TableGeometry.is_mirrored(1) else "right"
	var was_pressed := false
	var strokes := 0
	for i in 480:
		var pressed: bool = cpu.actions(game.balls, 1.0 / 480.0)[side]
		if pressed and not was_pressed:
			strokes += 1
		was_pressed = pressed
	check(strokes > 1, "the flipper releases and takes another shot while the ball stays in range")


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
	# A successful lock cycle can leave extra multiball tokens in play.
	var base_balls := game.balls.filter(func(ball: Ball) -> bool: return not ball.extra).size()
	var base_returns := game._returning.filter(func(serve: Dictionary) -> bool: return not serve.get("extra", false)).size()
	check(base_balls + base_returns == 4, "four base balls in play or returning (%d + %d)" % [base_balls, base_returns])
	check(game.balls.size() + game._returning.size() <= MatchRules.BALL_CAP, "the total ball count stays within the multiball cap")


func test_a_ball_flying_over_the_apron_is_not_a_drain() -> void:
	build_world()
	_play()
	var under := spawn_ball(TableGeometry.local_point(1, -0.03, 0.0, TableGeometry.BALL_RADIUS + 0.001))
	var over := spawn_ball(TableGeometry.local_point(1, -0.03, 0.0, 0.14))
	check(Table.is_drained(under) == 1, "a ball under the apron drains")
	check(Table.is_drained(over) == 0, "a ball in the air above the apron is still in play")


func test_balls_along_the_cabinet_edge_return_to_the_playfield() -> void:
	for design in Designs.all():
		# A slow ball beside the pivot and a rolling arrival from uphill.
		# Ravenhollow's and Iron Colossus's outer guides fill the edge
		# beside their pivots, so their balls start just below.
		var guarded := design is ManorDesign or design is ColossusDesign
		await _check_edge_return(design, 0.47 if guarded else 0.52, 0.0)
		# Jade Jaguar's idol stone housing fills the edge from 0.70 to 0.84;
		# its deflector must turn the arrival in from above it.
		await _check_edge_return(design, 0.90 if design is JaguarDesign else 0.72, 0.35)


func _check_edge_return(design: TableDesign, u: float, speed: float) -> void:
	build_world(design)
	_play()
	var balls := {}
	var returned := {}
	var edge := -TableGeometry.ROW_HALF + TableGeometry.BALL_RADIUS + 0.001
	for seat in TableGeometry.SEATS:
		var down := TableGeometry.inward(seat) * -speed
		var at := TableGeometry.local_point(seat, u, edge)
		at.y = Playfield.height_at(at.x, at.z) + TableGeometry.BALL_RADIUS + 0.006
		check(_open(at), "%s seat %d: the ball starts clear of the table at u %.2f" % [design.id(), seat, u])
		balls[seat] = spawn_ball(at, Vector3(down.x, 0.0, down.y))
	for i in int(2.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		for seat in TableGeometry.SEATS:
			if is_instance_valid(balls[seat]):
				var l := _local(seat, balls[seat])
				# The ball gets inside the separator while still above the
				# lower flipper pivots. A straight outlane drain fails.
				if l.x > Table.FLIPPER_PIVOT.x and l.y > -0.25:
					returned[seat] = true
		if returned.size() == balls.size():
			break
	for seat in TableGeometry.SEATS:
		check(returned.has(seat), "%s seat %d returned from u %.2f in reach of the flippers" % [design.id(), seat, u])
	cleanup()
	await tree.process_frame


## True when a ball at `at` overlaps nothing by more than 2 mm (it may
## start touching the wall it runs along).
func _open(at: Vector3) -> bool:
	var query := PhysicsShapeQueryParameters3D.new()
	var shape := SphereShape3D.new()
	shape.radius = TableGeometry.BALL_RADIUS - 0.002
	query.shape = shape
	query.transform = Transform3D(Basis(), at)
	return world.get_world_3d().direct_space_state.intersect_shape(query, 1).is_empty()


func test_a_ball_from_the_field_cannot_roll_back_into_the_shooter_lane() -> void:
	build_world()
	_play()
	game._spawn_in_lane(1)
	await step(0.5)
	# Shots up the field that used to come round the exit arc and down the lane.
	for v: Vector2 in [Vector2(1.0, 0.0), Vector2(1.0, 1.732), Vector2(1.0, -1.732)]:
		var at := TableGeometry.local_point(1, 0.74, 0.22, TableGeometry.BALL_RADIUS + 0.001)
		var d := TableGeometry.local_to_world(1, 0.74 + v.x, 0.22 + v.y) - TableGeometry.local_to_world(1, 0.74, 0.22)
		var ball := spawn_ball(at, Vector3(d.x, 0, d.y))
		var entered := false
		for i in int(3.0 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			if not is_instance_valid(ball):
				break
			var l := _local(1, ball)
			entered = entered or (l.y > TableGeometry.ROW_HALF and l.x < 0.5)
		check(not entered, "a shot with velocity %s stayed out of the lane" % v)
		if is_instance_valid(ball):
			game.balls.erase(ball)
			ball.queue_free()


func test_ramp_shot_is_made_and_returns_to_the_inlane() -> void:
	build_world()
	_play()
	var made := {}
	table.feature.connect(func(kind: StringName, seat: int, _ball: Ball) -> void:
		if kind == &"ramp":
			made[seat] = true)
	var balls := {}
	for seat in TableGeometry.SEATS:
		var at := TableGeometry.local_point(seat, SalvageDesign.RAMP_ENTRY_U - 0.08, SalvageDesign.RAMP_ENTRY_S, TableGeometry.BALL_RADIUS + 0.001)
		var up := TableGeometry.inward(seat) * 2.3
		var ball := spawn_ball(at, Vector3(up.x, 0.25, up.y))
		ball.controller = seat
		balls[seat] = ball
	await step(2.5)
	for seat in TableGeometry.SEATS:
		check(made.has(seat), "seat %d ramp shot made" % seat)
		var ball: Ball = balls[seat]
		if not is_instance_valid(ball):
			errors.append("seat %d ball drained instead of returning" % seat)
			continue
		var l := _local(seat, ball)
		# The inlane feeds the ball onto the flipper on the ramp's side.
		check(l.x < 0.36 and l.y < 0.0, "seat %d ball came back to its outer-side flipper (u %.2f, s %.2f)" % [seat, l.x, l.y])
		check(game.rules.scores[seat] >= 750, "seat %d scored the ramp (%d)" % [seat, game.rules.scores[seat]])
		var spins := game.rules.ledger.filter(func(e: Dictionary) -> bool:
			return e["seat"] == seat and e["reason"] == &"spinner").size()
		check(spins >= 2, "seat %d spinner turned on the way in (%d full turns)" % [seat, spins])


func test_weak_ramp_shot_rolls_back_without_scoring() -> void:
	build_world()
	_play()
	var made := false
	table.feature.connect(func(kind: StringName, _seat: int, _ball: Ball) -> void:
		if kind == &"ramp":
			made = true)
	var at := TableGeometry.local_point(1, SalvageDesign.RAMP_ENTRY_U - 0.08, SalvageDesign.RAMP_ENTRY_S, TableGeometry.BALL_RADIUS + 0.001)
	var ball := spawn_ball(at, Vector3(1.0, 0.1, 0.0))
	ball.controller = 1
	await step(2.0)
	check(not made, "a weak shot does not count as a ramp")


func test_the_lane_gate_flap_is_drawn_by_the_moving_body() -> void:
	build_world()
	var gates := 0
	for body in table.find_children("*", "RigidBody3D", true, false):
		if not body is LaneGate:
			continue
		gates += 1
		check(not body.find_children("*", "MeshInstance3D", true, false).is_empty(),
			"%s still draws its own flap" % body.name)
	check(gates == 4, "four lane gates (%d)" % gates)


## Drive a spinner by hand: one pass at `speed`, then let it spin down.
## Returns [turns emitted, drivers emitted, angle travelled].
func _spin(spinner: Spinner, ball: Ball, speed: float, on_turn := Callable()) -> Array:
	var got := []
	spinner.turned.connect(func(driver: Variant) -> void:
		got.append(driver)
		if on_turn.is_valid():
			on_turn.call())
	ball.linear_velocity = -spinner.global_transform.basis.z * speed
	spinner._on_body(ball)
	var travelled := 0.0
	var dt := 1.0 / 480.0
	for i in 480 * 6:
		travelled += spinner._rate * dt
		spinner._physics_process(dt)
	return [got.size(), got, travelled]


func test_a_spinner_scores_once_per_full_turn() -> void:
	build_world()
	var ball := spawn_ball(TableGeometry.local_point(1, 0.5, 0.0, 0.02))
	ball.freeze = true
	ball.controller = 1
	var result := _spin(table.spinners[1], ball, 2.0)
	var turns: int = result[0]
	var travelled: float = result[2]
	check(turns > 0, "a fast pass turns the spinner")
	check(turns == int(travelled / TAU), "%d awards for %.2f full turns" % [turns, travelled / TAU])
	check(MatchRules.POINTS[&"spinner"] == 100, "a full turn scores 100 (PLAN.md 2.4)")


func test_a_spinner_credits_the_driver_latched_at_contact() -> void:
	build_world()
	var ball := spawn_ball(TableGeometry.local_point(1, 0.5, 0.0, 0.02))
	ball.freeze = true
	ball.controller = 2
	# The ball changes hands while the spinner is still coasting.
	var result := _spin(table.spinners[1], ball, 2.0, func() -> void: ball.controller = 3)
	var drivers: Array = result[1]
	check(not drivers.is_empty(), "the spinner turned")
	for d: Variant in drivers:
		check(d is int and d == 2, "every turn credits seat 2, latched at contact (got %s)" % [d])


func test_opposing_slings_return_a_travelling_ball_to_open_play() -> void:
	build_world()
	# An observed mid-flight state ten seconds into a two-ball opening.
	# The old slings settled into a stable cycle here for the entire run.
	var ball := spawn_ball(Vector3(-0.765271, 0.075725, -0.353488), Vector3(0.016125, 0.001815, -0.411060))
	ball.angular_velocity = Vector3(-29.82413, -7.258311, -1.202011)
	for i in 32:
		await step(0.25)
		var local := TableGeometry.world_to_local(1, Vector2(ball.position.x, ball.position.z))
		if local.x < 0.16 or local.x > 0.39:
			return
	check(false, "a ball crossing the slings must reach the flippers or escape upfield within eight seconds")


func test_slow_inlane_feeds_roll_past_the_pivots_onto_the_bats() -> void:
	build_world()
	await step(0.01)
	# The angled part of each inlane guide, from its bend to its end at the
	# flipper (Table._build_lanes_and_guides).
	var bend := Vector2(0.21, TableGeometry.ROW_HALF - 0.046)
	var end := Vector2(Table.FLIPPER_PIVOT.x + 0.012, Table.FLIPPER_PIVOT.y)
	var down := (end - bend).normalized()
	var inside := Vector2(-down.y, down.x)
	var incoming: Array[Ball] = []
	for seat in TableGeometry.SEATS:
		# Each seat feeds from a different point along the guide.
		var p := bend.lerp(end, 0.2 + 0.15 * float(seat)) + inside * (TableGeometry.BALL_RADIUS + 0.004)
		for side: float in [-1.0, 1.0]:
			var at := TableGeometry.local_point(seat, p.x, side * p.y, TableGeometry.BALL_RADIUS + 0.001)
			check(not _overlaps_table(at), "the inlane start must be clear of the sling and guide at seat %d" % seat)
			var w := TableGeometry.local_to_world(seat, p.x + down.x, side * (p.y + down.y)) \
				- TableGeometry.local_to_world(seat, p.x, side * p.y)
			var ball := spawn_ball(at, Vector3(w.x, 0.0, w.y) * 0.15)
			ball.controller = seat
			incoming.append(ball)
	await step(2.5)
	for ball in incoming:
		var local := _local(ball.controller, ball).abs()
		check(local.distance_to(Table.FLIPPER_PIVOT) > 0.05,
			"a slow inlane feed must roll past the pivot onto the bat at seat %d (rests at %s)" % [ball.controller, local])


func _overlaps_table(at: Vector3) -> bool:
	var probe := SphereShape3D.new()
	probe.radius = TableGeometry.BALL_RADIUS
	var query := PhysicsShapeQueryParameters3D.new()
	query.shape = probe
	query.transform = Transform3D(Basis.IDENTITY, at)
	return not world.get_world_3d().direct_space_state.intersect_shape(query, 1).is_empty()


## Jolt reports speculative contacts, and fires body_entered for them, up
## to 2 cm before two bodies meet. A ball rolling past a pop bumper with
## 8 mm to spare must not fire it; the same roll straight at it must.
func test_a_bumper_fires_only_when_the_ball_touches_it() -> void:
	build_world()
	_play()
	var at := Vector2(0.74, 0.085)
	var bumper: PopBumper = null
	for b: PopBumper in table.bumpers:
		if TableGeometry.world_to_local(1, Vector2(b.global_position.x, b.global_position.z)).distance_to(at) < 0.001:
			bumper = b
	check(bumper != null, "found the seat 1 bumper at (0.74, 0.085)")
	if bumper == null:
		return
	var fired := [0]
	bumper.fired.connect(func(_ball: Ball) -> void: fired[0] += 1)
	var miss := at.y - (PopBumper.RADIUS + TableGeometry.BALL_RADIUS + 0.008)
	var ball := spawn_ball(TableGeometry.local_point(1, at.x + 0.1, miss, TableGeometry.BALL_RADIUS + 0.001))
	ball.linear_velocity = (TableGeometry.local_point(1, at.x - 0.1, miss) - TableGeometry.local_point(1, at.x + 0.1, miss)).normalized() * 0.8
	# Stop before the ball reaches the next bumper down the field.
	await step(0.2)
	check(fired[0] == 0, "a ball passing 8 mm clear left the bumper still (%d kicks)" % fired[0])
	game.balls.erase(ball)
	ball.queue_free()
	await step(0.2)
	ball = spawn_ball(TableGeometry.local_point(1, at.x + 0.1, at.y, TableGeometry.BALL_RADIUS + 0.001))
	ball.linear_velocity = (TableGeometry.local_point(1, at.x, at.y) - TableGeometry.local_point(1, at.x + 0.1, at.y)).normalized() * 0.8
	await step(0.35)
	check(fired[0] == 1, "a ball rolling into the bumper fired it (%d kicks)" % fired[0])
	game.balls.erase(ball)
	ball.queue_free()
	await step(0.2)
	# Jolt may report a fast ball's contact no closer than one step's travel
	# (6 mm at 3 m/s) before the bounce. Starts spread over one step's
	# travel cover every phase; each hit must fire the bumper.
	var fast := 3.0
	var travel := fast / float(Engine.physics_ticks_per_second)
	for k in 6:
		var start := at.x + 0.1 + travel * float(k) / 6.0
		ball = spawn_ball(TableGeometry.local_point(1, start, at.y, TableGeometry.BALL_RADIUS + 0.001))
		ball.linear_velocity = (TableGeometry.local_point(1, at.x, at.y) - TableGeometry.local_point(1, start, at.y)).normalized() * fast
		await step(0.08)
		game.balls.erase(ball)
		ball.queue_free()
		await step(0.15)
	check(fired[0] == 7, "every ball fired into the bumper at 3 m/s fired it (%d of 6)" % (fired[0] - 1))


## Jolt reports a contact as it found it at the start of the last step, so
## a fast glancing ball has moved a long way along the surface by the time
## the contact is read. A touch must still be reported exactly when the
## contact turned the ball: every hit, from a graze to a heavy overlap, and
## no ball that sailed past.
func test_a_glancing_ball_touches_exactly_what_turns_it() -> void:
	build_world()
	# A bare post high above the table, out of reach of everything else.
	var post := StaticBody3D.new()
	var collider := CollisionShape3D.new()
	var cylinder := CylinderShape3D.new()
	cylinder.radius = 0.031
	cylinder.height = 0.05
	collider.shape = cylinder
	post.add_child(collider)
	post.position = Vector3(0.0, 2.0, 0.0)
	world.add_child(post)
	var reach := cylinder.radius + TableGeometry.BALL_RADIUS
	# Aim past the post's axis at an angle, so the ball meets the curve with
	# both normal and tangential speed.
	var aim := Vector3(-0.3, 0.0, 1.0).normalized()
	var side := Vector3(aim.z, 0.0, -aim.x)
	var wrong: Array[String] = []
	for speed: float in [3.0, 8.0]:
		var travel := speed / float(Engine.physics_ticks_per_second)
		for clearance_mm in range(-14, 10, 2):
			for k in 3:
				var closest := post.position + side * (reach + float(clearance_mm) * 0.001)
				var ball := spawn_ball(closest - aim * (0.06 + travel * float(k) / 3.0))
				ball.gravity_scale = 0.0
				ball.linear_velocity = aim * speed
				var touches := [0]
				ball.touched.connect(func(body: Node) -> void:
					if body == post:
						touches[0] += 1)
				await step(0.05)
				var turned := aim.angle_to(ball.linear_velocity) > deg_to_rad(0.5)
				if turned != (touches[0] > 0):
					wrong.append("%.0f m/s at %d mm (phase %d): turned %s, %d touches" % [speed, clearance_mm, k, turned, touches[0]])
				game.balls.erase(ball)
				ball.queue_free()
				await step(0.01)
	check(wrong.is_empty(), "every glancing pass is a touch exactly when the post turns the ball: %s" % ", ".join(wrong))
