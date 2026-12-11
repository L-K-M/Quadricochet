extends TestCase
## Physical shots use the bat transforms and the shared centre in world
## space. A rotated texture or a blocked shooter exit cannot pass this test.


func test_all_four_corners_can_shoot_the_rosette() -> void:
	for design in Designs.all():
		if design.layout != TableDesign.Layout.CENTRE:
			continue
		build_world(design)
		game.set_physics_process(false)
		await tree.physics_frame
		var shots := {}
		for seat in TableGeometry.SEATS:
			var pair: Dictionary = table.flippers[seat]
			var inner: Flipper = pair.left if TableGeometry.is_mirrored(seat) else pair.right
			var across: Vector3 = pair.right.position - pair.left.position
			var mid: Vector3 = (pair.right.position + pair.left.position) * 0.5
			near(Vector2(across.x, across.z).normalized().dot(Vector2(mid.x, mid.z)), 0.0, 0.001,
				"%s seat %d faces the rosette" % [design.id(), seat])
			# The rising bat meets a stationary ball partway through its
			# stroke. No launch velocity or aiming force.
			var side := signf(inner.basis.z.x * TableGeometry.inward(seat).x)
			var at := inner.global_transform * Vector3(0.054, TableGeometry.BALL_RADIUS + 0.001, side * 0.054)
			shots[seat] = spawn_ball(at)
			inner.pressed = true
		var reached := {}
		for i in int(0.7 * Engine.physics_ticks_per_second):
			await tree.physics_frame
			for seat in TableGeometry.SEATS:
				var ball: Ball = shots[seat]
				var p := ball.global_position
				if Vector2(p.x, p.z).length() < 0.16 and ball.controller == seat:
					reached[seat] = true
			if reached.size() == shots.size():
				break
		check(reached.size() == 4, "%s seats that reached the rosette: %s" % [design.id(), reached.keys()])
		cleanup()
		await tree.process_frame


func test_diagonal_inlanes_deliver_to_the_correct_bats() -> void:
	build_world(ExpressDesign.new())
	game.set_physics_process(false)
	await tree.physics_frame
	var contacts := {}
	for seat in TableGeometry.SEATS:
		for k: int in [-1, 1]:
			var bend := Vector2(0.18 if k > 0 else 0.27, k * (TableGeometry.ROW_HALF - 0.046))
			var end := table.lower_frame * Vector2(Table.FLIPPER_PIVOT.x + 0.012, k * Table.FLIPPER_PIVOT.y)
			var down := (end - bend).normalized()
			var p := bend.lerp(end, 0.2) - down.orthogonal() * k * 0.018
			var v := TableGeometry.reflect(seat, down) * 0.15
			var ball := spawn_ball(TableGeometry.local_point(seat, p.x, p.y, 0.0145), Vector3(v.x, 0.0, v.y))
			var right := (k > 0) != TableGeometry.is_mirrored(seat)
			var bat: Flipper = table.flippers[seat]["right" if right else "left"]
			ball.touched.connect(func(body: Node) -> void:
				if body == bat:
					contacts[bat.name] = true)
	await step(1.5)
	check(contacts.size() == 8, "inlane feeds reached %s" % [contacts.keys()])


func test_diagonal_manor_can_open_the_crypt_from_the_lower_bats() -> void:
	build_world(ManorDesign.new(TableDesign.Layout.CENTRE))
	game.set_physics_process(false)
	await tree.physics_frame
	var hits := []
	table.feature.connect(func(kind: StringName, seat: int, _ball: Ball) -> void:
		if seat == 1 and kind == &"target":
			hits.append(kind))
	var bat: Flipper = table.flippers[1].right
	for height: float in [0.042, 0.045, 0.048]:
		var at := bat.global_transform * Vector3(0.06, TableGeometry.BALL_RADIUS + 0.001, signf(bat.basis.z.x) * height)
		var ball := spawn_ball(at)
		bat.pressed = true
		await step(0.4)
		game.balls.erase(ball)
		ball.queue_free()
		bat.pressed = false
		await step(0.2)
	check(hits.size() == 3, "lower flipper dropped %d gravestones" % hits.size())
