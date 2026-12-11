extends TestCase
## Ramp forks, diverters, the crossfire tracks and the hub (PLAN.md 2.5).


func _play() -> void:
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()


## A ball rolling up `seat`'s ramp entrance at `speed`, from below the
## spinner or, with `past_spinner`, from just above it.
func _shoot(seat: int, speed := 2.3, past_spinner := false) -> Ball:
	var u := Table.RAMP_ENTRY_U - (0.02 if past_spinner else 0.08)
	var at := TableGeometry.local_point(seat, u, Table.RAMP_ENTRY_S, TableGeometry.BALL_RADIUS + 0.001)
	var up := TableGeometry.inward(seat) * speed
	var ball := spawn_ball(at, Vector3(up.x, 0.25, up.y))
	ball.controller = seat
	return ball


func _set_route(seat: int, route: Diverter.Route) -> void:
	table.routes.request(seat, route)
	table.routes.diverters[seat].snap(route)


func _ramp_scores(seat: int) -> int:
	return game.rules.ledger.filter(func(e: Dictionary) -> bool:
		return e["seat"] == seat and e["reason"] == &"ramp").size()


## Lower-playfield position of a ball in the corner it is in.
func _where(ball: Ball) -> Dictionary:
	var p := ball.global_position
	var seat := TableGeometry.seat_at(p.x, p.z)
	return {"seat": seat, "local": TableGeometry.world_to_local(seat, Vector2(p.x, p.z)),
		"height": p.y - TableGeometry.surface_height(p.x, p.z)}


func test_a_crossfire_shot_comes_down_the_opposite_corners_ramp() -> void:
	for seat: int in TableGeometry.SEATS:
		build_world()
		_play()
		var target: int = RampRoutes.OPPOSITE[seat]
		var made: Array = []
		table.routes.made.connect(func(s: int, _b: Ball, route: Diverter.Route) -> void: made.append([s, route]))
		_set_route(seat, Diverter.Route.CROSSFIRE)
		check(table.routes.diverters[target].route == Diverter.Route.RETURN, "seat %d's flap starts at RETURN" % target)
		var ball := _shoot(seat)
		var arrived := false
		var down_stem := false
		for i in int(6.0 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			if not is_instance_valid(ball):
				break
			down_stem = down_stem or table.routes.on_stem(target, ball)
			var at := _where(ball)
			# On the receiver's playfield, below its ramp entrance.
			if at["seat"] == target and at["height"] < 0.02 and at["local"].x < Table.RAMP_ENTRY_U:
				arrived = true
				break
		check(down_stem, "seat %d's crossfire came down seat %d's ramp entrance" % [seat, target])
		check(arrived, "seat %d's crossfire reached seat %d's playfield" % [seat, target])
		check(made == [[seat, Diverter.Route.CROSSFIRE]], "seat %d made one crossfire (%s)" % [seat, made])
		check(_ramp_scores(seat) == 1, "the shooter scored the ramp once (%d)" % _ramp_scores(seat))
		cleanup()


func test_a_return_shot_flips_the_route_for_the_next_shot() -> void:
	build_world()
	_play()
	var made: Array = []
	table.routes.made.connect(func(s: int, _b: Ball, route: Diverter.Route) -> void: made.append([s, route]))
	var ball := _shoot(2)
	await step(2.5)
	# The spinner flicked the route while the ball was already on the ramp;
	# that ball keeps the route it was shown.
	check(made == [[2, Diverter.Route.RETURN]], "the shot took the RETURN bend (%s)" % [made])
	check(is_instance_valid(ball) and _where(ball)["local"].x < 0.4, "and came back down to the flippers")
	check(table.routes.requested[2] == Diverter.Route.CROSSFIRE, "the spinner pass asked for CROSSFIRE")
	check(table.routes.diverters[2].route == Diverter.Route.CROSSFIRE, "the flap followed once the ramp was clear")


func test_the_flap_does_not_move_while_a_ball_climbs_to_it() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	var ball := _shoot(4, 1.2, true)
	var held := false
	for i in int(1.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if routes.on_stem(4, ball):
			routes.request(4, Diverter.Route.CROSSFIRE)
			await tree.physics_frame
			held = routes.diverters[4].route == Diverter.Route.RETURN
			break
	check(held, "the flap stayed at RETURN with a ball on the stem")
	await step(2.0)
	check(not routes.on_stem(4, ball), "the weak shot rolled back off the ramp")
	check(routes.diverters[4].route == Diverter.Route.CROSSFIRE, "then the flap followed the request")


func test_only_one_ball_crosses_at_a_time() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	_set_route(1, Diverter.Route.CROSSFIRE)
	_set_route(2, Diverter.Route.CROSSFIRE)
	var ball := _shoot(1)
	var blocked := false
	for i in int(1.5 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if routes.holder == ball and not routes.diverters[2].is_moving() \
				and routes.diverters[2].route == Diverter.Route.RETURN:
			blocked = true
			break
	check(blocked, "seat 2's flap fell back to RETURN while seat 1's ball held the tracks")
	check(routes.requested[2] == Diverter.Route.CROSSFIRE, "seat 2's request stands")
	# Including while the hub holds the ball and kicks it on: a ball in the
	# cup sits on both tracks but belongs to no corner's half. A second ball
	# shot up seat 2's ramp during the crossing goes round the RETURN bend.
	var second_routes := []
	routes.made.connect(func(s: int, b: Ball, route: Diverter.Route) -> void:
		if s == 2 and b != ball:
			second_routes.append(route))
	var reopened := false
	var held := false
	var second: Ball = null
	for i in int(5.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		held = held or routes.hub.holding() == ball
		if held and second == null:
			second = _shoot(2, 2.3, true)
		# Once its RETURN shot is made, take the second ball away, so it cannot
		# climb back up later and take the tracks itself.
		if not second_routes.is_empty() and is_instance_valid(second):
			game.balls.erase(second)
			second.queue_free()
		if routes.holder == ball and routes.diverters[2].route == Diverter.Route.CROSSFIRE:
			reopened = true
	check(held, "the hub held the ball on its way")
	check(not reopened, "seat 2's flap stayed at RETURN until the crossing was over")
	check(second_routes == [Diverter.Route.RETURN], "a ball shot up seat 2's ramp meanwhile took RETURN (%s)" % [second_routes])
	check(routes.holder == null, "the tracks were freed once the ball left them")
	check(routes.diverters[2].route == Diverter.Route.CROSSFIRE, "and seat 2's flap went back to CROSSFIRE")


func test_a_spinner_flicks_the_route_once_per_uphill_pass() -> void:
	build_world()
	var spinner: Spinner = table.spinners[1]
	var flicks := [0]
	spinner.flicked.connect(func() -> void: flicks[0] += 1)
	var ball := spawn_ball(Vector3(0, 1, 0))
	ball.freeze = true
	var dt := 1.0 / 480.0
	var up := -spinner.global_transform.basis.z
	# A fast pass up toward the ramp turns the plate several times.
	ball.linear_velocity = up * 2.5
	spinner._on_body(ball)
	for i in 240:
		spinner._physics_process(dt)
	check(flicks[0] == 1, "one flick for the whole pass (%d)" % flicks[0])
	# A ball coming back down the ramp does not flick it. A hard pass
	# coasts for about five seconds before the plate idles.
	for i in 480 * 6:
		spinner._physics_process(dt)
	ball.linear_velocity = -up * 2.5
	spinner._on_body(ball)
	for i in 480 * 6:
		spinner._physics_process(dt)
	check(flicks[0] == 1, "no flick for a downhill pass (%d)" % flicks[0])
	ball.linear_velocity = up * 2.5
	spinner._on_body(ball)
	for i in 240:
		spinner._physics_process(dt)
	check(flicks[0] == 2, "the next uphill pass after idling flicks again (%d)" % flicks[0])


func test_a_new_match_puts_every_flap_back_to_return() -> void:
	build_world()
	for seat: int in TableGeometry.SEATS:
		_set_route(seat, Diverter.Route.CROSSFIRE)
	game._reset_table()
	for seat: int in TableGeometry.SEATS:
		check(table.routes.requested[seat] == Diverter.Route.RETURN, "seat %d asks for RETURN" % seat)
		var d: Diverter = table.routes.diverters[seat]
		check(d.route == Diverter.Route.RETURN and not d.is_moving(), "seat %d's flap is home" % seat)


func test_merging_static_meshes_keeps_the_ramp_plastic() -> void:
	build_world()
	# Every clear-plastic triangle of the ramps, tracks and hub must survive
	# the merge, whatever the vertex format of the part it came from.
	var expected := 0
	for ramp: Ramp in table.find_children("*", "Ramp", true, false):
		expected += ramp.centreline.size() - 1
	var drawn := 0
	for node in table.get_children():
		var mi := node as MeshInstance3D
		if mi and mi.material_override == palette.clear_plastic:
			drawn += mi.mesh.get_faces().size() / 3
	# Each centreline segment draws a floor quad (two triangles) at least.
	check(drawn >= expected * 2, "clear plastic triangles drawn: %d, ramp segments: %d" % [drawn, expected])


func test_only_one_corner_at_a_time_is_open_for_a_crossfire() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	# Two corners on the same track both ask for CROSSFIRE: if both flaps
	# opened, two balls climbing at once would both be committed.
	routes.toggle(1)
	await step(0.05)
	routes.toggle(3)
	await step(0.3)
	check(routes.diverters[1].route == Diverter.Route.CROSSFIRE, "the first corner to ask is open")
	check(routes.diverters[3].route == Diverter.Route.RETURN, "the second waits at RETURN")
	routes.toggle(1)
	await step(0.3)
	check(routes.diverters[1].route == Diverter.Route.RETURN, "the first corner closed again")
	check(routes.diverters[3].route == Diverter.Route.CROSSFIRE, "and the waiting corner opened")


func test_a_corner_goes_to_the_back_of_the_queue_after_its_crossfire() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	routes.request(1, Diverter.Route.CROSSFIRE)
	await step(0.05)
	routes.request(3, Diverter.Route.CROSSFIRE)
	await step(0.3)
	# Seat 1 shoots from above its spinner, so its request stands.
	var ball := _shoot(1, 2.3, true)
	await step(5.0)
	check(routes.holder == null, "seat 1's crossfire is over")
	check(routes.requested[1] == Diverter.Route.CROSSFIRE, "seat 1 still asks for CROSSFIRE")
	check(routes.diverters[3].route == Diverter.Route.CROSSFIRE, "seat 3, waiting longer, is open now")
	check(routes.diverters[1].route == Diverter.Route.RETURN, "seat 1 waits its turn")
	if is_instance_valid(ball):
		game.balls.erase(ball)
		ball.queue_free()


func test_a_ball_shot_up_the_receiving_ramp_does_not_jam_a_crossfire() -> void:
	# The receiving corner shoots its own ball up its ramp while a crossfire
	# is on its way there. Neither ball may be left stuck on the ramps.
	for delay: float in [0.3, 0.6, 1.0]:
		build_world()
		_play()
		var routes: RampRoutes = table.routes
		_set_route(1, Diverter.Route.CROSSFIRE)
		var kicked := [false]
		routes.hub.kicked.connect(func(_b: Ball, _d: Vector3) -> void: kicked[0] = true)
		var a := _shoot(1, 2.3, true)
		for i in int(4.0 * Engine.physics_ticks_per_second):
			if kicked[0]:
				break
			await tree.physics_frame
		check(kicked[0], "the hub kicked seat 1's ball toward seat 3")
		await step(delay)
		var b := _shoot(3, 2.3, true)
		var clear := false
		# A ball only counts once it is seen off the routes: stuck-ball
		# recovery frees a jammed ball, which must not pass as clear.
		var left := {a: false, b: false}
		for i in int(12.0 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			for ball: Ball in left:
				if is_instance_valid(ball) and not routes._in_routes(ball):
					left[ball] = true
			if left[a] and left[b]:
				clear = true
				break
		check(clear, "both balls left the ramps (seat 3 shot %.1f s after the kick)" % delay)
		cleanup()



func test_a_ball_at_rest_anywhere_on_a_track_rolls_to_the_hub() -> void:
	# Released at rest along both halves of both tracks, every ball must
	# reach the hub on its own, riding its floor. Jolt's default 2 cm
	# penetration slop let slow balls sink into the floors; floors sloped
	# along each track left a ridge in the cup; and banked curves pressed
	# slow balls against the inner wall hard enough to hold them.
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	var kicked: Array[Ball] = []
	routes.hub.kicked.connect(func(b: Ball, _d: Vector3) -> void: kicked.append(b))
	var space := table.get_world_3d().direct_space_state
	for k: int in [1, 2]:
		var track: Ramp = routes._tracks[k]
		for start: int in [22, 30, 50, 58]:
			var c := track.centreline[start]
			var ball := spawn_ball(Vector3(c.x, TableGeometry.surface_height(c.x, c.y) + track.heights[start]
				+ TableGeometry.BALL_RADIUS + 0.002, c.y))
			var deepest := 0.0
			for i in int(5.0 * Engine.physics_ticks_per_second):
				await tree.physics_frame
				if kicked.has(ball) or not is_instance_valid(ball):
					break
				if i < 48:
					continue
				var p := ball.global_position
				var ray := PhysicsRayQueryParameters3D.create(p, p + Vector3(0, -0.05, 0))
				ray.exclude = [ball.get_rid()]
				var hit: Dictionary = space.intersect_ray(ray)
				if hit:
					deepest = maxf(deepest, TableGeometry.BALL_RADIUS - (p.y - hit["position"].y))
			check(kicked.has(ball), "a ball released at track %d point %d reached the hub" % [k, start])
			check(deepest < 0.001, "a ball released at track %d point %d sank %.1f mm into the floor"
				% [k, start, deepest * 1000.0])
			if is_instance_valid(ball):
				game.balls.erase(ball)
				ball.queue_free()
			await tree.physics_frame


func test_a_crossing_on_the_seat_2_track_holds_the_tracks_until_the_kick() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	routes.request(2, Diverter.Route.CROSSFIRE)
	await step(0.05)
	routes.request(4, Diverter.Route.CROSSFIRE)
	await step(0.3)
	var kicked := [false]
	routes.hub.kicked.connect(func(_b: Ball, _d: Vector3) -> void: kicked[0] = true)
	_shoot(2, 2.3, true)
	var reserved := false
	var held := true
	var opened := false
	for i in int(5.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if kicked[0]:
			break
		reserved = reserved or routes.holder_seat == 2
		held = held and (not reserved or routes.holder_seat == 2)
		opened = opened or routes.diverters[4].route == Diverter.Route.CROSSFIRE
	check(kicked[0], "seat 2's ball reached the hub")
	check(reserved and held, "seat 2's ball held the tracks until the kick")
	check(not opened, "seat 4's flap stayed at RETURN until the kick")


func test_the_hub_does_not_kick_into_a_ball_in_the_cup_on_the_exit_side() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	var y := TableGeometry.surface_height(0.0, 0.0) + Table.CROSS_HUB_H + TableGeometry.BALL_RADIUS
	var a := spawn_ball(Vector3(0.0, y, 0.0))
	routes._origin[a] = 1
	# On seat 3's side of the cup, 45 mm out along the exit.
	var out: Vector3 = routes.exits[3] * 0.045
	spawn_ball(Vector3(out.x, y, out.z))
	check(routes.exit_for(a).is_equal_approx(routes.exits[1]),
		"the kick goes back up seat 1's half, away from the ball on seat 3's side")


func test_a_ball_stopped_off_the_kicker_ring_is_still_kicked() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	var kicked := [false]
	routes.hub.kicked.connect(func(_b: Ball, _d: Vector3) -> void: kicked[0] = true)
	var y := TableGeometry.surface_height(0.0, 0.0) + Table.CROSS_HUB_H + TableGeometry.BALL_RADIUS
	var out: Vector3 = routes.exits[3] * 0.04
	spawn_ball(Vector3(out.x, y, out.z))
	await step(1.0)
	check(kicked[0], "a ball at rest 40 mm from the centre on the level cup floor was kicked")


func test_a_second_ball_from_the_crossing_corner_takes_return() -> void:
	# Multiball: once the first ball is past the fork, the flap closes
	# behind it, so a second ball from the same corner cannot follow it
	# onto the track.
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	_set_route(1, Diverter.Route.CROSSFIRE)
	var a := _shoot(1, 2.3, true)
	for i in int(2.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if routes.on_track_half(1, a):
			break
	check(routes.on_track_half(1, a), "the first ball went onto the track")
	await step(0.3)
	var b := _shoot(1, 2.3, true)
	var made: Array = []
	routes.made.connect(func(s: int, ball: Ball, route: Diverter.Route) -> void:
		if ball == b:
			made.append([s, route]))
	# The track's first points lie in the fork itself, which a ball rounding
	# the RETURN bend also crosses; past them it is on the track proper.
	var track: Ramp = routes._tracks[1]
	var crossed := false
	for i in int(2.5 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if is_instance_valid(b) and track.carries(b, RampRoutes.APPROACH, Table.CROSS_HALF_POINTS - 1):
			crossed = true
	check(not crossed, "the second ball stayed off the track")
	check(made == [[1, Diverter.Route.RETURN]], "the second ball made the RETURN route (%s)" % [made])


func test_a_ball_under_the_fork_does_not_block_the_flap() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	var flap: Diverter = routes.diverters[1]
	var p := flap.tip_position().lerp(flap.global_position, 0.5)
	p.y = TableGeometry.surface_height(p.x, p.z) + TableGeometry.BALL_RADIUS
	var ball := spawn_ball(p)
	ball.freeze = true

	routes.request(1, Diverter.Route.CROSSFIRE)
	await step(0.2)
	check(flap.route == Diverter.Route.CROSSFIRE and not flap.is_moving(),
		"the flap can move while a ball is below the elevated fork")


func test_two_close_shots_on_one_stem_take_return() -> void:
	build_world()
	_play()
	var routes: RampRoutes = table.routes
	var ramp: Ramp = routes._ramps[1]
	_set_route(1, Diverter.Route.CROSSFIRE)
	var a := _shoot(1, 2.3, true)
	var spacing_reached := false
	for i in int(0.3 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		var p := a.global_position
		if ramp.nearest(Vector2(p.x, p.z), 0, Table.RAMP_FORK)["index"] >= 4:
			spacing_reached = routes.on_stem(1, a)
			break
	check(spacing_reached, "the first ball got halfway up the stem before the second shot")
	var b := _shoot(1, 2.3, true)
	var made: Dictionary = {}
	routes.made.connect(func(_seat: int, ball: Ball, route: Diverter.Route) -> void:
		made[ball.serial] = route)
	var first_serial := a.serial
	var second_serial := b.serial
	var track: Ramp = routes._tracks[1]
	var entered_track := false
	for i in int(5.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		for ball: Variant in [a, b]:
			if is_instance_valid(ball) and track.carries(ball, RampRoutes.APPROACH, Table.CROSS_HALF_POINTS - 1):
				entered_track = true
		if made.has(first_serial) and made.has(second_serial):
			break
	check(not entered_track, "both shots stayed off the crossfire track")
	check(made.get(first_serial) == Diverter.Route.RETURN, "the first ball made RETURN")
	check(made.get(second_serial) == Diverter.Route.RETURN, "the following ball made RETURN")
