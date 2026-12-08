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
