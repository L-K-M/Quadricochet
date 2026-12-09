class_name SalvageDesign
extends TableDesign
## Midnight Salvage: a deep-sea expedition. Each corner has an upper
## flipper on the outer wall, a clear U-ramp behind a sonar spinner that
## returns to the outer inlane, three pop bumpers, a drop-target bank on the
## shooter-lane wall and a lock saucer high on the seat's axis. Two bumpers
## sit on the ridge, and the diving bell hangs over the rosette.

const RAMP_ENTRY_U := 0.56
const RAMP_TURN_U := 0.76
const RAMP_ENTRY_S := -0.16
const RAMP_RETURN_S := -0.285
const RAMP_HEIGHT := 0.062
const SAUCER_U := 0.93
const SAUCER_S := -0.02


func _init() -> void:
	rules = TableRules.midnight_salvage()
	blurb = "A Jules Verne deep-sea expedition. Spin the sonar, wake the kraken, raise the diving bell."
	highlights = ["Clear U-ramps", "Sonar spinners", "Drop-target banks", "Diving bell"]
	print_path = "res://art/midnight-salvage.webp"
	occlusion_path = "res://art/midnight-salvage-occlusion.png"
	plates = ["MIDNIGHT SALVAGE", "SPINNER  •  TARGET  •  RAMP"]


func make_hero() -> HeroToy:
	return DivingBell.new()


func build_corner(table: Table, seat: int) -> void:
	# Upper flipper on the outer wall, driven with the player's matching
	# lower flipper.
	var pivot := Vector2(0.53, -(TableGeometry.ROW_HALF - 0.035))
	table.add_upper_flipper(seat, pivot, pivot + Vector2(-0.018, 0.068))
	# The gap between the pivot and the wall is narrower than a ball, so a
	# guide rail closes it and turns a ball rolling down the wall onto the
	# bat instead of letting it jam there.
	table.rail(seat, [Vector2(pivot.x + 0.075, -(TableGeometry.ROW_HALF - 0.003)),
		Vector2(pivot.x + 0.004, pivot.y - 0.006)], table.palette.chrome, 0.006, 0.03)
	_build_ramp(table, seat)
	# Lock saucer high on the seat's axis, below the ridge: a shot up the
	# middle that dies there drops in. It kicks back toward the flippers.
	table.add_saucer(seat, Vector2(SAUCER_U, SAUCER_S), Vector2(SAUCER_U - 1.0, SAUCER_S - 0.15))
	# Pop bumper triangle above the slings, right of the ramp entrance.
	for p: Vector2 in [Vector2(0.62, 0.02), Vector2(0.62, 0.15), Vector2(0.74, 0.085)]:
		table.add_bumper(seat, p)
	# Drop target bank along the shooter-lane wall, facing across the row.
	var pts := []
	for i in 3:
		pts.append(Vector2(0.45 + 0.042 * float(i), TableGeometry.ROW_HALF - 0.022))
	table.progress[seat] = table.add_bank(seat, pts, Vector2(0.0, -0.1))
	# Spinner and ramp share an entrance. One arrow points at the spinner
	# from its approach, the other up the climb just beyond the spinner.
	table.shot_insert(&"pop", table.L(seat, 0.53, 0.035), table.L(seat, 0.62, 0.02))
	table.shot_insert(&"target", table.L(seat, 0.48, 0.21), table.L(seat, 0.49, TableGeometry.ROW_HALF))
	table.shot_insert(&"spinner", table.L(seat, RAMP_ENTRY_U - 0.11, RAMP_ENTRY_S), table.L(seat, RAMP_ENTRY_U, RAMP_ENTRY_S))
	table.shot_insert(&"ramp", table.L(seat, RAMP_ENTRY_U + 0.01, RAMP_ENTRY_S + 0.058), table.L(seat, RAMP_ENTRY_U + 0.07, RAMP_ENTRY_S))


## A clear ramp on the outer side of each corner, as on the concept: the
## entrance faces the flippers, the ramp climbs, turns back toward the
## outer wall over a U-bend and drops the ball into that side's inlane.
## A made ramp scores and returns the ball safely to the player's flipper.
func _build_ramp(table: Table, seat: int) -> void:
	var pts: Array[Vector2] = []
	var hs: Array[float] = []
	# Entrance climb.
	for i in 9:
		var t := float(i) / 8.0
		pts.append(Vector2(lerpf(RAMP_ENTRY_U, RAMP_TURN_U, t), RAMP_ENTRY_S))
		hs.append(RAMP_HEIGHT * (t * t * (3.0 - 2.0 * t)))
	# U-turn toward the outer wall.
	var r := (RAMP_RETURN_S - RAMP_ENTRY_S) * -0.5
	var centre := Vector2(RAMP_TURN_U, RAMP_ENTRY_S - r)
	for i in range(1, 12):
		var phi := PI * 0.5 - PI * float(i) / 11.0
		pts.append(centre + Vector2(cos(phi), sin(phi)) * r)
		hs.append(RAMP_HEIGHT + 0.004 * sin(PI * float(i) / 11.0))
	var crest := 9 + 5
	# Return leg, descending, then easing into the inlane.
	for spec: Array in [[0.70, RAMP_RETURN_S, RAMP_HEIGHT], [0.58, RAMP_RETURN_S, RAMP_HEIGHT - 0.004],
			[0.48, RAMP_RETURN_S + 0.01, RAMP_HEIGHT - 0.012], [0.42, -0.25, 0.044], [0.37, -0.242, 0.034]]:
		pts.append(Vector2(spec[0], spec[1]))
		hs.append(spec[2])
	table.add_ramp(seat, pts, hs, crest, Ramp.Style.SALVAGE_DOCK)
	# A spinner across the lane just before the ramp entrance.
	table.add_spinner(seat, Vector2(RAMP_ENTRY_U - 0.045, RAMP_ENTRY_S), Vector2(RAMP_ENTRY_U + 0.1, RAMP_ENTRY_S),
		Spinner.Dressing.PROPELLER)


func build_centre(table: Table) -> void:
	# A bumper on the ridge at the middle of each row, as on the concept.
	for p: Vector2 in [Vector2(0.0, TableGeometry.ROW_CENTRE), Vector2(0.0, -TableGeometry.ROW_CENTRE)]:
		table.shot_insert(&"pop", p + Vector2(0.068, 0.0), p)
		var b := PopBumper.new()
		b.setup(p, table.palette.bumper_cap(), table.palette.chrome, table.palette.rubber)
		table.add_child(b)
		table.bumpers.append(b)
		b.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"pop", 0, ball))
