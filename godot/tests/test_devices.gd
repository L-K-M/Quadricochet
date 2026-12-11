extends TestCase
## The hardware that sets the new tables apart, driven by real shots in
## seat 1's corner: captive balls, rollover lanes with lane change,
## kickbacks, standup banks, the up-post and the crypt behind its
## gravestones. Every table's adventure can also be completed.

var _features: Array[Array] = []


func _build(design: TableDesign) -> void:
	world = Node3D.new()
	tree.root.add_child(world)
	palette = Palette.new(design)
	table = Table.new()
	world.add_child(table)
	table.build(palette, design)
	game = Game.new()
	world.add_child(game)
	game.setup(palette, table)
	game.rules = MatchRules.new(MatchRules.Mode.COMPETITIVE, design.rules)
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	_features.clear()
	table.feature.connect(func(kind: StringName, seat: int, ball: Ball) -> void: _features.append([kind, seat, ball]))


func _release() -> void:
	cleanup()
	await tree.process_frame


## A ball on seat 1's board at `from`, rolling toward `toward` at `speed`.
func _shoot(from: Vector2, toward: Vector2, speed: float) -> Ball:
	var a := TableGeometry.local_point(1, from.x, from.y, TableGeometry.BALL_RADIUS + 0.001)
	var b := TableGeometry.local_point(1, toward.x, toward.y, TableGeometry.BALL_RADIUS + 0.001)
	var ball := spawn_ball(a, (b - a).normalized() * speed)
	ball.controller = 1
	return ball


func _count(kind: StringName, ball: Ball = null) -> int:
	var n := 0
	for f in _features:
		if f[0] == kind and f[1] == 1 and (ball == null or f[2] == ball):
			n += 1
	return n


func _local(ball: Ball) -> Vector2:
	return TableGeometry.world_to_local(1, Vector2(ball.global_position.x, ball.global_position.z))


func _remove(ball: Variant) -> void:
	if is_instance_valid(ball):
		game.balls.erase(ball)
		ball.queue_free()


func _device(kind: Variant) -> Node:
	for device: Node in table.devices:
		if is_instance_of(device, kind) and device.name.ends_with("1"):
			return device
	return null


func test_every_adventure_can_be_completed() -> void:
	for design in Designs.all():
		var rules := MatchRules.new(MatchRules.Mode.COMPETITIVE, design.rules)
		for stage: Dictionary in design.rules.stages:
			for i in int(stage["count"]):
				rules.score_feature(stage["shot"], 2)
		check(rules.adventure_jackpots[2] == 1, "%s: the third beat pays the jackpot" % design.id())
		var paid := rules.ledger.filter(func(e: Dictionary) -> bool:
			return e["seat"] == 2 and e["reason"] == design.rules.jackpot_reason)
		check(paid.size() == 1 and paid[0]["points"] == design.rules.jackpot_points,
			"%s: jackpot of %d paid (%s)" % [design.id(), design.rules.jackpot_points, paid])


func test_the_idol_stone_scores_a_firm_strike_and_relights_the_kickback() -> void:
	_build(JaguarDesign.new())
	var kickback: Kickback = _device(Kickback)
	kickback.armed = false
	var inward := JaguarDesign.CAPTIVE_AIM.normalized()
	var mouth := JaguarDesign.CAPTIVE_MOUTH
	var tap := _shoot(mouth - inward * 0.07, mouth, 0.35)
	await step(1.5)
	check(_count(&"captive") == 0, "a tap rolls the idol stone back without scoring")
	_remove(tap)
	await step(1.0)
	var strike := _shoot(mouth - inward * 0.12, mouth, 1.6)
	await step(1.5)
	check(_count(&"captive", strike) == 1, "a firm strike scores for the striking ball (%d)" % _count(&"captive"))
	check(kickback.armed, "the strike relit the kickback")
	await _release()


func test_a_ball_in_the_temple_scoop_scores_the_scoop() -> void:
	_build(JaguarDesign.new())
	var saucer: Saucer = table.saucers[1]
	var ball := spawn_ball(saucer.global_position + Vector3(0.0, TableGeometry.BALL_RADIUS + 0.001, 0.0))
	ball.controller = 1
	await step(1.0)
	check(_count(&"scoop", ball) == 1, "the scoop scored the ball it caught (%d)" % _count(&"scoop"))
	_remove(ball)
	await _release()


func test_glyph_lanes_light_shift_with_the_flippers_and_complete() -> void:
	_build(JaguarDesign.new())
	var lanes: RolloverLanes = table.progress[1]
	var pitch := RolloverLanes.LANE_WIDTH + RolloverLanes.GUIDE_T
	var bottom := JaguarDesign.LANES_BOTTOM
	var centre := func(i: int) -> float: return bottom.y + pitch * (float(i) - 1.0)
	var top := bottom.x + RolloverLanes.LENGTH + 0.02
	var ball := _shoot(Vector2(top, centre.call(0)), Vector2(bottom.x, centre.call(0)), 0.5)
	await step(0.6)
	check(lanes.lit_count() == 1 and _count(&"rollover") == 1, "a ball down a lane lights it (%d)" % lanes.lit_count())
	_remove(ball)
	var before := lanes._lit.duplicate()
	var flipper: Flipper = table.flippers[1]["right"]
	flipper.pressed = true
	await step(0.05)
	flipper.pressed = false
	await step(0.05)
	# +s is the player's right in seat 1's frame, and lanes are numbered
	# along +s, so the right flipper moves the lit lane one to the right.
	check(before[0] and not before[1] and not before[2] and not lanes._lit[0] and lanes._lit[1] and not lanes._lit[2],
		"the right flipper moved the lit lane right (%s -> %s)" % [before, lanes._lit])
	for i in 3:
		if lanes._lit[i]:
			continue
		ball = _shoot(Vector2(top, centre.call(i)), Vector2(bottom.x, centre.call(i)), 0.5)
		await step(0.6)
		_remove(ball)
	check(_count(&"glyphs") == 1, "lighting all three completes the glyphs (%d)" % _count(&"glyphs"))
	await step(RolloverLanes.FLASH + 0.1)
	check(lanes.lit_count() == 0, "the lanes clear after the completion flash")
	await _release()


func test_kickback_returns_one_outlane_ball_then_waits_for_a_relight() -> void:
	_build(JaguarDesign.new())
	var kickback: Kickback = _device(Kickback)
	var k := JaguarDesign.KICKBACK
	var saved := _shoot(Vector2(k.x + 0.08, k.y), k, 0.6)
	var highest := 0.0
	for i in int(1.2 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if is_instance_valid(saved):
			highest = maxf(highest, _local(saved).x)
	check(_count(&"kickback", saved) == 1 and not kickback.armed, "the lit kickback fired once")
	check(highest > k.x + 0.2, "the kick sent the ball back up the lane (reached u %.2f)" % highest)
	_remove(saved)
	var lost := _shoot(Vector2(k.x + 0.08, k.y), k, 0.6)
	await step(1.0)
	check(_count(&"kickback") == 1, "an unlit kickback lets the next ball go")
	_remove(lost)
	await _release()


func test_rivet_standups_light_once_and_complete_the_bank() -> void:
	_build(ColossusDesign.new())
	var rivets: StandupBank = table.progress[1]
	var along := (ColossusDesign.RIVET_HIGH - ColossusDesign.RIVET_LOW).normalized()
	var facing := Vector2(-along.y, along.x)
	var length := ColossusDesign.RIVET_LOW.distance_to(ColossusDesign.RIVET_HIGH)
	for i in 4:
		var at := ColossusDesign.RIVET_LOW + along * (0.0175 + 0.035 * float(i)) * (length / 0.14)
		var ball := _shoot(at + facing * 0.09, at, 1.0)
		await step(0.4)
		_remove(ball)
		check(rivets.lit_count() == i + 1, "rivet %d lit (%d lit)" % [i + 1, rivets.lit_count()])
		if i == 0:
			ball = _shoot(at + facing * 0.09, at, 1.0)
			await step(0.4)
			_remove(ball)
			check(_count(&"standup") == 1, "a lit rivet does not score again")
	check(_count(&"standup") == 4 and _count(&"rivets") == 1, "four rivets complete the bank (%d, %d)" % [_count(&"standup"), _count(&"rivets")])
	await _release()


func test_wire_ramp_is_made_and_raises_the_up_post() -> void:
	_build(ColossusDesign.new())
	var post: UpPost = _device(UpPost)
	var entry := Vector2(ColossusDesign.RAMP_ENTRY_U, ColossusDesign.RAMP_ENTRY_S)
	var ball := _shoot(entry - Vector2(0.08, 0.0), entry, 2.3)
	ball.linear_velocity.y = 0.25
	var inlane := false
	for i in int(2.5 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if is_instance_valid(ball):
			var l := _local(ball)
			inlane = inlane or (l.x < 0.4 and l.x > 0.2 and l.y > 0.2)
	check(_count(&"ramp", ball) == 1, "a firm shot makes the wire ramp")
	check(post.is_up(), "the made ramp raised the post between the flippers")
	check(inlane and is_instance_valid(ball), "the ramp returned the ball through the inner inlane, still in play")
	_remove(ball)
	await _release()


func test_wire_ramp_crossfire_reaches_the_opposite_stem_and_raises_only_the_shooters_post() -> void:
	for seat in TableGeometry.SEATS:
		_build(ColossusDesign.new())
		var routes := table.routes
		var target: int = RampRoutes.OPPOSITE[seat]
		table.spinners[seat].flicked.emit()
		await step(Diverter.OPEN_TIME + 0.05)
		var entry := TableGeometry.local_point(seat, ColossusDesign.RAMP_ENTRY_U - 0.08,
			ColossusDesign.RAMP_ENTRY_S, TableGeometry.BALL_RADIUS + 0.001)
		var up := TableGeometry.inward(seat) * 2.3
		var ball := spawn_ball(entry, Vector3(up.x, 0.25, up.y))
		ball.controller = seat
		var descended := false
		var arrived := false
		for i in int(6.0 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			if not is_instance_valid(ball):
				break
			descended = descended or routes.on_stem(target, ball)
			var p := ball.global_position
			var local := TableGeometry.world_to_local(target, Vector2(p.x, p.z))
			if descended and local.x < ColossusDesign.RAMP_ENTRY_U and p.y - TableGeometry.surface_height(p.x, p.z) < 0.02:
				arrived = true
				break
		check(arrived, "wire crossfire from %d reached %d's playfield" % [seat, target])
		var awards := game.rules.ledger.filter(func(e: Dictionary) -> bool: return e["reason"] == &"ramp")
		check(awards.size() == 1 and awards[0]["seat"] == seat, "seat %d scored the wire ramp once" % seat)
		for corner in TableGeometry.SEATS:
			var post: UpPost = table.get_node("UpPost%d" % corner)
			check(post.is_up() == (corner == seat), "only post %d rose" % seat)
		await _release()


func test_the_up_post_saves_a_centre_drain_and_never_rises_into_a_ball() -> void:
	_build(ColossusDesign.new())
	var post: UpPost = _device(UpPost)
	var at := ColossusDesign.POST
	var sitting := _shoot(at, at + Vector2(0.1, 0.0), 0.0)
	post.raise()
	await step(0.2)
	check(not post.is_up(), "the post waits while a ball is over it")
	_remove(sitting)
	await step(0.2)
	check(post.is_up(), "the post rises once the ball has gone")
	post.reset()
	post.raise()
	await step(UpPost.RISE_TIME * 0.4)
	check(post._height > 0.0 and not post.is_up(), "the post is part way up")
	var arriving := spawn_ball(TableGeometry.local_point(1, at.x + UpPost.RADIUS + TableGeometry.BALL_RADIUS + 0.001,
		at.y, TableGeometry.BALL_RADIUS + 0.001))
	arriving.freeze = true
	await step(0.1)
	check(post._height == 0.0, "a ball arriving during the rise sends the post back down (height %.2f)" % post._height)
	_remove(arriving)
	await step(0.2)
	check(post.is_up(), "the post rises again once the ball has gone")
	post.reset()
	var flying := spawn_ball(TableGeometry.local_point(1, at.x, at.y, 0.1))
	flying.freeze = true
	post.raise()
	await step(0.1)
	check(post.is_up(), "a ball flying high over the post does not hold it down")
	_remove(flying)
	var ball := _shoot(Vector2(at.x + 0.12, at.y), at, 0.8)
	var lowest := 1.0
	for i in int(1.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if is_instance_valid(ball):
			lowest = minf(lowest, _local(ball).x)
	check(is_instance_valid(ball) and lowest > at.x - 0.01, "the raised post stopped a ball down the middle (lowest u %.3f)" % lowest)
	_remove(ball)
	await step(UpPost.UP_SECONDS)
	check(not post.is_up(), "the post drops after its time")
	await _release()


func test_the_crypt_opens_only_behind_fallen_gravestones() -> void:
	_build(ManorDesign.new())
	var graves: DropTargetBank = table.progress[1]
	var mouth := Vector2(ManorDesign.CRYPT_MOUTH_U, ManorDesign.CRYPT_S)
	var blocked := _shoot(mouth - Vector2(0.1, 0.0), mouth + Vector2(0.05, 0.0), 1.2)
	var deepest := 0.0
	for i in int(1.0 * Engine.physics_ticks_per_second):
		await tree.physics_frame
		if is_instance_valid(blocked):
			deepest = maxf(deepest, _local(blocked).x)
	check(_count(&"crypt") == 0 and deepest < ManorDesign.CRYPT_MOUTH_U,
		"standing gravestones wall the crypt in (reached u %.3f)" % deepest)
	_remove(blocked)
	await step(0.3)
	for p: Vector2 in ManorDesign.GRAVES:
		if graves.all_down():
			break
		var ball := _shoot(p - Vector2(0.1, 0.0), p, 1.0)
		await step(0.3)
		_remove(ball)
	check(graves.all_down() and _count(&"bank") == 1, "three stones knocked down (%d down)" % graves.down_count())
	var entering := _shoot(mouth - Vector2(0.1, 0.0), mouth + Vector2(0.05, 0.0), 1.0)
	await step(0.8)
	check(_count(&"crypt", entering) == 1, "a ball through the open crypt mouth reaches the scoop")
	check(graves.all_down(), "the stones stay down")
	await _release()


func test_the_stones_stay_down_while_a_ball_is_in_the_crypt() -> void:
	_build(ManorDesign.new())
	var graves: DropTargetBank = table.progress[1]
	for p: Vector2 in ManorDesign.GRAVES:
		var ball := _shoot(p - Vector2(0.1, 0.0), p, 1.0)
		await step(0.3)
		_remove(ball)
	check(graves.all_down(), "the stones fell")
	graves.reset_delay = 0.5
	graves._reset_timer = 0.5
	var inside := spawn_ball(TableGeometry.local_point(1, 0.83, ManorDesign.CRYPT_S - 0.03, TableGeometry.BALL_RADIUS + 0.001))
	inside.freeze = true
	await step(1.0)
	check(graves.all_down(), "a ball in the crypt keeps the stones down past their reset")
	_remove(inside)
	await step(1.0)
	check(graves.down_count() == 0, "the stones rise once the crypt is empty")
	await _release()


func test_the_stair_spinner_spins_between_its_posts() -> void:
	_build(ManorDesign.new())
	var turns := [0]
	table.spun.connect(func(seat: int, driver: int, _at: Vector3) -> void:
		if seat == 1 and driver == 1:
			turns[0] += 1)
	var at := ManorDesign.SPINNER
	var ball := _shoot(at - Vector2(0.12, 0.0), at + Vector2(0.1, 0.0), 1.8)
	await step(1.0)
	check(turns[0] >= 3, "a shot through the stair spins it (%d turns)" % turns[0])
	_remove(ball)
	await _release()


func test_observatory_lanes_dial_and_scoop_pay_the_eclipse() -> void:
	_build(ObservatoryDesign.new())
	var pitch := RolloverLanes.LANE_WIDTH + RolloverLanes.GUIDE_T
	for i in [-1, 0, 1]:
		var at := ObservatoryDesign.LANES + Vector2(0.0, i * pitch)
		var ball := _shoot(at + Vector2(RolloverLanes.LENGTH + 0.02, 0.0), at, 0.6)
		await step(0.3)
		_remove(ball)
	check(game.locks[1].is_open(), "the full star chart lights the observatory lock")
	var dial := ObservatoryDesign.DIAL
	var shot := _shoot(dial - table.lower_frame.x * 0.08, dial, 2.0)
	await step(0.8)
	_remove(shot)
	check(game.rules.adventure_next_stage(1) == &"eclipse", "the dial aligns the planets")
	var scoop := ObservatoryDesign.SCOOP
	shot = _shoot(scoop - Vector2(0.055, 0.0), scoop, 0.7)
	await step(0.6)
	check(game.rules.adventure_jackpots[1] == 1, "sinking the scoop pays the eclipse")
	await _release()


func test_express_signals_steam_and_wheel_pay_the_summit() -> void:
	_build(ExpressDesign.new())
	for p: Vector2 in ExpressDesign.SIGNALS:
		var ball := _shoot(p + Vector2(-0.09, 0.06), p, 1.2)
		await step(0.3)
		_remove(ball)
	check(game.locks[1].is_open(), "dropping the signals lights the station lock")
	for i in 4:
		var ball := _shoot(Vector2(0.43, 0.04), Vector2(0.53, 0.04), 1.2)
		await step(0.25)
		_remove(ball)
	check(game.rules.adventure_next_stage(1) == &"summit", "bumper hits build steam")
	var wheel := ExpressDesign.WHEEL
	_shoot(wheel - Vector2(0.12, 0.0), wheel, 2.0)
	await step(1.0)
	check(game.rules.adventure_jackpots[1] == 1, "the wheel pays the summit")
	await _release()
