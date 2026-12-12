extends TestCase
## Opening launches, the serve timeout and ball search.


## A seat that keeps holding one flipper and the launch button.
class Holder extends ComputerPlayer:
	var hold_launch := false
	var hold_side := ""

	func actions(_balls: Array, _delta: float) -> Dictionary:
		return {"left": hold_side == "left", "right": hold_side == "right", "launch": false}

	func launch(_waiting: bool, _delta: float) -> bool:
		return hold_launch


func _fire_times(seconds: float) -> Dictionary:
	var fired := {}
	var t := 0.0
	for i in int(seconds * Engine.physics_ticks_per_second):
		await tree.physics_frame
		t += 1.0 / Engine.physics_ticks_per_second
		for seat in TableGeometry.SEATS:
			if not fired.has(seat) and table.plungers[seat].is_firing():
				fired[seat] = t
	return fired


func test_opening_launches_are_staggered_even_when_seats_charge() -> void:
	build_world()
	game.start_demo()
	# Skip the countdown.
	await step(Game.COUNTDOWN)
	var fired: Dictionary = await _fire_times(1.0)
	check(fired.size() == 4, "all four opening balls launched (%s)" % [fired])
	if fired.size() < 4:
		return
	var order := game.opening_order
	for i in range(1, 4):
		var gap: float = fired[order[i]] - fired[order[i - 1]]
		near(gap, Game.OPENING_STAGGER, 0.01, "gap between launches %d and %d" % [i, i + 1])


func test_holding_launch_cannot_withhold_a_served_ball() -> void:
	build_world()
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var holder := Holder.new(2)
	holder.hold_launch = true
	game.computers[2] = holder
	game._spawn_in_lane(2)
	var fired: Dictionary = await _fire_times(Game.SERVE_TIMEOUT + 0.5)
	check(fired.has(2), "a held plunger still fires at the serve timeout")


func test_ball_search_leaves_a_cradled_ball_alone() -> void:
	build_world()
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var holder := Holder.new(1)
	holder.hold_side = "left"
	game.computers[1] = holder
	await step(0.2)
	var f: Flipper = table.flippers[1]["left"]
	# Drop a ball onto the raised bat near its base, where it cradles.
	var on_bat := f.global_transform * Vector3(f.length * 0.35, Flipper.HEIGHT + TableGeometry.BALL_RADIUS + 0.003, 0.0)
	var up := TableGeometry.inward(1)
	var ball := spawn_ball(on_bat + Vector3(up.x, 0, up.y) * 0.025)
	await step(1.0)
	var settled := ball.global_position
	await step(Game.STUCK_TIME + 1.5)
	check(is_instance_valid(ball), "the cradled ball is still in play")
	if is_instance_valid(ball):
		check(ball.global_position.distance_to(settled) < 0.02,
			"the cradled ball was not kicked (moved %.3f m)" % ball.global_position.distance_to(settled))


func test_holding_launch_before_a_return_cannot_block_the_serve() -> void:
	build_world()
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var holder := Holder.new(2)
	holder.hold_launch = true
	game.computers[2] = holder
	await step(0.3)
	# A drained ball comes back while the seat is still holding launch.
	game._returning.append({"seat": 2, "timer": 0.0})
	var fired: Dictionary = await _fire_times(Game.SERVE_TIMEOUT + 1.0)
	check(fired.has(2), "the returned ball was served and fired despite the held button")


func test_practice_has_no_automatic_opening_launch() -> void:
	build_world()
	game.start_practice(1)
	await step(Game.COUNTDOWN + 1.0)
	check(game.state == Game.State.PLAYING, "practice is playing")
	check(game._ball_waiting(1), "the practice ball waits for the player")
	near(game.rules.elapsed, 0.0, 0.001, "the practice clock waits for the first launch")
	await step(Game.SERVE_TIMEOUT)
	check(not game._ball_waiting(1), "the serve timeout still launches an untouched ball")
	check(game.rules.elapsed > 0.0, "the practice clock started with the launch")


func test_ball_search_recovers_a_trapped_ball() -> void:
	build_world()
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var ball := _caged_ball(1)
	ball.controller = 3
	ball.attack_eligible = true
	await step(Game.STUCK_TIME + 0.5)
	check(not is_instance_valid(ball), "the trapped ball was retired")
	check(game.rules.ledger.is_empty(), "recovery scores nothing (%s)" % [game.rules.ledger])
	await step(Game.RETURN_DELAY + 0.5)
	var served: Ball = null
	for b in game.balls:
		if game._in_lane(1, b):
			served = b
	check(served != null, "the token was requeued at seat 1's shooter")
	if served:
		check(served.controller == 3 and served.attack_eligible, "recovery keeps the attribution")



## A ball trapped in a small box on a seat's open field.
func _caged_ball(seat: int) -> Ball:
	var at := TableGeometry.local_point(seat, 0.3, 0.0, TableGeometry.BALL_RADIUS + 0.001)
	var cage := StaticBody3D.new()
	world.add_child(cage)
	for offset: Vector3 in [Vector3(0.02, 0, 0), Vector3(-0.02, 0, 0), Vector3(0, 0, 0.02), Vector3(0, 0, -0.02)]:
		var wall := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = Vector3(0.004 if offset.x != 0.0 else 0.044, 0.06, 0.004 if offset.z != 0.0 else 0.044)
		wall.shape = box
		wall.position = at + offset
		cage.add_child(wall)
	return spawn_ball(at)


## docs/design/plan.md 1.2: a corner that has had no ball for four seconds,
## with none on its way back, is served one up its own shooter, so nobody
## waits for a ball to wander home. The served ball is the seat's own.
func test_an_empty_corner_is_served_a_ball() -> void:
	build_world()
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var announced: Array[int] = []
	check(game.has_signal(&"served"), "the game announces service balls")
	if game.has_signal(&"served"):
		game.connect(&"served", func(seat: int) -> void: announced.append(seat))
	# Seat 1 has a ball in its corner and seat 2 one on its way back.
	_caged_ball(1)
	game._returning.append({"seat": 2, "timer": 10.0})
	await step(3.5)
	check(game.balls.size() == 1, "no ball is served before four seconds (%d balls)" % game.balls.size())
	await step(1.0)
	for seat in [3, 4]:
		var lane: Array[Ball] = []
		for b in game.balls:
			if game._in_lane(seat, b):
				lane.append(b)
		check(lane.size() == 1, "seat %d was served one ball (%d)" % [seat, lane.size()])
		if lane.size() == 1:
			check(lane[0].extra, "seat %d's service ball retires when it drains" % seat)
			check(lane[0].controller == seat and not lane[0].attack_eligible,
				"seat %d's service ball is its own and not yet an attack" % seat)
	for seat in [1, 2]:
		check(not game._ball_waiting(seat), "seat %d with a ball was not served" % seat)
	announced.sort()
	check(announced == [3, 4], "service announced for seats 3 and 4 (%s)" % [announced])


## The eight-ball cap holds: an empty corner waits while the table is full
## and is served once a ball leaves.
func test_service_waits_at_the_ball_cap() -> void:
	build_world()
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	for seat in [1, 2, 3]:
		_caged_ball(seat)
	# Five more on their way back to seats 1 to 3 fill the table.
	for i in MatchRules.BALL_CAP - 3:
		game._returning.append({"seat": 1 + i % 3, "timer": 60.0})
	await step(Game.SERVICE_WAIT + 1.0)
	check(not game._ball_waiting(4), "seat 4 waits while the table is full")
	game._returning.pop_back()
	await step(0.5)
	check(game._ball_waiting(4), "and is served when there is room")


func test_practice_never_serves_the_empty_corners() -> void:
	build_world()
	game.start_practice(1)
	for i in 4:
		await step(Game.COUNTDOWN + Game.SERVICE_WAIT)
		var tokens := game.balls.size() + game._returning.size()
		check(tokens == 1, "practice keeps one ball (%d)" % tokens)


func _hold_left_flipper(seat: int) -> Flipper:
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var holder := Holder.new(seat)
	holder.hold_side = "left"
	game.computers[seat] = holder
	var f: Flipper = table.flippers[seat]["left"]
	await step(0.2)
	return f


func test_a_trapped_ball_beside_a_held_flipper_is_not_a_cradle() -> void:
	build_world()
	var f := await _hold_left_flipper(1)
	# Cage a ball two centimetres off the raised bat's field side, close to
	# the pivot but not resting on the flipper.
	var up := TableGeometry.inward(1)
	var side := 1.0
	var probe := f.global_transform.basis * Vector3(0.0, 0.0, 1.0)
	if probe.x * up.x + probe.z * up.y < 0.0:
		side = -1.0
	var at := f.global_transform * Vector3(f.length * 0.4, 0.0, side * (Flipper.BASE_RADIUS + TableGeometry.BALL_RADIUS + 0.02))
	at.y = TableGeometry.surface_point(Vector2(at.x, at.z), TableGeometry.BALL_RADIUS + 0.001).y
	var cage := StaticBody3D.new()
	world.add_child(cage)
	for offset: Vector3 in [Vector3(0.02, 0, 0), Vector3(-0.02, 0, 0), Vector3(0, 0, 0.02), Vector3(0, 0, -0.02)]:
		var wall := CollisionShape3D.new()
		var box := BoxShape3D.new()
		box.size = Vector3(0.004 if offset.x != 0.0 else 0.044, 0.06, 0.004 if offset.z != 0.0 else 0.044)
		wall.shape = box
		wall.position = at + offset
		cage.add_child(wall)
	var ball := spawn_ball(at)
	await step(Game.STUCK_TIME + 0.5)
	check(not is_instance_valid(ball), "a ball trapped near a held flipper is still recovered")



func test_a_return_waits_while_the_shooter_channel_is_occupied() -> void:
	build_world()
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	# A weakly launched ball still climbing the upper part of seat 1's lane.
	var lane_s := TableGeometry.ROW_HALF + TableGeometry.LANE_WIDTH * 0.5
	var climbing := spawn_ball(TableGeometry.local_point(1, 0.42, lane_s, TableGeometry.BALL_RADIUS + 0.001))
	climbing.freeze = true
	game._returning.append({"seat": 1, "timer": 0.0})
	await step(0.1)
	check(game.balls.size() == 1, "no second ball was fed into the channel (%d balls)" % game.balls.size())


func test_a_ball_rocking_on_a_held_flipper_is_not_a_cradle() -> void:
	build_world()
	var f: Flipper = table.flippers[1]["left"]
	f.pressed = true
	f.progress = 1.0
	var at := f.global_transform * Vector3(f.length * 0.4, 0.0, 0.03)
	var ball := spawn_ball(at)
	ball.freeze = true
	# Rock ±2 mm: never 5 mm from the start, but far more than 5 mm of travel.
	var cradled := false
	for i in int(Game.CRADLE_TIME * 2.0 / 0.01):
		ball.flipper_contact = f
		ball.global_position = at + Vector3(0.002 if i % 2 == 0 else -0.002, 0.0, 0.0)
		cradled = game._cradled(ball, 0.01) or cradled
	check(not cradled, "a rocking ball is not cradled")


func test_a_ball_against_a_held_flipper_pivot_is_not_a_cradle() -> void:
	build_world()
	var f: Flipper = table.flippers[1]["left"]
	f.pressed = true
	f.progress = 1.0
	# Behind the pivot, away from the bat.
	var at := f.global_transform * Vector3(-(Flipper.BASE_RADIUS + TableGeometry.BALL_RADIUS), 0.0, 0.0)
	var ball := spawn_ball(at)
	ball.freeze = true
	var cradled := false
	for i in int(Game.CRADLE_TIME * 2.0 / 0.01):
		ball.flipper_contact = f
		cradled = game._cradled(ball, 0.01) or cradled
	check(not cradled, "a ball wedged on the pivot is not cradled")


func test_the_match_end_does_not_fire_a_charged_plunger() -> void:
	build_world()
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var holder := Holder.new(1)
	holder.hold_launch = true
	game.computers[1] = holder
	var plunger: Plunger = table.plungers[1]
	await step(0.3)
	check(plunger.is_pulling(), "the seat is drawing the plunger")
	game._finish()
	await step(0.2)
	check(not plunger.is_firing() and plunger.compression > 0.0, "the plunger stays drawn during Results")
