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
## The housing behind the idol stone (see _build_idol_housing): how far up
## the cabinet wall its deflector starts, and its height.
const HOUSING_REACH := 0.11
const HOUSING_H := 0.06
## Radius of a pop bumper's cap, which overhangs its body.
const BUMPER_CAP := 0.036


func _init(p_layout := Layout.STRAIGHT) -> void:
	layout = p_layout
	rules = TableRules.jade_jaguar(layout == Layout.CENTRE)
	blurb = "A 1930s jungle expedition."
	print_path = "res://art/jade-jaguar.webp"
	occlusion_path = "res://art/jade-jaguar-occlusion.png"
	if layout == Layout.CENTRE:
		blurb = "Four jungle paths converge on the temple."
		occlusion_path = "res://art/jade-jaguar-centre-occlusion.png"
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
	return JaguarTemple.new()


func build_corner(table: Table, seat: int) -> void:
	var palette := table.palette
	# Upper flipper on the inner wall, below the shooter lane's exit, with a
	# guide closing the gap between its pivot and the lane wall.
	var pivot := Vector2(0.45 if layout == Layout.CENTRE else 0.53, TableGeometry.ROW_HALF - 0.035)
	table.add_upper_flipper(seat, pivot, pivot + Vector2(-0.018, -0.068))
	table.rail(seat, [Vector2(minf(pivot.x + 0.06, table.lane_side_top()), TableGeometry.ROW_HALF - 0.003),
		Vector2(pivot.x + 0.004, pivot.y + 0.006)], palette.chrome, 0.006, 0.03)
	# The idol stone faces the opposite lower flipper's shot line.
	var captive := CaptiveBall.new()
	table.add_child(captive)
	captive.setup(table, seat, CAPTIVE_MOUTH, CAPTIVE_AIM, palette.ball_steel)
	captive.struck.connect(func(ball: Ball) -> void: table.feature.emit(&"captive", seat, ball))
	table.devices.append(captive)
	table.captive_balls.append(captive.body)
	_build_idol_housing(table, seat)
	# The temple scoop is the corner's lock; it kicks down toward the slings.
	table.add_saucer(seat, SCOOP, Vector2(0.30, 0.0), &"scoop")
	for p: Vector2 in BUMPERS:
		table.add_bumper(seat, p)
	table.add_rollovers(seat, LANES_BOTTOM, Color(0.35, 1.0, 0.62))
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


## The idol stone's lane ends a few centimetres from the cabinet wall. Its
## back wall faces uphill and falls toward the wall, while the playfield's
## banked edge rises toward it, so a ball coming down there settled between
## the two and was lifted off by the stuck-ball service. A housing fills the
## space: a steep deflector from the cabinet wall down to the lane's upper
## back corner, which rolls arriving balls into the field past the lane's
## side, and a wall from the lower back corner to the cabinet wall.
func _build_idol_housing(table: Table, seat: int) -> void:
	var d := CAPTIVE_AIM.normalized()
	var side := Vector2(-d.y, d.x)
	var back := CAPTIVE_MOUTH + d * CaptiveBall.LENGTH
	var half := CaptiveBall.INNER * 0.5 + CaptiveBall.WALL_T
	var upper := back + side * half
	var lower := back - side * half
	var wall_s := -TableGeometry.ROW_HALF
	var high := Vector2(upper.x + HOUSING_REACH, wall_s)
	var foot := Vector2(lower.x - 0.01, wall_s)
	# Taller than the lane walls: the banked edge rises under the far ends.
	table.rail(seat, [high, upper], table.palette.steel, CaptiveBall.WALL_T, HOUSING_H, 0.3, table.palette.rubber)
	table.rail(seat, [lower, foot], table.palette.steel, CaptiveBall.WALL_T, HOUSING_H, 0.3)
	# Solid inside as well, so nothing can ever rest within it.
	table.fill(seat, [high, upper, lower, foot], HOUSING_H)
	var outline: Array[Vector2] = []
	for p: Vector2 in [high, upper, lower, foot]:
		outline.append(table.L(seat, p.x, p.y))
	var mid := Vector2.ZERO
	for p in outline:
		mid += p
	mid /= float(outline.size())
	var frame := table.on_surface(mid, HOUSING_H)
	var local := PackedVector2Array()
	for p in outline:
		var l := frame.affine_inverse() * TableGeometry.surface_point(p, HOUSING_H)
		local.append(Vector2(l.x, l.z))
	table.add_mesh(MeshKit.extrude(local, 0.002, 0.0), frame, table.palette.cream_plastic)


## On the straight layout each centre bumper stands on the point of the
## lane guide between the shooter lanes, so the plastic stops short of it.
func lane_guide_cap_inset() -> float:
	return BUMPER_CAP + 0.004 if layout == Layout.STRAIGHT else 0.0


func build_centre(table: Table) -> void:
	# Two bumpers stand between the paired rows, beyond the lane dividers,
	# where balls cross from one row to the other. On the straight layout
	# the lane guide reaches that far, so each bumper is its point: a ball
	# coming down the middle meets the bumper, not a resting place.
	for x: float in [-0.26, 0.26]:
		var p := Vector2(x, 0.0)
		# The straight bumpers stand too close to the rosette's lamps for an
		# arrow insert of their own.
		if layout == Layout.STRAIGHT:
			p = table.lane_guide_tip(signf(x))
		else:
			table.shot_insert(&"pop", p + Vector2(-signf(x) * 0.07, 0.0), p)
		var b := PopBumper.new()
		b.setup(p, table.palette.bumper_cap(), table.palette.chrome, table.palette.rubber)
		table.add_child(b)
		table.bumpers.append(b)
		b.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"pop", 0, ball))
