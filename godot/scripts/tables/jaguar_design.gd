class_name JaguarDesign
extends TableDesign
## Temple of the Jade Jaguar: a 1930s jungle expedition. Each corner has
## an upper flipper on the inner wall, a captive "idol stone" ball on the
## outer side aimed at the opposite lower flipper, three glyph rollover
## lanes up the middle with lane change, a temple scoop high on the inner
## side that serves as the lock, two pop bumpers and a kickback in the
## outer outlane that the idol stone relights. Two bumpers stand between
## the paired rows, and the temple pyramid hangs over the rosette.

const LANES_BOTTOM := Vector2(0.86, -0.05)
const CAPTIVE_MOUTH := Vector2(0.62, -0.18)
const CAPTIVE_AIM := Vector2(0.85, -0.53)
const SCOOP := Vector2(0.90, 0.17)
const BUMPERS := [Vector2(0.64, -0.04), Vector2(0.74, 0.02)]
const KICKBACK := Vector2(0.13, -0.295)


func _init() -> void:
	rules = TableRules.jade_jaguar()
	blurb = "A 1930s jungle expedition. Read the glyph lanes, strike the idol stone, claim the jade idol."
	highlights = ["Captive idol stones", "Glyph lanes with lane change", "Temple scoops", "Outlane kickbacks"]
	print_path = "res://art/jade-jaguar.webp"
	occlusion_path = "res://art/jade-jaguar-occlusion.png"
	lacquer = Color(0.028, 0.072, 0.048)
	lacquer_light = Color(0.05, 0.11, 0.072)
	stripe = Color(0.93, 0.80, 0.50)
	ink_tint = Color(0.35, 0.37, 0.30)
	rubber = Color(0.07, 0.065, 0.06)
	bumper_cream = Color(0.90, 0.83, 0.62)
	bumper_burst = Color(0.06, 0.36, 0.27)
	accent = Color(0.93, 0.78, 0.42)
	plates = ["JADE JAGUAR", "LANES  •  IDOL STONE  •  SCOOP"]


func make_hero() -> HeroToy:
	const PATH := "res://scripts/render/jaguar_temple.gd"
	return load(PATH).new() if ResourceLoader.exists(PATH) else null


func build_corner(table: Table, seat: int) -> void:
	var palette := table.palette
	# Upper flipper on the inner wall, below the shooter lane's exit, with a
	# guide closing the gap between its pivot and the lane wall.
	var pivot := Vector2(0.53, TableGeometry.ROW_HALF - 0.035)
	table.add_upper_flipper(seat, pivot, pivot + Vector2(-0.018, -0.068))
	table.rail(seat, [Vector2(pivot.x + 0.06, TableGeometry.ROW_HALF - 0.003),
		Vector2(pivot.x + 0.004, pivot.y + 0.006)], palette.chrome, 0.006, 0.03)
	# The idol stone faces the opposite lower flipper's shot line.
	var captive := CaptiveBall.new()
	table.add_child(captive)
	captive.setup(table, seat, CAPTIVE_MOUTH, CAPTIVE_AIM, palette.ball_steel)
	captive.struck.connect(func(ball: Ball) -> void: table.feature.emit(&"captive", seat, ball))
	table.devices.append(captive)
	table.captive_balls.append(captive.body)
	# The temple scoop is the corner's lock; it kicks down toward the slings.
	table.add_saucer(seat, SCOOP, Vector2(0.30, 0.0), &"scoop")
	for p: Vector2 in BUMPERS:
		table.add_bumper(seat, p)
	var lanes := RolloverLanes.new()
	table.add_child(lanes)
	lanes.setup(table, seat, LANES_BOTTOM, 3, Color(0.35, 1.0, 0.62))
	lanes.lit.connect(func(ball: Ball, _i: int) -> void: table.feature.emit(&"rollover", seat, ball))
	lanes.completed.connect(func(ball: Ball) -> void: table.feature.emit(&"glyphs", seat, ball))
	table.devices.append(lanes)
	table.progress[seat] = lanes
	# The kickback is lit at the start and relit by each idol stone strike.
	var kickback := Kickback.new()
	table.add_child(kickback)
	kickback.setup(table, seat, KICKBACK, Vector2(1.0, 0.0))
	kickback.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"kickback", seat, ball))
	table.devices.append(kickback)
	table.feature.connect(func(kind: StringName, at_seat: int, _ball: Ball) -> void:
		if kind == &"captive" and at_seat == seat:
			kickback.arm())
	table.shot_insert(&"pop", table.L(seat, 0.55, -0.01), table.L(seat, 0.64, -0.04))
	table.shot_insert(&"rollover", table.L(seat, 0.79, -0.05), table.L(seat, 0.86, -0.05))
	table.shot_insert(&"captive", table.L(seat, 0.52, -0.115), table.L(seat, 0.62, -0.18))
	table.shot_insert(&"scoop", table.L(seat, 0.81, 0.15), table.L(seat, 0.90, 0.17))


func build_centre(table: Table) -> void:
	# Two bumpers stand between the paired rows, beyond the lane dividers,
	# where balls cross from one row to the other.
	for x: float in [-0.26, 0.26]:
		var p := Vector2(x, 0.0)
		table.shot_insert(&"pop", p + Vector2(-signf(x) * 0.07, 0.0), p)
		var b := PopBumper.new()
		b.setup(p, table.palette.bumper_cap(), table.palette.chrome, table.palette.rubber)
		table.add_child(b)
		table.bumpers.append(b)
		b.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"pop", 0, ball))
