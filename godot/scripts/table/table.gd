class_name Table
extends Node3D
## Builds the whole machine: cabinet, playfield, four reflected corner
## assemblies and the shared centre. Gameplay code talks to the devices
## through the arrays and signals exposed here.

## A feature fired for a ball; `seat` is the corner the device belongs to
## (0 for shared centre hardware).
signal feature(kind: StringName, seat: int, ball: Ball)
## A spinner completed a full turn for the driver it latched at contact.
signal spun(seat: int, driver: int, at: Vector3)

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
const RAMP_ENTRY_U := 0.56
const RAMP_TURN_U := 0.76
const RAMP_ENTRY_S := -0.16
const RAMP_RETURN_S := -0.285
const RAMP_HEIGHT := 0.062
const SAUCER_U := 0.93
const SAUCER_S := -0.02
const LANE_ARC_RADIUS := 0.09

var palette: Palette
## flippers[seat] = {"left": Flipper, "right": Flipper} in the player's terms.
var flippers := {}
var plungers := {}
var lane_rest := {}
var bumpers: Array[PopBumper] = []
var banks := {}
var ramps := {}
var saucers := {}
var spinners := {}
var inserts := {}
## Amber shot arrows share one bulb circuit per device type across the table.
var shot_lamps := {}
var diving_bell: DivingBell
var balls_provider: Callable
var _lamp_glass: StandardMaterial3D


func build(p_palette: Palette) -> void:
	palette = p_palette
	_lamp_glass = palette.insert(Color(1.0, 0.72, 0.38))
	_lamp_glass.emission_energy_multiplier = 1.8
	add_child(Playfield.new(palette.playfield))
	_build_cabinet()
	for seat in TableGeometry.SEATS:
		_build_corner(seat)
	_build_centre()
	Batcher.merge_static(self, palette.static_materials() + shot_lamps.values() + [_lamp_glass])
	diving_bell = DivingBell.new()
	add_child(diving_bell)
	diving_bell.build()


# --- helpers ---------------------------------------------------------------

func L(seat: int, u: float, s: float) -> Vector2:
	return TableGeometry.local_to_world(seat, u, s)


func _rail(seat: int, pts: Array, material: Material, thickness := WALL_T, height := RAIL_H, bounce := 0.45,
		sleeve: Material = null) -> void:
	var world := PackedVector2Array()
	for p in pts:
		world.append(L(seat, p.x, p.y))
	Walls.polyline(self, world, thickness, height, material, bounce)
	if sleeve:
		for i in world.size() - 1:
			Walls.tube(self, world[i], world[i + 1], thickness * 0.75, height - 0.002, sleeve)


func _mesh(mesh: Mesh, at: Transform3D, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = at
	view.material_override = material
	add_child(view)
	return view


## A cream silkscreen ring around a lamp insert.
func _halo(p: Vector2, radius: float) -> void:
	var ring := TorusMesh.new()
	ring.inner_radius = radius + 0.0015
	ring.outer_radius = radius + 0.0035
	ring.rings = 24
	ring.ring_segments = 4
	var at := _on_surface(p, 0.0003)
	at.basis = at.basis.scaled(Vector3(1, 0.05, 1))
	_mesh(ring, at, palette.ink)


func _on_surface(p: Vector2, lift := 0.0) -> Transform3D:
	return Transform3D(Walls.upright(TableGeometry.surface_normal(p.x, p.y)), TableGeometry.surface_point(p, lift))


# --- cabinet ---------------------------------------------------------------

func _build_cabinet() -> void:
	var w := TableGeometry.HALF_WIDTH
	var d := TableGeometry.HALF_DEPTH
	# Collision: four tall walls just outside the playfield.
	for spec: Array in [[Vector2(0, -d - 0.03), Vector3(2.0 * w + 0.12, 0.5, 0.06)],
			[Vector2(0, d + 0.03), Vector3(2.0 * w + 0.12, 0.5, 0.06)],
			[Vector2(-w - 0.03, 0), Vector3(0.06, 0.5, 2.0 * d + 0.12)],
			[Vector2(w + 0.03, 0), Vector3(0.06, 0.5, 2.0 * d + 0.12)]]:
		var body := StaticBody3D.new()
		body.physics_material_override = PhysicsMaterial.new()
		body.physics_material_override.bounce = 0.35
		body.position = Vector3(spec[0].x, 0.1, spec[0].y)
		var box := BoxShape3D.new()
		box.size = spec[1]
		var collider := CollisionShape3D.new()
		collider.shape = box
		body.add_child(collider)
		add_child(body)
	# Visible frame, after the concept: a stainless steel surround held by
	# bolts, with a strip of the wooden cabinet showing inside it.
	const FRAME := 0.075
	const WOOD := 0.016
	var top := GLASS_Y + 0.008
	for side in 4:
		var horizontal := side < 2
		var sign := -1.0 if side % 2 == 0 else 1.0
		var length := 2.0 * w + 2.0 * FRAME if horizontal else 2.0 * d
		var along := Vector3.RIGHT if horizontal else Vector3.BACK
		var out := Vector3(0, 0, sign) if horizontal else Vector3(sign, 0, 0)
		var edge := d if horizontal else w
		# Steel band, raised a little above the ridge so it frames the glass.
		var band := BoxMesh.new()
		band.size = along * length + out.abs() * FRAME + Vector3(0, 0.03, 0)
		var centre := out * (edge + WOOD + FRAME * 0.5)
		_mesh(band, Transform3D(Basis.IDENTITY, centre + Vector3.UP * (top - 0.019)), palette.brushed)
		# The pressed metal has a shallow crown across its width. Its
		# changing normal breaks up the reflection from the overhead tubes.
		var crown := CylinderMesh.new()
		crown.height = length
		crown.top_radius = FRAME * 0.5
		crown.bottom_radius = FRAME * 0.5
		crown.radial_segments = 20
		var basis := Basis(Vector3.BACK, PI * 0.5) if horizontal else Basis(Vector3.RIGHT, PI * 0.5)
		basis = basis.scaled(Vector3(1, 0.004 / (FRAME * 0.5), 1))
		_mesh(crown, Transform3D(basis, centre + Vector3.UP * (top - 0.004)), palette.brushed)
		# A folded inner edge catches a narrow highlight along the glass.
		var lip := CylinderMesh.new()
		lip.top_radius = 0.003
		lip.bottom_radius = 0.003
		lip.height = length
		lip.radial_segments = 8
		var axis := Basis(Vector3.BACK, PI * 0.5) if horizontal else Basis(Vector3.RIGHT, PI * 0.5)
		_mesh(lip, Transform3D(axis, out * (edge + WOOD + 0.004) + Vector3.UP * top), palette.steel)
		# Wooden cabinet side between the steel and the playfield, reaching
		# down past the lowest point of the playfield.
		var wood := BoxMesh.new()
		var wood_h := top + 0.05
		wood.size = along * (length if horizontal else length + 2.0 * WOOD) + out.abs() * WOOD + Vector3(0, wood_h, 0)
		_mesh(wood, Transform3D(Basis.IDENTITY, out * (edge + WOOD * 0.5) + Vector3(0, top - wood_h * 0.5, 0)), palette.wood)
		# Bolt heads along the band.
		var bolts := 9 if horizontal else 5
		for i in bolts:
			var t := lerpf(-0.5, 0.5, float(i) / float(bolts - 1)) * (length - FRAME)
			if horizontal and absf(t - (-0.64 if sign < 0.0 else 0.65)) < 0.205:
				continue
			var at := along * t + out * (edge + WOOD + FRAME * 0.5) + Vector3.UP * top
			_screw(Transform3D(Basis.IDENTITY, at), i * 1.73 + side)
	# Bulbs are recessed into each long wall above the playfield.
	for x: float in [-0.95, 0.0, 0.95]:
		for side: float in [-1.0, 1.0]:
			var y := TableGeometry.surface_height(x, side * d) + 0.085
			var wall := Transform3D(Basis(Vector3.RIGHT, -side * PI * 0.5), Vector3(x, y, side * d))
			var bezel := CylinderMesh.new()
			bezel.top_radius = 0.019
			bezel.bottom_radius = 0.023
			bezel.height = 0.006
			bezel.radial_segments = 20
			_mesh(bezel, wall, palette.brushed)
			var lens := SphereMesh.new()
			lens.radius = 0.015
			lens.height = 0.017
			lens.is_hemisphere = true
			lens.radial_segments = 16
			lens.rings = 5
			_mesh(lens, wall.translated_local(Vector3.UP * 0.003), _lamp_glass)
	_cabinet_plate("MIDNIGHT SALVAGE", Vector3(-0.64, top + 0.001, -d - WOOD - FRAME * 0.5), 0.40)
	_cabinet_plate("SPINNER  •  TARGET  •  RAMP", Vector3(0.65, top + 0.001, d + WOOD + FRAME * 0.5), 0.39)
	# Corner brackets over the band joints.
	for cx: float in [-1.0, 1.0]:
		for cz: float in [-1.0, 1.0]:
			var bracket := BoxMesh.new()
			bracket.size = Vector3(FRAME + 0.02, 0.008, FRAME + 0.02)
			var at := Vector3(cx * (w + WOOD + FRAME * 0.5), top + 0.004, cz * (d + WOOD + FRAME * 0.5))
			_mesh(bracket, Transform3D(Basis.IDENTITY, at), palette.brushed)
			_screw(Transform3D(Basis.IDENTITY, at + Vector3(-cx * 0.017, 0.005, -cz * 0.017)), cx + cz)
	# The cover meets the steel lip at the top of the wooden cabinet.
	var pane := PlaneMesh.new()
	pane.size = Vector2(w * 2.0, d * 2.0)
	var glazing := _mesh(pane, Transform3D(Basis.IDENTITY, Vector3.UP * (GLASS_Y + 0.005)), palette.glass)
	glazing.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var glass := StaticBody3D.new()
	var glass_box := BoxShape3D.new()
	glass_box.size = Vector3(2.0 * w + 0.2, 0.02, 2.0 * d + 0.2)
	var glass_collider := CollisionShape3D.new()
	glass_collider.shape = glass_box
	glass.add_child(glass_collider)
	glass.position.y = GLASS_Y
	add_child(glass)


## Enamel legend bolted to the steel surround.
func _cabinet_plate(legend: String, at: Vector3, width: float) -> void:
	var back := BoxMesh.new()
	back.size = Vector3(width, 0.003, 0.048)
	_mesh(back, Transform3D(Basis.IDENTITY, at), palette.hole)
	for side: float in [-1.0, 1.0]:
		_screw(Transform3D(Basis.IDENTITY, at + Vector3(side * (width * 0.5 - 0.015), 0.002, 0)), side)
	var label := Label3D.new()
	label.font = preload("res://fonts/oswald-latin-600-normal.woff2")
	label.text = legend
	label.font_size = 48
	label.pixel_size = 0.00058
	label.modulate = Color(0.89, 0.79, 0.59)
	label.outline_size = 0
	label.transform = Transform3D(Basis(Vector3.RIGHT, -PI * 0.5), at + Vector3.UP * 0.003)
	add_child(label)


## Slotted, bevelled head raised from the mounting surface.
func _screw(at: Transform3D, angle: float) -> void:
	var head := CylinderMesh.new()
	head.top_radius = 0.006
	head.bottom_radius = 0.008
	head.height = 0.003
	head.radial_segments = 14
	_mesh(head, at.translated_local(Vector3.UP * 0.0015), palette.chrome)
	var slot := BoxMesh.new()
	slot.size = Vector3(0.008, 0.0003, 0.0018)
	_mesh(slot, at.rotated_local(Vector3.UP, angle).translated_local(Vector3.UP * head.height), palette.hole)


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
	# Spinner and ramp share an entrance. One arrow points at the spinner
	# from its approach, the other up the climb just beyond the spinner.
	_shot_insert(&"pop", L(seat, 0.53, 0.035), L(seat, 0.62, 0.02))
	_shot_insert(&"target", L(seat, 0.48, 0.21), L(seat, 0.49, TableGeometry.ROW_HALF))
	_shot_insert(&"spinner", L(seat, RAMP_ENTRY_U - 0.11, RAMP_ENTRY_S), L(seat, RAMP_ENTRY_U, RAMP_ENTRY_S))
	_shot_insert(&"ramp", L(seat, RAMP_ENTRY_U + 0.01, RAMP_ENTRY_S + 0.058), L(seat, RAMP_ENTRY_U + 0.07, RAMP_ENTRY_S))


func _shot_insert(kind: StringName, p: Vector2, toward: Vector2) -> void:
	if not shot_lamps.has(kind):
		shot_lamps[kind] = palette.insert(Color(1.0, 0.65, 0.16))
	var forward := (toward - p).normalized()
	var side := forward.orthogonal()
	var outline := PackedVector2Array([forward * 0.023, side * 0.014 - forward * 0.012,
		-forward * 0.018, -side * 0.014 - forward * 0.012])
	var at := _on_surface(p, 0.0005)
	_mesh(MeshKit.extrude(outline, 0.0008), at, palette.brushed)
	for i in outline.size():
		outline[i] *= 0.76
	_mesh(MeshKit.extrude(outline, 0.0011), at, shot_lamps[kind])



func _build_lanes_and_guides(seat: int) -> void:
	var half := TableGeometry.ROW_HALF
	for k: float in [-1.0, 1.0]:
		# Outlane/inlane separator: a chrome rail from a rubber-ringed post
		# down beside the outlane, then angled in to the flipper base.
		var top := Vector2(0.40, k * (half - 0.046))
		var bend := Vector2(0.21, k * (half - 0.046))
		# Finish flush with the bat's face at the pivot, so a ball leaving
		# the inlane rolls straight onto the flipper without a notch.
		var end := Vector2(FLIPPER_PIVOT.x + 0.012, k * FLIPPER_PIVOT.y)
		_rail(seat, [top, bend, end], palette.steel, 0.006, 0.03, 0.45, palette.rubber)
		Walls.post(self, L(seat, top.x, top.y), 0.009, 0.032, palette.chrome, palette.rubber)
		# Seal the wedge between each flipper base and the apron.
		_rail(seat, [Vector2(FLIPPER_PIVOT.x - 0.006, k * (FLIPPER_PIVOT.y + 0.011)),
			Vector2(APRON_U + 0.002, k * 0.165)], palette.chrome, 0.006, 0.03)
	# Shooter lane inner wall along the row edge on the positive side.
	_rail(seat, [Vector2(-0.02, half + 0.003), Vector2(LANE_TOP_U - 0.06, half + 0.003)],
		palette.steel, 0.006, 0.04, 0.45, palette.rubber)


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
	_rail(seat, pts, palette.steel, 0.008, 0.045, 0.3, palette.rubber)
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
	for u: float in [-0.103, 0.032]:
		for side: float in [-1.0, 1.0]:
			_screw(_on_surface(L(seat, u, side * (half - 0.027)), APRON_LIFT + 0.004), side + u * 16.0)
	# A maker-style legend identifies this apron when the lower rail calls
	# out an attack or a lead change by colour name.
	var legend := Label3D.new()
	legend.text = Palette.SEAT_NAMES[seat].to_upper()
	legend.font = preload("res://fonts/oswald-latin-600-normal.woff2")
	legend.font_size = 48
	legend.pixel_size = 0.00093
	legend.modulate = Palette.CREAM
	legend.outline_size = 0
	var printed := _on_surface(L(seat, -0.045, 0.15), APRON_LIFT + 0.0048)
	var turn := PI * 0.5 if TableGeometry.pocket_origin(seat).x < 0.0 else -PI * 0.5
	legend.transform = printed.rotated_local(Vector3.UP, turn).rotated_local(Vector3.RIGHT, -PI * 0.5)
	add_child(legend)
	# Lid collision: the ball rolls under the apron into the drain, never over.
	var lid := StaticBody3D.new()
	lid.transform = frame
	var shape := ConvexPolygonShape3D.new()
	shape.points = MeshKit.extrude_points(local, 0.03, 0.0)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	lid.add_child(collider)
	add_child(lid)
	# A printed cream border inset from the apron's edge.
	var border := PackedVector2Array()
	var mid := Vector2.ZERO
	for p in local:
		mid += p
	mid /= float(local.size())
	for p in local:
		border.append(mid + (p - mid) * 0.9)
	_ink_outline(frame, border, 0.0025)
	# The seat's symbol sits toward the outer wall; the score is printed in
	# the middle of the apron by the overlay.
	var symbol_at := frame.affine_inverse() * TableGeometry.surface_point(L(seat, -0.05, -0.2), 0.032)
	_add_symbol(seat, frame, Vector2(symbol_at.x, symbol_at.z))


## Thin cream lines along a closed outline in an apron's frame.
func _ink_outline(frame: Transform3D, pts: PackedVector2Array, width: float) -> void:
	for i in pts.size():
		var a := pts[i]
		var b := pts[(i + 1) % pts.size()]
		var mesh := BoxMesh.new()
		mesh.size = Vector3(a.distance_to(b) + width, 0.001, width)
		var mid := (a + b) * 0.5
		var at := frame * Transform3D(Basis(Vector3.UP, -(b - a).angle()), Vector3(mid.x, 0.0045, mid.y))
		_mesh(mesh, at, palette.ink)


## Cream inlaid seat symbol on the apron, so seats differ by shape as well
## as colour.
func _add_symbol(seat: int, frame: Transform3D, c: Vector2) -> void:
	var size := 0.04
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
	_ink_outline(frame, pts, 0.004)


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
	_build_ramp(seat)
	# Lock saucer high on the seat's axis, below the ridge: a shot up the
	# middle that dies there drops in. It kicks back toward the flippers.
	var saucer := Saucer.new()
	saucer.name = "Saucer%d" % seat
	add_child(saucer)
	var at := L(seat, SAUCER_U, SAUCER_S)
	saucer.setup(at, L(seat, SAUCER_U - 1.0, SAUCER_S - 0.15) - at, palette.chrome, palette.hole)
	saucer.balls_provider = func() -> Array: return balls_provider.call() if balls_provider.is_valid() else []
	saucer.lamp.light_color = Palette.SEAT_COLORS[seat]
	saucers[seat] = saucer
	# Pop bumper triangle above the slings, right of the ramp entrance.
	for p: Vector2 in [Vector2(0.62, 0.02), Vector2(0.62, 0.15), Vector2(0.74, 0.085)]:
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
		_halo(L(seat, u, 0.0), disc.top_radius)
		lamps.append(m)
	inserts[seat] = lamps


## A clear ramp on the outer side of each corner, as on the concept: the
## entrance faces the flippers, the ramp climbs, turns back toward the
## outer wall over a U-bend and drops the ball into that side's inlane.
## A made ramp scores and returns the ball safely to the player's flipper.
func _build_ramp(seat: int) -> void:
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
	var world := PackedVector2Array()
	for p in pts:
		world.append(L(seat, p.x, p.y))
	var ramp := Ramp.new()
	ramp.name = "Ramp%d" % seat
	add_child(ramp)
	ramp.build(world, PackedFloat32Array(hs), crest, palette.clear_plastic, palette.chrome)
	ramp.made.connect(func(ball: Ball) -> void: feature.emit(&"ramp", seat, ball))
	ramps[seat] = ramp
	# A spinner across the lane just before the ramp entrance.
	var spinner := Spinner.new()
	spinner.name = "Spinner%d" % seat
	add_child(spinner)
	var at := L(seat, RAMP_ENTRY_U - 0.045, RAMP_ENTRY_S)
	spinner.setup(at, L(seat, RAMP_ENTRY_U + 0.1, RAMP_ENTRY_S) - at, palette.chrome, palette.steel)
	spinner.turned.connect(func(driver: int) -> void: spun.emit(seat, driver, spinner.global_position))
	spinners[seat] = spinner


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
		_halo(p, disc.top_radius)
		ring_lamps.append(m)
	inserts[0] = ring_lamps
	# A bumper on the ridge at the middle of each row, as on the concept.
	for p: Vector2 in [Vector2(0.0, TableGeometry.ROW_CENTRE), Vector2(0.0, -TableGeometry.ROW_CENTRE)]:
		_shot_insert(&"pop", p + Vector2(0.068, 0.0), p)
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
