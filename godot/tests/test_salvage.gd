extends TestCase
## Midnight Salvage adventure rules: spinner, drop target, ramp, jackpot.

var SALVAGE := TableRules.midnight_salvage()


func _salvage_sequence(rules: MatchRules, seat: int) -> void:
	rules.score_feature(&"spinner", seat)
	rules.score_feature(&"target", seat)
	rules.score_feature(&"ramp", seat)


func test_sequence_wrong_shots_pay_and_repeat() -> void:
	var rules := MatchRules.new()
	var events: Array[Dictionary] = []
	rules.adventure_beat.connect(func(seat: int, stage: StringName, final: bool, expires_at: float) -> void:
		events.append({"seat": seat, "stage": stage, "final": final, "expires_at": expires_at}))

	check(rules.adventure_next_stage(1) == &"find_wreck", "seat 1 starts looking for the wreck")
	var hud: Dictionary = rules.adventure_progress(1)
	check(hud["title"] == "Midnight Salvage" and hud["stage_name"] == "Find the wreck" and hud["shot"] == &"spinner",
		"the HUD query names the first beat and its physical shot")
	rules.score_feature(&"target", 1)
	rules.score_feature(&"ramp", 1)
	rules.score_feature(&"spinner", 0)
	check(rules.adventure_steps[1] == 0 and events.is_empty(), "wrong and neutral shots leave the sequence untouched")

	rules.score_feature(&"spinner", 1)
	check(rules.adventure_steps[1] == 1 and rules.adventure_next_stage(1) == &"wake_deep", "a spin finds the wreck")
	check(events.size() == 1 and events[0]["stage"] == &"find_wreck" and not events[0]["final"], "the first beat is signalled")
	rules.score_feature(&"spinner", 1)
	check(rules.adventure_steps[1] == 1 and events.size() == 1, "repeating the old shot does not skip a beat")
	rules.score_feature(&"pop", 1)
	rules.score_feature(&"target", 1)
	check(rules.adventure_steps[1] == 2 and rules.adventure_progress(1)["stage_name"] == "Raise the bell",
		"an unrelated shot neither resets nor advances; the drop target wakes the deep")
	var before: int = rules.scores[1]
	rules.score_feature(&"ramp", 1)
	check(rules.scores[1] - before == 750 + SALVAGE.jackpot_points,
		"the ramp return pays ordinary points plus the salvage jackpot")
	check(rules.ledger[rules.ledger.size() - 2]["reason"] == &"ramp"
		and rules.ledger.back() == {"seat": 1, "points": SALVAGE.jackpot_points, "reason": SALVAGE.jackpot_reason},
		"the ledger records the physical ramp and then the seat's jackpot")
	check(events.size() == 3 and events[2]["seat"] == 1 and events[2]["stage"] == &"raise_bell" and events[2]["final"],
		"the final bell beat is signalled for the completing seat only")
	check(rules.adventure_steps[1] == 0 and rules.adventure_jackpots[1] == 1 and rules.adventure_jackpot_total == 1,
		"completion starts the adventure over")

	_salvage_sequence(rules, 1)
	check(rules.adventure_jackpots[1] == 2 and rules.adventure_jackpot_total == 2, "the whole adventure is repeatable")
	var reasons: Array[StringName] = []
	for entry in rules.ledger:
		reasons.append(entry["reason"])
	check(reasons.count(SALVAGE.jackpot_reason) == 2, "each repeat adds its own ledger event")


func test_interleaved_seats_have_independent_progress_and_ties() -> void:
	var rules := MatchRules.new()
	rules.score_feature(&"spinner", 1)
	rules.score_feature(&"spinner", 2)
	check(rules.adventure_steps[1] == 1 and rules.adventure_steps[2] == 1, "simultaneous multiball ownership is tracked per seat")
	rules.score_feature(&"target", 2)
	rules.score_feature(&"target", 1)
	check(rules.adventure_steps[1] == 2 and rules.adventure_steps[2] == 2, "interleaving does not share or overwrite progress")
	rules.score_feature(&"ramp", 1)
	check(rules.adventure_jackpots[1] == 1 and rules.adventure_jackpots[2] == 0, "the first ramp pays only its own seat")
	check(rules.scores[2] == 350, "the second seat keeps only its ordinary shot points until it finishes")
	rules.score_feature(&"ramp", 2)
	check(rules.adventure_jackpots[2] == 1 and rules.scores[1] == rules.scores[2], "the second completion is also paid in full")
	var tied := rules.winners()
	check(tied.size() == 2 and tied.has(1) and tied.has(2), "equal completions remain a shared win")


func test_same_tick_duplicate_shots_do_not_skip_or_double_pay() -> void:
	var rules := MatchRules.new()
	rules.tick(20.0)
	# These calls share rules.elapsed, as simultaneous multiball switch events do.
	rules.score_feature(&"spinner", 3)
	rules.score_feature(&"spinner", 3)
	check(rules.adventure_steps[3] == 1, "two same-tick spins cannot jump past the drop target")
	rules.score_feature(&"target", 3)
	rules.score_feature(&"target", 3)
	check(rules.adventure_steps[3] == 2, "two same-tick target hits cannot jump to payment")
	rules.score_feature(&"ramp", 3)
	rules.score_feature(&"ramp", 3)
	check(rules.adventure_jackpots[3] == 1 and rules.adventure_jackpot_total == 1,
		"the completed sequence pays once; the repeated ramp starts no extra award")
	check(rules.adventure_steps[3] == 0, "the finished seat is back at the first objective")


func test_competitive_and_solo_modes_pay_and_preserve_score_attack_jackpots() -> void:
	for mode in [MatchRules.Mode.COMPETITIVE, MatchRules.Mode.PRACTICE, MatchRules.Mode.SCORE_ATTACK]:
		var rules := MatchRules.new(mode)
		_salvage_sequence(rules, 4)
		check(rules.adventure_jackpots[4] == 1, "Midnight Salvage pays in mode %s" % mode)
		check(rules.scores[4] == 1100 + SALVAGE.jackpot_points, "only ordinary shot points plus the adventure jackpot score")

	var attack := MatchRules.new(MatchRules.Mode.SCORE_ATTACK)
	attack.score_feature(&"spinner", 2)
	attack.score_feature(&"target", 2)
	attack.score_feature(&"ramp", 2)
	for i in 3:
		attack.score_feature(&"pop", 2)
	for i in 2:
		attack.score_feature(&"spinner", 2)
	check(attack.adventure_jackpots[2] == 1 and attack.jackpots == 1, "Score Attack keeps its separate variety jackpot")
	var saw_old := false
	var saw_salvage := false
	for entry in attack.ledger:
		saw_old = saw_old or entry["reason"] == &"jackpot"
		saw_salvage = saw_salvage or entry["reason"] == SALVAGE.jackpot_reason
	check(saw_old and saw_salvage, "both jackpot reasons appear in the ledger")


func test_hero_show_expires_on_the_rules_clock() -> void:
	var rules := MatchRules.new(MatchRules.Mode.PRACTICE)
	rules.tick(10.0)
	rules.score_feature(&"spinner", 2)
	var early: Dictionary = rules.hero_show()
	check(early["seat"] == 2 and early["stage"] == &"find_wreck" and not early["final"],
		"the hero query reports the last active seat and completed beat")
	rules.score_feature(&"target", 2)
	rules.score_feature(&"ramp", 2)
	var hero: Dictionary = rules.hero_show()
	check(hero["stage"] == &"raise_bell" and hero["final"] and hero["expires_at"] == 14.0,
		"the final bell show replaces earlier beats")
	rules.tick(MatchRules.HERO_SHOW_SECONDS - 0.01)
	check(not rules.hero_show().is_empty(), "the show survives until its expiry")
	rules.score_feature(&"spinner", 1)
	check(rules.hero_show()["final"] and rules.adventure_steps[1] == 1, "another seat can advance during the jackpot reveal")
	rules.tick(0.01)
	check(rules.hero_show().is_empty(), "the final show expires exactly by rules.elapsed")


func test_game_forwards_beats_blocks_menu_progress_and_resets() -> void:
	build_world()
	var events: Array[Dictionary] = []
	game.adventure_beat.connect(func(seat: int, stage: StringName, final: bool, expires_at: float) -> void:
		events.append({"seat": seat, "stage": stage, "final": final, "expires_at": expires_at}))
	var menu_ball := spawn_ball(Vector3.ZERO)
	table.spun.emit(1, 1, menu_ball.global_position)
	check(game.rules.adventure_steps[1] == 0 and events.is_empty(), "lobby/menu switch noise cannot advance the adventure")

	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.start_score_attack(1)
	await step(Game.COUNTDOWN + 0.1)
	var ball := game.balls[0]
	var reasons: Array[StringName] = []
	game.scored.connect(func(_seat: int, _points: int, reason: StringName, _at: Vector3) -> void:
		reasons.append(reason))
	table.spun.emit(1, 1, ball.global_position)
	table.banks[1].target_hit(0, ball)
	await step(DropTargetBank.FALL_DELAY + 0.01)
	table.ramps[1].made.emit(ball)
	check(events.size() == 2, "the local beacon switch does not award a ramp")
	table.routes.made.emit(1, ball, Diverter.Route.RETURN)
	check(events.size() == 3 and events[2]["seat"] == 1 and events[2]["stage"] == &"raise_bell" and events[2]["final"],
		"physical device signals forward the three beats through Game")
	check(reasons.has(SALVAGE.jackpot_reason), "the jackpot reaches the existing scored signal")
	check(game.rules.adventure_jackpots[1] == 1 and game.rules.hero_show()["final"], "the active rules expose completion")

	game.rematch()
	check(game.rules.adventure_steps[1] == 0 and game.rules.adventure_jackpots[1] == 0 and game.rules.hero_show().is_empty(),
		"a retry gets a fresh adventure ledger, progress and hero show")


func test_multiball_salvage_uses_actual_switches() -> void:
	build_world()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var start := TableGeometry.local_point(1, SalvageDesign.RAMP_ENTRY_U - 0.08, SalvageDesign.RAMP_ENTRY_S, TableGeometry.BALL_RADIUS + 0.001)
	var up_lane := TableGeometry.inward(1) * 2.3
	var ramp_ball := spawn_ball(start, Vector3(up_lane.x, 0.25, up_lane.y))
	ramp_ball.controller = 1
	var beacon := []
	table.ramps[1].made.connect(func(ball: Ball) -> void: beacon.append(ball.serial))
	var serial := ramp_ball.serial
	# One ball winds the spinner and climbs the long return ramp. A second
	# strikes a drop target while the first is still rounding the bend.
	await step(0.20)
	check(game.rules.adventure_steps[1] == 1, "the passing ball winds the physical sonar spinner")
	var face: StaticBody3D = table.banks[1]._targets[0]
	var shot := spawn_ball(face.global_transform * Vector3(0, TableGeometry.BALL_RADIUS, 0.030), -face.global_transform.basis.z * 1.8)
	shot.controller = 1
	await step(1.8)
	check(beacon == [serial], "the RETURN shot triggered the dock beacon once")
	check(game.rules.adventure_jackpots[1] == 1, "two physical balls finish one salvage in switch order")


func test_rail_keeps_the_bell_callout_while_another_seat_advances() -> void:
	build_world()
	var front := Front.new()
	front.game = game
	game.rules.adventure_beat.connect(front._on_adventure)
	_salvage_sequence(game.rules, 4)
	check(front._notice.begins_with("Green raised the bell"), "the completing seat's bell is called on the rail")
	game.rules.score_feature(&"spinner", 2)
	check(front._notice.begins_with("Green raised the bell"),
		"another seat's ordinary beat waits for the bell reveal (got '%s')" % front._notice)
	game.rules.elapsed += MatchRules.HERO_SHOW_SECONDS
	game.rules.score_feature(&"target", 2)
	check(front._notice.begins_with("Teal woke the kraken"), "ordinary beats are called again once the reveal ends")
	front.free()


const DRESSING_LAYER := 1 << 19


## The salvage toys are visual only, so they must never appear to pass
## through a moving bat or a ball rolling on the playfield.
func test_salvage_dressing_clears_flippers_and_rolling_balls() -> void:
	build_world()
	_add_dressing_probe()
	await step(0.01)
	var space := world.get_world_3d().direct_space_state
	var hits := {}
	for i in int(1.2 * Engine.physics_ticks_per_second):
		for seat in TableGeometry.SEATS:
			for f: Flipper in table.flippers[seat].values():
				f.pressed = (i / 60) % 2 == 0
		await tree.physics_frame
		for seat in TableGeometry.SEATS:
			for key: String in table.flippers[seat]:
				var f: Flipper = table.flippers[seat][key]
				for child in f.get_children():
					if child is CollisionShape3D and _touches(space, child.shape, child.global_transform, DRESSING_LAYER):
						hits["seat %d %s flipper" % [seat, key]] = true
	for seat in TableGeometry.SEATS:
		for f: Flipper in table.flippers[seat].values():
			f.pressed = false
	await step(0.2)

	var probe := SphereShape3D.new()
	probe.radius = TableGeometry.BALL_RADIUS - 0.0005
	# [name, seat-local start (u, s), speed up the field]
	var routes := [
		["down the outer wall", Vector2(0.68, -(TableGeometry.ROW_HALF - TableGeometry.BALL_RADIUS - 0.001)), 0.0],
		["down beside the ramp climb", Vector2(0.72, -0.205), 0.0],
		["up the field inside the ramp", Vector2(0.48, -0.12), 1.6],
		["up the spinner lane", Vector2(SalvageDesign.RAMP_ENTRY_U - 0.08, SalvageDesign.RAMP_ENTRY_S + 0.015), 2.3],
	]
	for route: Array in routes:
		var balls := {}
		for seat in TableGeometry.SEATS:
			var at := TableGeometry.local_point(seat, route[1].x, route[1].y)
			at.y = Playfield.height_at(at.x, at.z) + TableGeometry.BALL_RADIUS + 0.006
			check(not _touches(space, probe, Transform3D(Basis.IDENTITY, at), 1),
				"the %s start must not overlap table geometry at seat %d" % [route[0], seat])
			var v: Vector2 = TableGeometry.inward(seat) * float(route[2])
			balls[seat] = spawn_ball(at, Vector3(v.x, 0.0, v.y))
		for i in int(2.0 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			for seat: int in balls:
				var ball: Ball = balls[seat]
				if is_instance_valid(ball) and _touches(space, probe, Transform3D(Basis.IDENTITY, ball.global_position), DRESSING_LAYER):
					hits["seat %d ball %s" % [seat, route[0]]] = true
		for ball: Ball in balls.values():
			if is_instance_valid(ball):
				game.balls.erase(ball)
				ball.queue_free()
		await step(0.01)
	check(hits.is_empty(), "salvage dressing intersects: %s" % ", ".join(PackedStringArray(hits.keys())))


## A body on a layer no ball or sensor collides with, carrying the visual
## salvage meshes, so shape queries can find overlaps. The spinner's wire
## axle posts predate the salvage toys and stand at the lane edges, so
## they are not part of this check.
func _add_dressing_probe() -> void:
	var faces := PackedVector3Array()
	for seat in TableGeometry.SEATS:
		var spinner: Spinner = table.spinners[seat]
		for part in ["SalvageDriveFrame", "BrassPropeller"]:
			var mi: MeshInstance3D = spinner.get_node(part)
			_append_faces(faces, mi.mesh, mi.global_transform)
		var ramp: Ramp = table.ramps[seat]
		_append_faces(faces, ramp._dock_mesh, ramp.global_transform)
		var beacon: MeshInstance3D = ramp.get_node("AmberBeacon")
		_append_faces(faces, beacon.mesh, beacon.global_transform)
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(faces)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	var body := StaticBody3D.new()
	body.collision_layer = DRESSING_LAYER
	body.collision_mask = 0
	body.add_child(collider)
	world.add_child(body)


func _append_faces(out: PackedVector3Array, mesh: Mesh, xf: Transform3D) -> void:
	for v in mesh.get_faces():
		out.append(xf * v)


func _touches(space: PhysicsDirectSpaceState3D, shape: Shape3D, xf: Transform3D, mask: int) -> bool:
	var query := PhysicsShapeQueryParameters3D.new()
	query.shape = shape
	query.transform = xf
	query.collision_mask = mask
	return not space.intersect_shape(query, 1).is_empty()
