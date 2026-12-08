extends TestCase
## Table geometry: frames, reflections, surface and flipper clearances.


func test_local_world_round_trip() -> void:
	for seat in TableGeometry.SEATS:
		for p: Vector2 in [Vector2(0.0, 0.0), Vector2(0.3, -0.2), Vector2(0.9, 0.31)]:
			var w := TableGeometry.local_to_world(seat, p.x, p.y)
			var back := TableGeometry.world_to_local(seat, w)
			check(back.distance_to(p) < 1e-6, "seat %d round trip %s -> %s" % [seat, p, back])
			check(TableGeometry.seat_at(w.x, w.y) == seat or p.x > 0.85, "seat %d point %s lands in its own quadrant" % [seat, p])


func test_seats_are_reflections_of_seat_one() -> void:
	for seat in TableGeometry.SEATS:
		var a := TableGeometry.local_to_world(1, 0.4, 0.12)
		var b := TableGeometry.local_to_world(seat, 0.4, 0.12)
		check(TableGeometry.reflect(seat, a).distance_to(b) < 1e-6, "seat %d mirrors seat 1" % seat)
	check(not TableGeometry.is_mirrored(1) and not TableGeometry.is_mirrored(3), "seats 1 and 3 keep handedness")
	check(TableGeometry.is_mirrored(2) and TableGeometry.is_mirrored(4), "seats 2 and 4 are mirrored")


func test_surface_falls_from_ridge_to_each_end_at_pinball_pitch() -> void:
	var ridge := TableGeometry.surface_height(0.0, 0.0)
	for x: float in [-1.1, 1.1]:
		check(TableGeometry.surface_height(x, 0.3) < ridge - 0.1, "end at x=%s is well below the ridge" % x)
	for seat in TableGeometry.SEATS:
		var n := TableGeometry.pocket_normal(seat)
		near(rad_to_deg(acos(n.dot(Vector3.UP))), 6.5, 0.05, "seat %d pocket pitch" % seat)
		var o := TableGeometry.pocket_origin(seat)
		var up := TableGeometry.inward(seat)
		check(TableGeometry.surface_height(o.x + up.x * 0.1, o.y + up.y * 0.1) > TableGeometry.surface_height(o.x, o.y),
			"seat %d inward is uphill" % seat)
	# Mirror-symmetric heights.
	near(TableGeometry.surface_height(-0.7, -0.3), TableGeometry.surface_height(0.7, 0.3), 1e-9, "surface symmetry")


func test_lower_flippers_leave_a_clear_drain_gap() -> void:
	var tip_a := Table.FLIPPER_PIVOT + Table.FLIPPER_REST
	var tip_b := Vector2(tip_a.x, -tip_a.y)
	var clear := tip_a.distance_to(tip_b) - 2.0 * Flipper.TIP_RADIUS
	check(clear > TableGeometry.BALL_RADIUS * 2.0 + 0.012, "clear gap %.4f m between resting tips" % clear)
	check(clear < 0.05, "gap %.4f m is not wider than a real machine's" % clear)
