class_name Table
extends Node3D
## Builds the whole machine: cabinet, playfield, four reflected corner
## assemblies and the shared centre. Gameplay code talks to the devices
## through the arrays and signals exposed here.

## A feature fired for a ball; `seat` is the corner the device belongs to
## (0 for shared centre hardware).
signal feature(kind: StringName, seat: int, ball: Ball)

const WALL_T := 0.008
const RAIL_H := 0.035
const CABINET_H := 0.09
const GLASS_Y := 0.33
const APRON_U := 0.03
## Height of the apron above the playfield. A drained ball passes under it.
const APRON_LIFT := 0.032
const DRAIN_U := -0.004
const FLIPPER_PIVOT := Vector2(0.105, 0.105)
const FLIPPER_LENGTH := 0.085
## Rest tip offset for the positive-side flipper; the other is mirrored.
const FLIPPER_REST := Vector2(-0.0425, -0.0736)
const LANE_TOP_U := 0.66
const LANE_ARC_RADIUS := 0.09

var palette: Palette
## flippers[seat] = {"left": Flipper, "right": Flipper} in the player's terms.
var flippers := {}
var plungers := {}
var lane_rest := {}
var bumpers: Array[PopBumper] = []
var banks := {}
var inserts := {}
var balls_provider: Callable


func build(p_palette: Palette) -> void:
	palette = p_palette
	add_child(Playfield.new(palette.playfield))
	_build_cabinet()
	for seat in TableGeometry.SEATS:
		_build_corner(seat)
	_build_centre()


# --- helpers ---------------------------------------------------------------

func L(seat: int, u: float, s: float) -> Vector2:
	return TableGeometry.local_to_world(seat, u, s)


func _rail(seat: int, pts: Array, material: Material, thickness := WALL_T, height := RAIL_H, bounce := 0.45) -> void:
	var world := PackedVector2Array()
	for p in pts:
		world.append(L(seat, p.x, p.y))
	Walls.polyline(self, world, thickness, height, material, bounce)


func _mesh(mesh: Mesh, at: Transform3D, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = at
	view.material_override = material
	add_child(view)
	return view


func _on_surface(p: Vector2, lift := 0.0) -> Transform3D:
	return Transform3D(Walls.upright(TableGeometry.surface_normal(p.x, p.y)), TableGeometry.surface_point(p, lift))


# --- cabinet ---------------------------------------------------------------

func _build_cabinet() -> void:
	var w := TableGeometry.HALF_WIDTH
	var d := TableGeometry.HALF_DEPTH
	var corners := [Vector2(-w, -d), Vector2(w, -d), Vector2(w, d), Vector2(-w, d)]
	for i in 4:
		var a: Vector2 = corners[i]
		var b: Vector2 = corners[(i + 1) % 4]
		var mid := (a + b) * 0.5
		var length := a.distance_to(b)
		var horizontal := absf(a.y - b.y) < 0.001
		# Wooden side rail, flat and tall enough to contain any shot.
		var body := StaticBody3D.new()
		body.physics_material_override = PhysicsMaterial.new()
		body.physics_material_override.bounce = 0.35
		var outward := mid.normalized() if horizontal else mid.normalized()
		outward = Vector2(0, signf(mid.y)) if horizontal else Vector2(signf(mid.x), 0)
		var size := Vector3(length + 0.12, 0.4, 0.06) if horizontal else Vector3(0.06, 0.4, length + 0.12)
		body.position = Vector3(mid.x + outward.x * 0.03, 0.1, mid.y + outward.y * 0.03)
		var box := BoxShape3D.new()
		box.size = size
		var collider := CollisionShape3D.new()
		collider.shape = box
		body.add_child(collider)
		add_child(body)
		# Visible: a wooden side with a narrow chrome rail along its inner edge.
		var wood := BoxMesh.new()
		wood.size = Vector3(size.x, CABINET_H, size.z)
		_mesh(wood, Transform3D(Basis.IDENTITY, Vector3(body.position.x, CABINET_H * 0.5 - 0.03, body.position.z)), palette.wood)
		var rail := BoxMesh.new()
		rail.size = Vector3(size.x, 0.01, 0.014) if horizontal else Vector3(0.014, 0.01, size.z)
		var inner := Vector3(mid.x + outward.x * 0.004, CABINET_H - 0.028, mid.y + outward.y * 0.004)
		_mesh(rail, Transform3D(Basis.IDENTITY, inner), palette.chrome)
	# Protective glass: a collision ceiling only; it is not drawn.
	var glass := StaticBody3D.new()
	var glass_box := BoxShape3D.new()
	glass_box.size = Vector3(2.0 * w + 0.2, 0.02, 2.0 * d + 0.2)
	var glass_collider := CollisionShape3D.new()
	glass_collider.shape = glass_box
	glass.add_child(glass_collider)
	glass.position.y = GLASS_Y
	add_child(glass)


# --- corner assemblies -----------------------------------------------------

func _build_corner(seat: int) -> void:
	var mirrored := TableGeometry.is_mirrored(seat)
	var normal := TableGeometry.pocket_normal(seat)
	var inward2 := TableGeometry.inward(seat)
	var inward := Vector3(inward2.x, 0, inward2.y)

	# Flippers. +s is the player's right in seat 1's frame; reflection swaps it.
	var pair := {}
	for k: float in [-1.0, 1.0]:
		var pivot := Vector2(FLIPPER_PIVOT.x, FLIPPER_PIVOT.y * k)
		var tip := pivot + Vector2(FLIPPER_REST.x, FLIPPER_REST.y * k)
		var f := Flipper.new()
		f.name = "Flipper%d_%s" % [seat, "pos" if k > 0 else "neg"]
		add_child(f)
		f.setup(seat, TableGeometry.surface_point(L(seat, pivot.x, pivot.y), 0.0005),
			TableGeometry.surface_point(L(seat, tip.x, tip.y), 0.0005), normal, inward,
			palette.cream_plastic, palette.rubber)
		var is_right := (k > 0.0) != mirrored
		pair["right" if is_right else "left"] = f
	flippers[seat] = pair

	_build_lanes_and_guides(seat)
	_build_slings(seat)
	_build_shooter(seat)
	_build_apron(seat)
	_build_corner_features(seat)


func _build_lanes_and_guides(seat: int) -> void:
	var half := TableGeometry.ROW_HALF
	for k: float in [-1.0, 1.0]:
		# Outlane/inlane separator: a chrome rail from a rubber-ringed post
		# down beside the outlane, then angled in to the flipper base.
		var top := Vector2(0.40, k * (half - 0.046))
		var bend := Vector2(0.21, k * (half - 0.046))
		var end := Vector2(0.128, k * 0.130)
		_rail(seat, [top, bend, end], palette.chrome, 0.006, 0.03)
		Walls.post(self, L(seat, top.x, top.y), 0.009, 0.032, palette.chrome, palette.rubber)
		# Seal the wedge between each flipper base and the apron.
		_rail(seat, [Vector2(FLIPPER_PIVOT.x - 0.006, k * (FLIPPER_PIVOT.y + 0.011)),
			Vector2(APRON_U + 0.002, k * 0.165)], palette.chrome, 0.006, 0.03)
	# Shooter lane inner wall along the row edge on the positive side.
	_rail(seat, [Vector2(-0.02, half + 0.003), Vector2(LANE_TOP_U - 0.06, half + 0.003)],
		palette.chrome, 0.006, 0.04)


func _build_slings(seat: int) -> void:
	for k: float in [-1.0, 1.0]:
		var a := L(seat, 0.17, k * 0.118)
		var b := L(seat, 0.34, k * 0.215)
		var c := L(seat, 0.215, k * 0.205)
		var sling := Slingshot.new()
		sling.name = "Sling%d_%d" % [seat, int(k)]
		sling.setup(a, b, c, palette.white_rubber, palette.sling_plastic(seat), palette.chrome)
		add_child(sling)
		sling.fired.connect(func(ball: Ball) -> void: feature.emit(&"sling", seat, ball))


func _build_shooter(seat: int) -> void:
	var lane_s := TableGeometry.ROW_HALF + TableGeometry.LANE_WIDTH * 0.5
	var rest_tip := Vector2(0.05, lane_s)
	var p_rest := L(seat, rest_tip.x, rest_tip.y)
	var p_ahead := L(seat, rest_tip.x + 0.1, rest_tip.y)
	var forward := (TableGeometry.surface_point(p_ahead) - TableGeometry.surface_point(p_rest)).normalized()
	var plunger := Plunger.new()
	plunger.name = "Plunger%d" % seat
	add_child(plunger)
	plunger.setup(TableGeometry.surface_point(p_rest, 0.0005), forward,
		TableGeometry.surface_normal(p_rest.x, p_rest.y), palette.steel, palette.rubber)
	plungers[seat] = plunger
	var ball_spot := rest_tip + Vector2(TableGeometry.BALL_RADIUS + 0.002, 0)
	lane_rest[seat] = TableGeometry.surface_point(L(seat, ball_spot.x, ball_spot.y), TableGeometry.BALL_RADIUS + 0.001)
	# Lane end wall behind the plunger.
	_rail(seat, [Vector2(rest_tip.x - 0.06, lane_s - 0.03), Vector2(rest_tip.x - 0.06, lane_s + 0.03)],
		palette.steel, 0.01, 0.04)
	# Exit arc at the top of the lane turns the ball back across its row.
	var centre := Vector2(LANE_TOP_U, lane_s - LANE_ARC_RADIUS)
	var outer_r := LANE_ARC_RADIUS + TableGeometry.LANE_WIDTH * 0.5 + 0.003
	var pts := []
	for i in 15:
		var t := PI * 0.5 - PI * 0.62 * float(i) / 14.0
		pts.append(centre + Vector2(cos(t), sin(t)) * outer_r)
	_rail(seat, pts, palette.chrome, 0.008, 0.045, 0.3)
	# One-way gate across the lane mouth, slanted so a ball held against it
	# from above rolls off toward the field.
	var gate_inner := Vector2(LANE_TOP_U - 0.06, TableGeometry.ROW_HALF + 0.004)
	var gate_outer := Vector2(LANE_TOP_U - 0.047, TableGeometry.ROW_HALF + TableGeometry.LANE_WIDTH)
	var down_lane := L(seat, 0.0, lane_s) - L(seat, 0.1, lane_s)
	var gate := LaneGate.new()
	gate.name = "LaneGate%d" % seat
	add_child(gate)
	gate.setup(TableGeometry.surface_point(L(seat, gate_inner.x, gate_inner.y)),
		TableGeometry.surface_point(L(seat, gate_outer.x, gate_outer.y)),
		TableGeometry.surface_normal(L(seat, gate_inner.x, gate_inner.y).x, 0.0),
		Vector3(down_lane.x, 0.0, down_lane.y), palette.steel)


func _build_apron(seat: int) -> void:
	var half := TableGeometry.ROW_HALF
	var back := -TableGeometry.POCKET_INSET
	# The apron covers the end of the row behind the flippers; its angled
	# shoulders meet the outlanes, as on a real machine.
	var outline := [Vector2(APRON_U + 0.05, -half), Vector2(APRON_U, -half + 0.075),
		Vector2(APRON_U, half - 0.075), Vector2(APRON_U + 0.05, half),
		Vector2(back, half), Vector2(back, -half)]
	var world := PackedVector2Array()
	for p in outline:
		world.append(L(seat, p.x, p.y))
	var centre := Vector2.ZERO
	for p in world:
		centre += p
	centre /= float(world.size())
	var frame := _on_surface(centre, APRON_LIFT)
	var local := PackedVector2Array()
	for p in world:
		var l := frame.affine_inverse() * TableGeometry.surface_point(p, APRON_LIFT)
		local.append(Vector2(l.x, l.z))
	var plate := _mesh(MeshKit.extrude(local, 0.004, 0.0), frame, palette.plate(seat))
	plate.name = "Apron%d" % seat
	# Lid collision: the ball rolls under the apron into the drain, never over.
	var lid := StaticBody3D.new()
	lid.transform = frame
	var shape := ConvexPolygonShape3D.new()
	shape.points = MeshKit.extrude_points(local, 0.03, 0.0)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	lid.add_child(collider)
	add_child(lid)
	_add_symbol(seat, frame, local)


## Cream inlaid seat symbol on the apron, so seats differ by shape as well
## as colour.
func _add_symbol(seat: int, frame: Transform3D, local: PackedVector2Array) -> void:
	var c := (local[0] + local[1] + local[2]) / 3.0
	var size := 0.045
	var shape: String = Palette.SEAT_SHAPES[seat]
	var pts := PackedVector2Array()
	match shape:
		"triangle":
			for i in 3:
				var t := -PI * 0.5 + TAU * float(i) / 3.0
				pts.append(c + Vector2(cos(t), sin(t)) * size)
		"square":
			for i in 4:
				var t := PI * 0.25 + TAU * float(i) / 4.0
				pts.append(c + Vector2(cos(t), sin(t)) * size)
		"diamond":
			for i in 4:
				var t := TAU * float(i) / 4.0
				pts.append(c + Vector2(cos(t), sin(t)) * size * 1.1)
		_:
			for i in 28:
				var t := TAU * float(i) / 28.0
				pts.append(c + Vector2(cos(t), sin(t)) * size * 0.85)
	var ink := MeshKit.material(Palette.CREAM, 0.0, 0.35)
	for i in pts.size():
		var a := pts[i]
		var b := pts[(i + 1) % pts.size()]
		var mesh := BoxMesh.new()
		mesh.size = Vector3(a.distance_to(b) + 0.004, 0.001, 0.004)
		var mid := (a + b) * 0.5
		var basis := Basis(Vector3.UP, -(b - a).angle())
		var at := frame * Transform3D(basis, Vector3(mid.x, 0.0045, mid.y))
		_mesh(mesh, at, ink)


func _build_corner_features(seat: int) -> void:
	# Upper flipper on the outer wall, driven with the player's matching
	# lower flipper.
	var normal := TableGeometry.pocket_normal(seat)
	var inward2 := TableGeometry.inward(seat)
	var pivot := Vector2(0.53, -(TableGeometry.ROW_HALF - 0.035))
	var tip := pivot + Vector2(-0.018, 0.068)
	var upper := Flipper.new()
	upper.name = "Upper%d" % seat
	add_child(upper)
	upper.setup(seat, TableGeometry.surface_point(L(seat, pivot.x, pivot.y), 0.0005),
		TableGeometry.surface_point(L(seat, tip.x, tip.y), 0.0005), normal,
		Vector3(inward2.x, 0, inward2.y), palette.cream_plastic, palette.rubber)
	var side := "right" if TableGeometry.is_mirrored(seat) else "left"
	flippers[seat]["upper_" + side] = upper
	# The gap between the pivot and the wall is narrower than a ball, so a
	# guide rail closes it and turns a ball rolling down the wall onto the
	# bat instead of letting it jam there.
	_rail(seat, [Vector2(pivot.x + 0.075, -(TableGeometry.ROW_HALF - 0.003)),
		Vector2(pivot.x + 0.004, pivot.y - 0.006)], palette.chrome, 0.006, 0.03)
	# Pop bumper triangle above the slings.
	for p: Vector2 in [Vector2(0.64, -0.11), Vector2(0.64, 0.09), Vector2(0.76, -0.01)]:
		var b := PopBumper.new()
		b.setup(L(seat, p.x, p.y), palette.bumper_cap(), palette.chrome, palette.rubber)
		add_child(b)
		bumpers.append(b)
		b.fired.connect(func(ball: Ball) -> void: feature.emit(&"pop", seat, ball))
	# Drop target bank along the shooter-lane wall, facing across the row.
	var bank := DropTargetBank.new()
	bank.name = "Bank%d" % seat
	add_child(bank)
	var pts := []
	for i in 3:
		pts.append(L(seat, 0.45 + 0.042 * float(i), TableGeometry.ROW_HALF - 0.022))
	var face_dir := (L(seat, 0.5, 0.0) - L(seat, 0.5, 0.1)).normalized()
	bank.setup(pts, face_dir, palette.insert(Palette.SEAT_COLORS[seat]), palette.steel)
	bank.balls_provider = func() -> Array: return balls_provider.call() if balls_provider.is_valid() else []
	bank.target_down.connect(func(ball: Ball, _i: int) -> void: feature.emit(&"target", seat, ball))
	bank.bank_complete.connect(func(ball: Ball) -> void: feature.emit(&"bank", seat, ball))
	banks[seat] = bank
	# Seat-coloured arrow inserts up the axis between the slings.
	var lamps: Array[StandardMaterial3D] = []
	for i in 4:
		var u := 0.22 + 0.055 * float(i)
		var m := palette.insert(Palette.SEAT_COLORS[seat])
		var disc := CylinderMesh.new()
		disc.top_radius = 0.012 - 0.0015 * float(i)
		disc.bottom_radius = disc.top_radius
		disc.height = 0.0012
		_mesh(disc, _on_surface(L(seat, u, 0.0), 0.0004), m)
		lamps.append(m)
	inserts[seat] = lamps


# --- centre ----------------------------------------------------------------

func _build_centre() -> void:
	# Chrome dome over the apex so no ball can balance there.
	var dome := StaticBody3D.new()
	dome.position = TableGeometry.surface_point(Vector2.ZERO)
	var shape := SphereShape3D.new()
	shape.radius = 0.05
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position.y = -0.02
	dome.add_child(collider)
	dome.physics_material_override = PhysicsMaterial.new()
	dome.physics_material_override.bounce = 0.4
	add_child(dome)
	var dome_mesh := SphereMesh.new()
	dome_mesh.radius = 0.05
	dome_mesh.height = 0.06
	dome_mesh.is_hemisphere = true
	_mesh(dome_mesh, Transform3D(Basis.IDENTITY, dome.position + Vector3(0, -0.02, 0)), palette.chrome)
	# Ring of twelve clear lamp inserts round the rosette.
	var ring_lamps: Array[StandardMaterial3D] = []
	for i in 12:
		var t := TAU * float(i) / 12.0
		var p := Vector2(cos(t), sin(t)) * 0.16
		var m := palette.insert(Color(1.0, 0.92, 0.75))
		var disc := CylinderMesh.new()
		disc.top_radius = 0.016
		disc.bottom_radius = 0.016
		disc.height = 0.0012
		_mesh(disc, _on_surface(p, 0.0004), m)
		ring_lamps.append(m)
	inserts[0] = ring_lamps
	# A bumper on the ridge at the middle of each row, as on the concept.
	for p: Vector2 in [Vector2(0.0, TableGeometry.ROW_CENTRE), Vector2(0.0, -TableGeometry.ROW_CENTRE)]:
		var b := PopBumper.new()
		b.setup(p, palette.bumper_cap(), palette.chrome, palette.rubber)
		add_child(b)
		bumpers.append(b)
		b.fired.connect(func(ball: Ball) -> void: feature.emit(&"pop", 0, ball))
	# Row dividers between the paired shooter lanes at each end.
	for sx: float in [-1.0, 1.0]:
		var a := Vector2(sx * TableGeometry.HALF_WIDTH, 0.0)
		var b := Vector2(sx * (TableGeometry.HALF_WIDTH - TableGeometry.POCKET_INSET - LANE_TOP_U + 0.02), 0.0)
		Walls.segment(self, a, b, TableGeometry.DIVIDER_THICKNESS, 0.045, palette.chrome, 0.3)
		# A slim end post: a fat one would catch balls leaving the lanes.
		Walls.post(self, b, 0.003, 0.045, palette.chrome, palette.rubber)


## Local pocket coordinates of a ball in its quadrant, for drain checks.
static func ball_local(ball: Ball) -> Dictionary:
	var p := Vector2(ball.global_position.x, ball.global_position.z)
	var seat := TableGeometry.seat_at(p.x, p.y)
	return {"seat": seat, "local": TableGeometry.world_to_local(seat, p)}


## The seat whose apron a ball has rolled under, or 0. A ball in the air
## above an apron is still in play (PLAN.md 2.6).
static func is_drained(ball: Ball) -> int:
	var info := ball_local(ball)
	var l: Vector2 = info["local"]
	var p := ball.global_position
	if l.x >= DRAIN_U or p.y - TableGeometry.surface_height(p.x, p.z) >= APRON_LIFT:
		return 0
	return info["seat"]
