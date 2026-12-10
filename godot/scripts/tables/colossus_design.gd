class_name ColossusDesign
extends TableDesign
## Iron Colossus: a 1930s art deco steelworks. Each corner has a low upper
## flipper on the outer wall under a long flue lane with a spinner, a steel
## wireform ramp on the inner side that returns to the inner inlane, a line
## of four standup "rivet" targets, three pop bumpers, a lock saucer high on
## the inner side and an up-post between the lower flippers that each made
## ramp raises for a few seconds. Rubber rivet posts ring the centre, and
## the colossus rises from its crucible over the rosette.

const RAMP_ENTRY_U := 0.56
const RAMP_TURN_U := 0.76
const RAMP_ENTRY_S := 0.16
const RAMP_RETURN_S := 0.285
const RAMP_HEIGHT := 0.062
const FLUE_RAIL_S := -0.262
const FLUE_BOTTOM_U := 0.56
const FLUE_TOP_U := 0.90
const SPINNER := Vector2(0.67, -0.2875)
## The rivet line runs on a diagonal backing rail facing the right lower
## flipper. A ball landing behind it slides down the rail's back and off its
## lower end, which leaves more than a ball's width to the flue rail.
const RIVET_LOW := Vector2(0.74, -0.215)
const RIVET_HIGH := Vector2(0.82, -0.10)
const BUMPERS := [Vector2(0.64, 0.02), Vector2(0.70, 0.12), Vector2(0.75, 0.02)]
const SAUCER := Vector2(0.92, 0.08)
const POST := Vector2(0.05, 0.0)


func _init() -> void:
	rules = TableRules.iron_colossus()
	blurb = "An art deco steelworks. Stoke the furnace, rivet the frame, pour steel to wake the colossus."
	highlights = ["Flue lanes with spinners", "Steel wireform ramps", "Rivet standups", "Ball-save up-posts"]
	print_path = "res://art/iron-colossus.webp"
	occlusion_path = "res://art/iron-colossus-occlusion.png"
	lacquer = Color(0.045, 0.04, 0.038)
	lacquer_light = Color(0.075, 0.066, 0.06)
	stripe = Color(0.96, 0.72, 0.42)
	ink_tint = Color(0.40, 0.35, 0.31)
	rubber = Color(0.86, 0.47, 0.09)
	bumper_cream = Color(0.92, 0.86, 0.70)
	bumper_burst = Color(0.10, 0.09, 0.085)
	accent = Color(0.98, 0.64, 0.26)
	plates = ["IRON COLOSSUS", "FLUE  •  RIVETS  •  WIRE RAMP"]


func make_hero() -> HeroToy:
	const PATH := "res://scripts/render/colossus.gd"
	return load(PATH).new() if ResourceLoader.exists(PATH) else null


func build_corner(table: Table, seat: int) -> void:
	var palette := table.palette
	# A low upper flipper on the outer wall catches balls coming back down
	# the flue, with a guide closing the gap to the wall.
	var pivot := Vector2(0.44, -(TableGeometry.ROW_HALF - 0.035))
	table.add_upper_flipper(seat, pivot, pivot + Vector2(-0.018, 0.068))
	table.rail(seat, [Vector2(pivot.x + 0.075, -(TableGeometry.ROW_HALF - 0.003)),
		Vector2(pivot.x + 0.004, pivot.y - 0.006)], palette.chrome, 0.006, 0.03)
	# The flue: a long lane up the outer wall with a spinner in its throat.
	table.rail(seat, [Vector2(FLUE_BOTTOM_U, FLUE_RAIL_S), Vector2(FLUE_TOP_U, FLUE_RAIL_S)],
		palette.steel, 0.006, 0.035, 0.45, palette.rubber)
	for u: float in [FLUE_BOTTOM_U, FLUE_TOP_U]:
		Walls.post(table, table.L(seat, u, FLUE_RAIL_S), 0.006, 0.035, palette.chrome, palette.rubber)
	table.add_spinner(seat, SPINNER, SPINNER + Vector2(0.1, 0.0))
	_build_ramp(table, seat)
	var along := (RIVET_HIGH - RIVET_LOW).normalized()
	var facing := Vector2(-along.y, along.x)
	var length := RIVET_LOW.distance_to(RIVET_HIGH)
	var points := []
	for i in 4:
		points.append(RIVET_LOW + along * (0.0175 + 0.035 * float(i)) * (length / 0.14))
	var back := -facing * (StandupBank.THICK * 0.5 + 0.007)
	table.rail(seat, [RIVET_LOW + back, RIVET_HIGH + back], palette.steel, 0.006, 0.035, 0.35)
	var rivets := StandupBank.new()
	table.add_child(rivets)
	rivets.setup(table, seat, points, facing, palette.insert(Color(1.0, 0.55, 0.12)), Color(1.0, 0.6, 0.15))
	rivets.target_lit.connect(func(ball: Ball, _i: int) -> void: table.feature.emit(&"standup", seat, ball))
	rivets.completed.connect(func(ball: Ball) -> void: table.feature.emit(&"rivets", seat, ball))
	table.devices.append(rivets)
	table.progress[seat] = rivets
	for p: Vector2 in BUMPERS:
		table.add_bumper(seat, p)
	table.add_saucer(seat, SAUCER, Vector2(0.0, -0.05))
	# Each made ramp raises the post between the flippers for a few seconds.
	var post := UpPost.new()
	post.name = "UpPost%d" % seat
	table.add_child(post)
	post.setup(table.L(seat, POST.x, POST.y), palette.chrome, palette.rubber, palette.insert(Color(1.0, 0.5, 0.1)))
	post.balls_provider = func() -> Array: return table.balls_provider.call() if table.balls_provider.is_valid() else []
	table.devices.append(post)
	table.ramps[seat].made.connect(func(_ball: Ball) -> void: post.raise())
	table.shot_insert(&"pop", table.L(seat, 0.55, 0.0), table.L(seat, 0.64, 0.02))
	var aim := (RIVET_LOW + RIVET_HIGH) * 0.5
	var insert := aim + facing * 0.075
	table.shot_insert(&"standup", table.L(seat, insert.x, insert.y), table.L(seat, aim.x, aim.y))
	table.shot_insert(&"spinner", table.L(seat, 0.60, -0.232), table.L(seat, 0.67, -0.262))
	table.shot_insert(&"ramp", table.L(seat, 0.47, 0.13), table.L(seat, RAMP_ENTRY_U, RAMP_ENTRY_S))


## The Midnight Salvage ramp's shape, reflected to the inner side and built
## as a wireform: it climbs, turns toward the shooter lane over a U-bend and
## drops into the inner inlane. The plunger's exit passes under its bend.
func _build_ramp(table: Table, seat: int) -> void:
	var pts: Array[Vector2] = []
	var hs: Array[float] = []
	for i in 9:
		var t := float(i) / 8.0
		pts.append(Vector2(lerpf(RAMP_ENTRY_U, RAMP_TURN_U, t), RAMP_ENTRY_S))
		hs.append(RAMP_HEIGHT * (t * t * (3.0 - 2.0 * t)))
	var r := (RAMP_RETURN_S - RAMP_ENTRY_S) * 0.5
	var centre := Vector2(RAMP_TURN_U, RAMP_ENTRY_S + r)
	for i in range(1, 12):
		var phi := -PI * 0.5 + PI * float(i) / 11.0
		pts.append(centre + Vector2(cos(phi), sin(phi)) * r)
		hs.append(RAMP_HEIGHT + 0.004 * sin(PI * float(i) / 11.0))
	var crest := 9 + 5
	for spec: Array in [[0.70, RAMP_RETURN_S, RAMP_HEIGHT], [0.58, RAMP_RETURN_S, RAMP_HEIGHT - 0.004],
			[0.48, RAMP_RETURN_S - 0.01, RAMP_HEIGHT - 0.012], [0.42, 0.25, 0.044], [0.37, 0.242, 0.034]]:
		pts.append(Vector2(spec[0], spec[1]))
		hs.append(spec[2])
	table.add_ramp(seat, pts, hs, crest, Ramp.Style.WIRE)


func build_centre(table: Table) -> void:
	# Rubber rivet posts ring the rosette, two in each row, so balls
	# crossing the ridge glance off them.
	for x: float in [-0.2, 0.2]:
		for z: float in [-0.27, 0.27]:
			Walls.post(table, Vector2(x, z), 0.012, 0.035, table.palette.chrome, table.palette.rubber)
