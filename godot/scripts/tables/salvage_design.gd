class_name SalvageDesign
extends TableDesign
## Midnight Salvage: a deep-sea expedition. Each corner has an upper
## flipper on the outer wall, a clear U-ramp behind a sonar spinner that
## returns to the outer inlane, three pop bumpers, a drop-target bank on the
## shooter-lane wall and a lock saucer off the seat axis. Two bumpers
## sit on the ridge, and the diving bell hangs over the rosette.

const RAMP_ENTRY_U := Table.RAMP_ENTRY_U
const RAMP_ENTRY_S := Table.RAMP_ENTRY_S
const SAUCER_U := 0.90
const SAUCER_S := 0.08


func _init() -> void:
	rules = TableRules.midnight_salvage()
	blurb = "A Jules Verne deep-sea expedition."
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
	table.add_return_ramp(seat, RAMP_ENTRY_S, Ramp.Style.SALVAGE_DOCK)
	# A spinner across the lane just before the ramp entrance.
	table.add_spinner(seat, Vector2(RAMP_ENTRY_U - 0.045, RAMP_ENTRY_S), Vector2(RAMP_ENTRY_U + 0.1, RAMP_ENTRY_S),
		Spinner.Dressing.PROPELLER)
	# Clear of the track, kicking between the bumpers and ramp.
	table.add_saucer(seat, Vector2(SAUCER_U, SAUCER_S), Vector2(SAUCER_U - 1.0, SAUCER_S - 0.45))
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


func build_centre(table: Table) -> void:
	# A bumper on the ridge at the middle of each row, as on the concept.
	for p: Vector2 in [Vector2(0.0, TableGeometry.ROW_CENTRE), Vector2(0.0, -TableGeometry.ROW_CENTRE)]:
		table.shot_insert(&"pop", p + Vector2(0.068, 0.0), p)
		var b := PopBumper.new()
		b.setup(p, table.palette.bumper_cap(), table.palette.chrome, table.palette.rubber)
		table.add_child(b)
		table.bumpers.append(b)
		b.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"pop", 0, ball))
