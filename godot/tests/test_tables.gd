extends TestCase
## Every table on the cabinet keeps the shared contract and plays: the
## corner hardware the match rules rely on exists, computer players keep
## every ball on the table, and no spot in a corner traps a ball.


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


## Free this table before the next is built, so two never share a tick.
func _release() -> void:
	cleanup()
	await tree.process_frame


func _play() -> void:
	game.rules = MatchRules.new(MatchRules.Mode.COMPETITIVE, table.design.rules)
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()


## Play for the resting-ball tests: practice rules serve no extra balls into
## the field, and every stuck-ball recovery is recorded, so a ball lifted
## out of a trap before the test measures it still fails the test.
func _play_quiet() -> Array[Vector2]:
	game.rules = MatchRules.new(MatchRules.Mode.PRACTICE, table.design.rules)
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()
	var recovered: Array[Vector2] = []
	game.recovered.connect(func(seat: int, at: Vector3) -> void:
		recovered.append(TableGeometry.world_to_local(seat, Vector2(at.x, at.z))))
	return recovered


## A resting-ball test's ball. It retires when it drains instead of coming
## back up a shooter into a later measurement.
func _test_ball(at: Vector3) -> Ball:
	var ball := spawn_ball(at)
	ball.extra = true
	return ball


func test_every_table_keeps_the_cabinet_contract() -> void:
	var ids := {}
	for design in Designs.all():
		check(not ids.has(design.id()), "%s is listed once" % design.id())
		ids[design.id()] = true
		var r := design.rules
		check(r.stages.size() == 3, "%s has three adventure beats" % design.id())
		check(r.hurry_shots.size() == 4 and r.jackpot_goals.size() == 4, "%s has four Score Attack shots and goals" % design.id())
		for stage: Dictionary in r.stages:
			check(MatchRules.POINTS.has(stage["shot"]), "%s beat %s scores a known feature" % [design.id(), stage["id"]])
		for kind: StringName in r.hurry_shots + r.jackpot_goals.keys():
			check(MatchRules.POINTS.has(kind), "%s Score Attack shot %s is a known feature" % [design.id(), kind])
		check(MatchRules.POINTS.has(r.lock_light), "%s lights locks with a known feature" % design.id())
		check(ResourceLoader.exists(design.print_path), "%s has its printed artwork" % design.id())
		check(design.plates.size() == 2, "%s has two cabinet plates" % design.id())
		_build(design)
		var routed := design is SalvageDesign or design is ColossusDesign
		check((table.routes != null) == routed, "%s has routes only with four ramps" % design.id())
		check(table.route_lamps.size() == (4 if routed else 0), "%s has one lamp per fork" % design.id())
		for seat in TableGeometry.SEATS:
			if routed:
				var track: Ramp = table.routes._tracks[seat]
				# A bend tighter than half the trough width folds the inner
				# wall back on itself, even if a fast shot clears it.
				if seat <= 2:
					for i in track.centreline.size() - 1:
						var along := track.centreline[i + 1] - track.centreline[i]
						for wall: PackedVector2Array in track.wall_points:
							check((wall[i + 1] - wall[i]).dot(along) > 0.0,
								"%s track %d wall doubles back at %d" % [design.id(), seat, i])
				var p: Vector3 = table.saucers[seat].global_position
				var gap: float = track.nearest(Vector2(p.x, p.z))["distance"] - track.width * 0.5
				check(gap > 0.024, "%s seat %d's saucer rim clears the track" % [design.id(), seat])
			var pair: Dictionary = table.flippers[seat]
			check(pair.has("left") and pair.has("right"), "%s seat %d has lower flippers" % [design.id(), seat])
			check(table.saucers.has(seat), "%s seat %d has a lock saucer" % [design.id(), seat])
			check(table.plungers.has(seat), "%s seat %d has a shooter" % [design.id(), seat])
			check(table.progress.has(seat), "%s seat %d shows progress on its arrows" % [design.id(), seat])
		for kind: StringName in r.hurry_shots:
			check(table.shot_lamps.has(kind), "%s lights a hurry-up arrow for %s" % [design.id(), kind])
		await _release()


## Four computers for 40 seconds on each table: no ball leaves the
## cabinet, the ball count holds and the corners score.
func test_computers_keep_every_ball_on_every_table() -> void:
	for design in Designs.all():
		_build(design)
		game.start_demo()
		var escaped := 0
		var recovered := 0
		game.recovered.connect(func(_seat: int, _at: Vector3) -> void: recovered += 1)
		for i in int(40.0 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			for ball in game.balls:
				var p := ball.global_position
				if absf(p.x) > TableGeometry.HALF_WIDTH + 0.01 or absf(p.z) > TableGeometry.HALF_DEPTH + 0.01 \
						or p.y < -0.05 or p.y > Table.GLASS_Y:
					escaped += 1
					game.balls.erase(ball)
					ball.queue_free()
		var kinds := {}
		for entry in game.rules.ledger:
			kinds[entry["reason"]] = true
		check(escaped == 0, "%s: %d balls escaped the cabinet" % [design.id(), escaped])
		check(recovered <= 1, "%s: %d stuck balls were recovered" % [design.id(), recovered])
		check(kinds.size() >= 3, "%s: the computers scored several kinds of feature (%s)" % [design.id(), kinds.keys()])
		var held := 0
		for seat in TableGeometry.SEATS:
			held += table.saucers[seat].locked_count()
		check(game.balls.size() + game._returning.size() >= 4,
			"%s: balls in play or returning (%d + %d, %d locked)" % [design.id(), game.balls.size(), game._returning.size(), held])
		await _release()


## Drop still balls over a grid across seat 1's upper field and check
## every one keeps moving: over the last five seconds it travels at least
## the stuck-ball path (Game.STUCK_PATH). Path length, not displacement, so
## a ball cycling between a sling and a rail is not mistaken for resting.
func test_no_corner_spot_traps_a_resting_ball() -> void:
	for design in Designs.all():
		_build(design)
		var recovered := _play_quiet()
		var trapped: Array[String] = []
		var spots: Array[Vector2] = []
		var u := 0.40
		while u <= 1.0:
			var s := -0.29
			while s <= 0.29:
				spots.append(Vector2(u, s))
				s += 0.058
			u += 0.06
		# Balls far enough apart not to meet, a batch at a time.
		var batch := 0
		while batch < 9:
			var balls := {}
			for i in range(batch, spots.size(), 9):
				var l: Vector2 = spots[i]
				var at := TableGeometry.local_point(1, l.x, l.y)
				at.y = Playfield.height_at(at.x, at.z) + TableGeometry.BALL_RADIUS + 0.004
				if not _clear(at):
					continue
				balls[_test_ball(at)] = l
			await step(1.0)
			var path := {}
			var last := {}
			# A ball can drain and be freed during the settling second.
			for ball: Variant in balls:
				if is_instance_valid(ball):
					path[ball] = 0.0
					last[ball] = (ball as Ball).global_position
			for i in int(5.0 * Engine.physics_ticks_per_second):
				await tree.physics_frame
				for ball: Variant in balls:
					if is_instance_valid(ball):
						path[ball] += (ball as Ball).global_position.distance_to(last[ball])
						last[ball] = (ball as Ball).global_position
			for ball: Variant in balls:
				if not is_instance_valid(ball) or (ball as Ball).is_queued_for_deletion():
					continue
				var l: Vector2 = balls[ball]
				var held := false
				for seat in TableGeometry.SEATS:
					held = held or table.saucers[seat].holds(ball)
				if path[ball] < Game.STUCK_PATH and not held:
					trapped.append("(%.2f, %.2f)" % [l.x, l.y])
				game.balls.erase(ball)
				ball.queue_free()
			# Forget balls a saucer kept, now freed.
			for seat in TableGeometry.SEATS:
				table.saucers[seat].reset()
			batch += 1
		check(trapped.is_empty(), "%s: balls rest at %s" % [design.id(), ", ".join(trapped)])
		check(recovered.is_empty(), "%s: stuck balls were recovered at %s" % [design.id(), recovered])
		await _release()


## The paired shooter lanes meet on the table's mirror line (z = 0) and
## their exit arcs curve apart uphill of it. A ball rolling down near that
## line must be turned into a row, not come to rest between the lanes: the
## table is symmetric and the simulation deterministic, so nothing would ever
## tip a resting ball off.
func test_no_ball_rests_between_the_shooter_lanes() -> void:
	# Waves of (distance uphill of where the lanes' arcs meet, z offset).
	# Balls in one wave start far enough apart not to meet.
	var waves := [[Vector2(0.22, 0.0), Vector2(0.30, 0.0)], [Vector2(0.25, 0.06), Vector2(0.25, -0.06)]]
	for design in Designs.all():
		_build(design)
		var recovered := _play_quiet()
		var cusp_x := TableGeometry.HALF_WIDTH - TableGeometry.POCKET_INSET - table.lane_top
		for wave: Array in waves:
			var balls := {}
			for sx: float in [-1.0, 1.0]:
				for start: Vector2 in wave:
					var p := Vector2(sx * (cusp_x - start.x), start.y)
					var at := TableGeometry.surface_point(p)
					at.y = Playfield.height_at(at.x, at.z) + TableGeometry.BALL_RADIUS + 0.004
					if _clear(at):
						balls[_test_ball(at)] = p
			check(not balls.is_empty(), "%s: balls placed between the lanes" % design.id())
			await step(1.5)
			var path := {}
			var last := {}
			for ball: Variant in balls:
				if is_instance_valid(ball):
					path[ball] = 0.0
					last[ball] = (ball as Ball).global_position
			for i in int(3.0 * Engine.physics_ticks_per_second):
				await tree.physics_frame
				for ball: Variant in path:
					if is_instance_valid(ball):
						path[ball] += (ball as Ball).global_position.distance_to(last[ball])
						last[ball] = (ball as Ball).global_position
			var resting: Array[String] = []
			for ball: Variant in path:
				if not is_instance_valid(ball) or (ball as Ball).is_queued_for_deletion():
					continue
				if path[ball] < Game.STUCK_PATH:
					var from: Vector2 = balls[ball]
					var at := (ball as Ball).global_position
					resting.append("from (%.2f, %.2f) at (%.3f, %.3f)" % [from.x, from.y, at.x, at.z])
				game.balls.erase(ball)
				game._stuck.erase(ball)
				(ball as Ball).queue_free()
			check(resting.is_empty(), "%s: balls rest between the lanes %s" % [design.id(), ", ".join(resting)])
		check(recovered.is_empty(), "%s: stuck balls were recovered at %s" % [design.id(), recovered])
		await _release()


## A ball that rolls back down a shooter lane's exit arc lands on the lane's
## one-way gate, which must shed it into the field. On the diagonal tables
## an upper flipper's guide used to close that way out.
func test_no_ball_rests_on_a_lane_gate() -> void:
	for design in Designs.all():
		_build(design)
		var recovered := _play_quiet()
		var l := Vector2(table.lane_top - 0.044, TableGeometry.ROW_HALF + 0.012)
		var at := TableGeometry.local_point(1, l.x, l.y)
		at.y = Playfield.height_at(at.x, at.z) + TableGeometry.BALL_RADIUS + 0.004
		check(_clear(at), "%s: the spot above the gate is open" % design.id())
		var ball := _test_ball(at)
		await step(1.5)
		if not is_instance_valid(ball):
			await _release()
			continue
		var path := 0.0
		var last := ball.global_position
		for i in int(3.0 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			if not is_instance_valid(ball):
				break
			path += ball.global_position.distance_to(last)
			last = ball.global_position
		if is_instance_valid(ball) and not ball.is_queued_for_deletion():
			var p := TableGeometry.world_to_local(1, Vector2(last.x, last.z))
			check(path >= Game.STUCK_PATH, "%s: a ball rests above the lane gate at (%.3f, %.3f)" % [design.id(), p.x, p.y])
		check(recovered.is_empty(), "%s: a stuck ball was recovered at %s" % [design.id(), recovered])
		await _release()


## Midnight Salvage, Iron Colossus and Ravenhollow Manor guide balls from
## the cabinet wall onto an upper flipper. Telemetry found balls resting on top of Salvage's low
## guide against the wall, 42 mm above the plain surface where the banked
## edge rises, after arriving from above. That arrival is hard to stage, so
## this checks that the places they rested are solid now: a sphere a little
## smaller than the ball, which fitted there before, no longer does.
func test_no_ball_fits_on_an_outer_guide() -> void:
	for design in Designs.all():
		if not (design is SalvageDesign or design is ColossusDesign or design is ManorDesign):
			continue
		_build(design)
		var pivot_u := 0.53 if design is SalvageDesign else (0.48 if design is ColossusDesign else 0.50)
		for du: float in [0.013, 0.029]:
			var l := Vector2(pivot_u + du, -0.303)
			var at := TableGeometry.local_point(1, l.x, l.y, 0.042)
			check(not _clear(at, TableGeometry.BALL_RADIUS - 0.003), "%s: a ball fits on the outer guide at %s" % [design.id(), l])
		await _release()


## Pocket depth below which a resting ball is at the flippers, not the
## idol stone.
const IDOL_REGION := 0.5


## Jade Jaguar's idol stone lane ends near the cabinet wall; balls coming
## down behind it used to settle slowly between its back wall and the
## banked edge, too slowly for the grid test above to notice.
func test_no_ball_rests_behind_the_idol_stone() -> void:
	for design in Designs.all():
		if not design is JaguarDesign:
			continue
		_build(design)
		var recovered := _play_quiet()
		var balls := {}
		for l: Vector2 in [Vector2(0.80, -0.25), Vector2(0.86, -0.28), Vector2(0.76, -0.21)]:
			var at := TableGeometry.local_point(1, l.x, l.y)
			at.y = Playfield.height_at(at.x, at.z) + TableGeometry.BALL_RADIUS + 0.004
			check(_clear(at), "%s: the spot %s is open" % [design.id(), l])
			balls[_test_ball(at)] = l
			await step(0.05)
		await step(4.0)
		var last := {}
		var path := {}
		for ball: Variant in balls:
			if is_instance_valid(ball):
				last[ball] = (ball as Ball).global_position
				path[ball] = 0.0
		for i in int(3.0 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			for ball: Variant in path:
				if is_instance_valid(ball):
					path[ball] += (ball as Ball).global_position.distance_to(last[ball])
					last[ball] = (ball as Ball).global_position
		for ball: Variant in path:
			if is_instance_valid(ball) and not (ball as Ball).is_queued_for_deletion():
				var at := (ball as Ball).global_position
				var l := TableGeometry.world_to_local(1, Vector2(at.x, at.z))
				# Balls that reach the flippers together can wedge across the
				# gap between them, where a flip frees them; only a rest up by
				# the stone is the trap this test is about.
				if l.x < IDOL_REGION:
					continue
				check(path[ball] >= Game.STUCK_PATH, "%s: a ball from %s rests at (%.3f, %.3f)" % [design.id(), balls[ball], l.x, l.y])
		var by_stone := recovered.filter(func(at: Vector2) -> bool: return at.x >= IDOL_REGION)
		check(by_stone.is_empty(), "%s: a stuck ball was recovered by the stone at %s" % [design.id(), by_stone])
		await _release()


## True when a ball placed at `at` overlaps nothing on the table.
func _clear(at: Vector3, radius := TableGeometry.BALL_RADIUS + 0.001) -> bool:
	var query := PhysicsShapeQueryParameters3D.new()
	var shape := SphereShape3D.new()
	shape.radius = radius
	query.shape = shape
	query.transform = Transform3D(Basis.IDENTITY, at)
	query.collision_mask = 1
	return table.get_world_3d().direct_space_state.intersect_shape(query, 1).is_empty()
