class_name Table
extends Node3D
## Builds the whole machine: cabinet, playfield, four reflected corner
## assemblies and the shared centre, plus the selected TableDesign's own
## hardware and hero toy. Gameplay code talks to the devices through the
## arrays and signals exposed here.
##
## The helpers below `# --- helpers` are public so designs can place their
## hardware with the same conventions as the shared parts.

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
## Canonical outer ramp. An inner ramp reflects the lateral offsets.
const RAMP_ENTRY_U := 0.56
const RAMP_TURN_U := 0.76
const RAMP_ENTRY_S := -0.16
const RAMP_RETURN_S := -0.285
const RAMP_HEIGHT := 0.062
## Crossfire track: a cubic from the fork (leaving along the stem, LEAD
## metres to its first control point) into a straight of STRAIGHT metres
## (PULL metres to its last control point) that runs into the hub at
## APEX_ANGLE from the row axis.
const CROSS_LEAD := 0.25
const CROSS_PULL := 0.18
## A shorter approach from an inner ramp needs shorter handles or
## the inside edge folds back through the trough on the bend.
const INNER_CROSS_LEAD := 0.19
const INNER_CROSS_PULL := 0.09
const CROSS_STRAIGHT := 0.14
const CROSS_APEX_ANGLE := deg_to_rad(30.0)
## The tracks fall from the forks to a level cup over the centre dome.
const CROSS_HUB_H := 0.033
const CROSS_HALF_POINTS := 41
## How far the centre of the apex dome's 5 cm sphere sits below the apex.
const DOME_SINK := 0.032
## Index of the fork in each corner ramp's centreline.
const RAMP_FORK := 8
const LANE_ARC_RADIUS := 0.09
## The lane guide between each pair of exit arcs (see _build_lane_guide):
## how far uphill of the arcs' noses its point reaches, how far its point
## sits off the mirror line, and where each face meets its arc, in radians
## past the arc's nose.
const GUIDE_REACH := 0.08
const GUIDE_OFFSET := 0.006
const GUIDE_JOIN := -0.15
## A ball on the banked edge has its centre at EDGE_BANK_RISE plus its
## radius; the outer flipper guides stand a few millimetres above that.
const OUTER_GUIDE_H := Playfield.EDGE_BANK_RISE + TableGeometry.BALL_RADIUS + 0.006
## Centres of the enamel legends on the top and bottom bands, out toward
## the ends so the overlay's timer and rail readouts have the middle.
const PLATE_TOP_X := -0.74
const PLATE_BOTTOM_X := 0.75

var palette: Palette
var design: TableDesign
## Only the lower assembly turns. The shooter and apron still follow the
## fall line. A shorter shooter leaves the diagonal to the rosette clear.
var lower_frame := Transform2D.IDENTITY
var lane_top := LANE_TOP_U
var lane_radius := LANE_ARC_RADIUS
## flippers[seat] = {"left": Flipper, "right": Flipper} in the player's terms.
var flippers := {}
var plungers := {}
var lane_rest := {}
var bumpers: Array[PopBumper] = []
var banks := {}
var ramps := {}
var saucers := {}
var spinners := {}
var routes: RampRoutes
## route_lamps[seat] lights while the corner's ramp is set to CROSSFIRE.
var route_lamps := {}
## Every device with a reset() for a new match, in build order.
var devices: Array = []
## progress[seat] is the corner device whose lit_count() the seat's four
## arrow inserts show (PLAN.md lamps: nothing blinks without a reason).
var progress := {}
## Mechanism balls that never enter play (captive balls), so the lacquer
## can reflect them like balls in play.
var captive_balls: Array[Node3D] = []
var inserts := {}
## Amber shot arrows share one bulb circuit per device type across the table.
var shot_lamps := {}
var hero: HeroToy
var balls_provider: Callable
var _lamp_glass: StandardMaterial3D


func build(p_palette: Palette, p_design: TableDesign = null) -> void:
	palette = p_palette
	design = p_design if p_design != null else SalvageDesign.new()
	if design.layout == TableDesign.Layout.CENTRE:
		var hinge := Vector2(FLIPPER_PIVOT.x, 0.0)
		var axis := -TableGeometry.canonical_pocket_origin() - hinge
		lower_frame = Transform2D(axis.angle(), hinge - hinge.rotated(axis.angle()))
		lane_top = 0.56
		lane_radius = 0.064
	_lamp_glass = palette.insert(Color(1.0, 0.72, 0.38))
	_lamp_glass.emission_energy_multiplier = 1.8
	add_child(Playfield.new(palette.playfield))
	_build_cabinet()
	for seat in TableGeometry.SEATS:
		_build_corner(seat)
	if ramps.size() == TableGeometry.SEATS.size():
		_build_routes()
	_build_centre()
	Batcher.merge_static(self, palette.static_materials() + shot_lamps.values() + [_lamp_glass]
		+ design.static_materials())
	hero = design.make_hero()
	if hero != null:
		hero.name = "Hero"
		add_child(hero)
		hero.build()
		if routes != null:
			# Keep the full overhead silhouette, but fit the hanging toy
			# between the glass and the top of a ball on the tracks.
			hero.scale.y = 0.68
			hero.position.y = HeroToy.GLASS_PANE * (1.0 - hero.scale.y)


# --- helpers ---------------------------------------------------------------

func L(seat: int, u: float, s: float) -> Vector2:
	return TableGeometry.local_to_world(seat, u, s)


func rail(seat: int, pts: Array, material: Material, thickness := WALL_T, height := RAIL_H, bounce := 0.45,
		sleeve: Material = null) -> void:
	var world := PackedVector2Array()
	for p in pts:
		world.append(L(seat, p.x, p.y))
	Walls.polyline(self, world, thickness, height, material, bounce)
	if sleeve:
		for i in world.size() - 1:
			Walls.tube(self, world[i], world[i + 1], thickness * 0.75, height - 0.002, sleeve)


## A solid block standing on the playfield over the seat-local convex
## polygon `pts`, `height` tall, so no ball can enter or rest in the space
## it fills. Returns the body.
func fill(seat: int, pts: Array, height: float) -> StaticBody3D:
	var solid := StaticBody3D.new()
	solid.physics_material_override = PhysicsMaterial.new()
	solid.physics_material_override.bounce = 0.3
	var points := PackedVector3Array()
	for p: Vector2 in pts:
		var w := L(seat, p.x, p.y)
		points.append(TableGeometry.surface_point(w, -0.004))
		points.append(TableGeometry.surface_point(w, height))
	var shape := ConvexPolygonShape3D.new()
	shape.points = points
	var collider := CollisionShape3D.new()
	collider.shape = shape
	solid.add_child(collider)
	add_child(solid)
	return solid


## A guide from the cabinet wall onto an outer-wall upper flipper. Rails
## stand on the plain surface, but the banked edge rises up to
## Playfield.EDGE_BANK_RISE beside the wall, and a ball riding up the bank
## used to settle on a low rail's top against the wall. This guide stands
## OUTER_GUIDE_H tall, so a ball rolling on the bank meets its face below
## the top, and the space behind it is solid. It stays under the return
## ramps that pass over it on Midnight Salvage.
func add_outer_guide(seat: int, top: Vector2, bottom: Vector2) -> void:
	rail(seat, [top, bottom], palette.chrome, 0.006, OUTER_GUIDE_H)
	var wall_s := -TableGeometry.ROW_HALF
	fill(seat, [top, bottom, Vector2(bottom.x, wall_s), Vector2(top.x, wall_s)], OUTER_GUIDE_H)


func add_mesh(mesh: Mesh, at: Transform3D, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = at
	view.material_override = material
	add_child(view)
	return view


## A cream silkscreen ring around a lamp insert.
func halo(p: Vector2, radius: float) -> void:
	var ring := TorusMesh.new()
	ring.inner_radius = radius + 0.0015
	ring.outer_radius = radius + 0.0035
	ring.rings = 24
	ring.ring_segments = 4
	var at := on_surface(p, 0.0003)
	at.basis = at.basis.scaled(Vector3(1, 0.05, 1))
	add_mesh(ring, at, palette.ink)


func on_surface(p: Vector2, lift := 0.0) -> Transform3D:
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
		add_mesh(band, Transform3D(Basis.IDENTITY, centre + Vector3.UP * (top - 0.019)), palette.brushed)
		# The pressed metal has a shallow crown across its width. Its
		# changing normal breaks up the reflection from the overhead tubes.
		var crown := CylinderMesh.new()
		crown.height = length
		crown.top_radius = FRAME * 0.5
		crown.bottom_radius = FRAME * 0.5
		crown.radial_segments = 20
		var basis := Basis(Vector3.BACK, PI * 0.5) if horizontal else Basis(Vector3.RIGHT, PI * 0.5)
		basis = basis.scaled(Vector3(1, 0.004 / (FRAME * 0.5), 1))
		add_mesh(crown, Transform3D(basis, centre + Vector3.UP * (top - 0.004)), palette.brushed)
		# A folded inner edge catches a narrow highlight along the glass.
		var lip := CylinderMesh.new()
		lip.top_radius = 0.003
		lip.bottom_radius = 0.003
		lip.height = length
		lip.radial_segments = 8
		var axis := Basis(Vector3.BACK, PI * 0.5) if horizontal else Basis(Vector3.RIGHT, PI * 0.5)
		add_mesh(lip, Transform3D(axis, out * (edge + WOOD + 0.004) + Vector3.UP * top), palette.steel)
		# Wooden cabinet side between the steel and the playfield, reaching
		# down past the lowest point of the playfield.
		var wood := BoxMesh.new()
		var wood_h := top + 0.05
		wood.size = along * (length if horizontal else length + 2.0 * WOOD) + out.abs() * WOOD + Vector3(0, wood_h, 0)
		add_mesh(wood, Transform3D(Basis.IDENTITY, out * (edge + WOOD * 0.5) + Vector3(0, top - wood_h * 0.5, 0)), palette.wood)
		# Bolt heads along the band.
		var bolts := 9 if horizontal else 5
		for i in bolts:
			var t := lerpf(-0.5, 0.5, float(i) / float(bolts - 1)) * (length - FRAME)
			if horizontal and absf(t - (PLATE_TOP_X if sign < 0.0 else PLATE_BOTTOM_X)) < 0.205:
				continue
			var at := along * t + out * (edge + WOOD + FRAME * 0.5) + Vector3.UP * top
			screw(Transform3D(Basis.IDENTITY, at), i * 1.73 + side)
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
			add_mesh(bezel, wall, palette.brushed)
			var lens := SphereMesh.new()
			lens.radius = 0.015
			lens.height = 0.017
			lens.is_hemisphere = true
			lens.radial_segments = 16
			lens.rings = 5
			add_mesh(lens, wall.translated_local(Vector3.UP * 0.003), _lamp_glass)
	_cabinet_plate(design.plates[0], Vector3(PLATE_TOP_X, top + 0.001, -d - WOOD - FRAME * 0.5), 0.40)
	_cabinet_plate(design.plates[1], Vector3(PLATE_BOTTOM_X, top + 0.001, d + WOOD + FRAME * 0.5), 0.39)
	# Corner brackets over the band joints.
	for cx: float in [-1.0, 1.0]:
		for cz: float in [-1.0, 1.0]:
			var bracket := BoxMesh.new()
			bracket.size = Vector3(FRAME + 0.02, 0.008, FRAME + 0.02)
			var at := Vector3(cx * (w + WOOD + FRAME * 0.5), top + 0.004, cz * (d + WOOD + FRAME * 0.5))
			add_mesh(bracket, Transform3D(Basis.IDENTITY, at), palette.brushed)
			screw(Transform3D(Basis.IDENTITY, at + Vector3(-cx * 0.017, 0.005, -cz * 0.017)), cx + cz)
	# The cover meets the steel lip at the top of the wooden cabinet.
	var pane := PlaneMesh.new()
	pane.size = Vector2(w * 2.0, d * 2.0)
	var glazing := add_mesh(pane, Transform3D(Basis.IDENTITY, Vector3.UP * (GLASS_Y + 0.005)), palette.glass)
	glazing.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	var glass := StaticBody3D.new()
	var glass_box := BoxShape3D.new()
	glass_box.size = Vector3(2.0 * w + 0.2, 0.02, 2.0 * d + 0.2)
	var glass_collider := CollisionShape3D.new()
	glass_collider.shape = glass_box
	glass.add_child(glass_collider)
	glass.position.y = GLASS_Y
	add_child(glass)


## Enamel legend bolted to the steel surround. A legend too long for
## `width` widens the plate toward the middle of the side, keeping its
## outer end and the screws clear of the text.
func _cabinet_plate(legend: String, at: Vector3, width: float) -> void:
	const FONT := preload("res://fonts/oswald-latin-600-normal.woff2")
	const FONT_SIZE := 48
	const PIXEL := 0.00058
	const SCREW_ROOM := 0.06
	var text_width := FONT.get_string_size(legend, HORIZONTAL_ALIGNMENT_LEFT, -1, FONT_SIZE).x * PIXEL
	var grown := maxf(width, text_width + SCREW_ROOM)
	at.x -= signf(at.x) * (grown - width) * 0.5
	width = grown
	var back := BoxMesh.new()
	back.size = Vector3(width, 0.003, 0.048)
	add_mesh(back, Transform3D(Basis.IDENTITY, at), palette.hole)
	for side: float in [-1.0, 1.0]:
		screw(Transform3D(Basis.IDENTITY, at + Vector3(side * (width * 0.5 - 0.015), 0.002, 0)), side)
	var label := Label3D.new()
	label.font = FONT
	label.text = legend
	label.font_size = FONT_SIZE
	label.pixel_size = PIXEL
	label.modulate = design.accent
	label.outline_size = 0
	label.transform = Transform3D(Basis(Vector3.RIGHT, -PI * 0.5), at + Vector3.UP * 0.003)
	add_child(label)


## Slotted, bevelled head raised from the mounting surface.
func screw(at: Transform3D, angle: float) -> void:
	var head := CylinderMesh.new()
	head.top_radius = 0.006
	head.bottom_radius = 0.008
	head.height = 0.003
	head.radial_segments = 14
	add_mesh(head, at.translated_local(Vector3.UP * 0.0015), palette.chrome)
	var slot := BoxMesh.new()
	slot.size = Vector3(0.008, 0.0003, 0.0018)
	add_mesh(slot, at.rotated_local(Vector3.UP, angle).translated_local(Vector3.UP * head.height), palette.hole)


# --- corner assemblies -----------------------------------------------------

func _build_corner(seat: int) -> void:
	var mirrored := TableGeometry.is_mirrored(seat)
	var normal := TableGeometry.pocket_normal(seat)
	var inward2 := TableGeometry.reflect(seat, lower_frame.x)
	var inward := Vector3(inward2.x, 0, inward2.y)

	# Flippers. +s is the player's right in seat 1's frame; reflection swaps it.
	var pair := {}
	for k: float in [-1.0, 1.0]:
		var pivot := Vector2(FLIPPER_PIVOT.x, FLIPPER_PIVOT.y * k)
		var tip := lower_frame * (pivot + Vector2(FLIPPER_REST.x, FLIPPER_REST.y * k))
		pivot = lower_frame * pivot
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
	design.build_corner(self, seat)
	_build_seat_arrows(seat)


func shot_insert(kind: StringName, p: Vector2, toward: Vector2) -> void:
	if not shot_lamps.has(kind):
		shot_lamps[kind] = palette.insert(Color(1.0, 0.65, 0.16))
	var forward := (toward - p).normalized()
	var side := forward.orthogonal()
	var outline := PackedVector2Array([forward * 0.023, side * 0.014 - forward * 0.012,
		-forward * 0.018, -side * 0.014 - forward * 0.012])
	var at := on_surface(p, 0.0005)
	add_mesh(MeshKit.extrude(outline, 0.0008), at, palette.brushed)
	for i in outline.size():
		outline[i] *= 0.76
	add_mesh(MeshKit.extrude(outline, 0.0011), at, shot_lamps[kind])



func _build_lanes_and_guides(seat: int) -> void:
	var half := TableGeometry.ROW_HALF
	for k: float in [-1.0, 1.0]:
		# Outlane/inlane separator: a chrome rail from a rubber-ringed post
		# down beside the outlane, then angled in to the flipper base.
		var top := Vector2(0.40, k * (half - 0.046))
		var bend := Vector2(0.21, k * (half - 0.046))
		# Finish flush with the bat's face at the pivot, so a ball leaving
		# the inlane rolls straight onto the flipper without a notch.
		if design.layout == TableDesign.Layout.CENTRE:
			bend.x = 0.18 if k > 0 else 0.27
		var end := lower_frame * Vector2(FLIPPER_PIVOT.x + 0.012, k * FLIPPER_PIVOT.y)
		rail(seat, [top, bend, end], palette.steel, 0.006, 0.03, 0.45, palette.rubber)
		Walls.post(self, L(seat, top.x, top.y), 0.009, 0.032, palette.chrome, palette.rubber)
		# Seal the wedge between each flipper base and the apron.
		rail(seat, [lower_frame * Vector2(FLIPPER_PIVOT.x - 0.006, k * (FLIPPER_PIVOT.y + 0.011)),
			Vector2(APRON_U + 0.002, k * 0.165)], palette.chrome, 0.006, 0.03)
	# Shooter lane inner wall along the row edge on the positive side.
	rail(seat, [Vector2(-0.02, half + 0.003), Vector2(lane_top - 0.06, half + 0.003)],
		palette.steel, 0.006, 0.04, 0.45, palette.rubber)


func _build_slings(seat: int) -> void:
	for k: float in [-1.0, 1.0]:
		var a := lower_frame * Vector2(0.17, k * 0.118)
		var b := lower_frame * Vector2(0.34, k * 0.215)
		var c := lower_frame * Vector2(0.215, k * 0.205)
		# Trim the inner sling to leave a full inlane beside the shooter.
		if design.layout == TableDesign.Layout.CENTRE and k > 0:
			a = Vector2(0.154, 0.13)
			b = Vector2(0.29, 0.215)
			c = Vector2(0.195, 0.195)
		var sling := Slingshot.new()
		sling.name = "Sling%d_%d" % [seat, int(k)]
		sling.setup(L(seat, a.x, a.y), L(seat, b.x, b.y), L(seat, c.x, c.y),
			palette.white_rubber, palette.sling_plastic(seat), palette.chrome)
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
	rail(seat, [Vector2(rest_tip.x - 0.06, lane_s - 0.03), Vector2(rest_tip.x - 0.06, lane_s + 0.03)],
		palette.steel, 0.01, 0.04)
	# Exit arc at the top of the lane turns the ball back across its row.
	var centre := _exit_arc_centre()
	var outer_r := _exit_arc_radius()
	var pts := []
	for i in 15:
		var t := PI * 0.5 - PI * 0.62 * float(i) / 14.0
		pts.append(centre + Vector2(cos(t), sin(t)) * outer_r)
	rail(seat, pts, palette.steel, 0.008, 0.045, 0.3, palette.rubber)
	# One-way gate across the lane mouth, slanted so a ball held against it
	# from above rolls off toward the field.
	var gate_inner := Vector2(lane_top - 0.06, TableGeometry.ROW_HALF + 0.004)
	var gate_outer := Vector2(lane_top - 0.047, TableGeometry.ROW_HALF + TableGeometry.LANE_WIDTH)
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
	var frame := on_surface(centre, APRON_LIFT)
	var local := PackedVector2Array()
	for p in world:
		var l := frame.affine_inverse() * TableGeometry.surface_point(p, APRON_LIFT)
		local.append(Vector2(l.x, l.z))
	var plate := add_mesh(MeshKit.extrude(local, 0.004, 0.0), frame, palette.plate(seat))
	plate.name = "Apron%d" % seat
	for u: float in [-0.103, 0.032]:
		for side: float in [-1.0, 1.0]:
			screw(on_surface(L(seat, u, side * (half - 0.027)), APRON_LIFT + 0.004), side + u * 16.0)
	# A maker-style legend identifies this apron when the lower rail calls
	# out an attack or a lead change by colour name.
	var legend := Label3D.new()
	legend.text = Palette.SEAT_NAMES[seat].to_upper()
	legend.font = preload("res://fonts/oswald-latin-600-normal.woff2")
	legend.font_size = 48
	legend.pixel_size = 0.00093
	legend.modulate = Palette.CREAM
	legend.outline_size = 0
	var printed := on_surface(L(seat, -0.045, 0.15), APRON_LIFT + 0.0048)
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
		add_mesh(mesh, at, palette.ink)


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


## Seat-coloured arrow inserts up the axis between the slings. They show
## the corner's progress device.
func _build_seat_arrows(seat: int) -> void:
	var lamps: Array[StandardMaterial3D] = []
	for i in 4:
		var at := lower_frame * Vector2(0.22 + 0.055 * float(i), 0.0)
		var p := L(seat, at.x, at.y)
		var m := palette.insert(Palette.SEAT_COLORS[seat])
		var disc := CylinderMesh.new()
		disc.top_radius = 0.012 - 0.0015 * float(i)
		disc.bottom_radius = disc.top_radius
		disc.height = 0.0012
		add_mesh(disc, on_surface(p, 0.0004), m)
		halo(p, disc.top_radius)
		lamps.append(m)
	inserts[seat] = lamps


# --- devices designs place ---------------------------------------------------

## An upper flipper driven with the player's matching lower flipper. `pivot`
## and `tip` are seat-local (u, s); the side is the player's side it sits on.
func add_upper_flipper(seat: int, pivot: Vector2, tip: Vector2) -> Flipper:
	var normal := TableGeometry.pocket_normal(seat)
	var inward2 := TableGeometry.inward(seat)
	var upper := Flipper.new()
	upper.name = "Upper%d" % seat
	add_child(upper)
	upper.setup(seat, TableGeometry.surface_point(L(seat, pivot.x, pivot.y), 0.0005),
		TableGeometry.surface_point(L(seat, tip.x, tip.y), 0.0005), normal,
		Vector3(inward2.x, 0, inward2.y), palette.cream_plastic, palette.rubber)
	# Local -s is the player's left in seat 1's frame; reflection swaps it.
	var on_right := (pivot.y > 0.0) != TableGeometry.is_mirrored(seat)
	flippers[seat]["upper_right" if on_right else "upper_left"] = upper
	return upper


func add_bumper(seat: int, p: Vector2) -> PopBumper:
	var b := PopBumper.new()
	b.setup(L(seat, p.x, p.y), palette.bumper_cap(), palette.chrome, palette.rubber)
	add_child(b)
	bumpers.append(b)
	b.fired.connect(func(ball: Ball) -> void: feature.emit(&"pop", seat, ball))
	return b


func add_rollovers(seat: int, bottom: Vector2, color: Color) -> void:
	var lanes := RolloverLanes.new()
	add_child(lanes)
	lanes.setup(self, seat, bottom, 3, color)
	lanes.lit.connect(func(ball: Ball, _i: int) -> void: feature.emit(&"rollover", seat, ball))
	lanes.completed.connect(func(ball: Ball) -> void: feature.emit(&"glyphs", seat, ball))
	devices.append(lanes)
	progress[seat] = lanes


## A lock saucer at seat-local `at`; it kicks toward seat-local `toward`.
func add_saucer(seat: int, at: Vector2, toward: Vector2, kind: StringName = &"") -> Saucer:
	var saucer := Saucer.new()
	saucer.name = "Saucer%d" % seat
	add_child(saucer)
	var p := L(seat, at.x, at.y)
	saucer.setup(p, L(seat, toward.x, toward.y) - p, palette.chrome, palette.hole)
	saucer.balls_provider = func() -> Array: return balls_provider.call() if balls_provider.is_valid() else []
	saucer.lamp.light_color = Palette.SEAT_COLORS[seat]
	if kind != &"":
		saucer.captured.connect(func(ball: Ball) -> void: feature.emit(kind, seat, ball))
	saucers[seat] = saucer
	devices.append(saucer)
	return saucer


## A drop-target bank at seat-local points, facing seat-local `facing`.
## Drop targets at seat-local `points`, facing seat-local `facing`. Faces
## are the seat's colour unless the table gives `face_material`.
func add_bank(seat: int, points: Array, facing: Vector2, reset_delay := DropTargetBank.RESET_DELAY,
		face := DropTargetBank.Face.PLAIN, face_material: Material = null) -> DropTargetBank:
	var bank := DropTargetBank.new()
	bank.name = "Bank%d" % seat
	bank.reset_delay = reset_delay
	bank.face = face
	add_child(bank)
	var world := []
	for p: Vector2 in points:
		world.append(L(seat, p.x, p.y))
	var origin := L(seat, 0.0, 0.0)
	var material := face_material if face_material != null else palette.insert(Palette.SEAT_COLORS[seat])
	bank.setup(world, L(seat, facing.x, facing.y) - origin, material, palette.steel)
	bank.balls_provider = func() -> Array: return balls_provider.call() if balls_provider.is_valid() else []
	bank.target_down.connect(func(ball: Ball, _i: int) -> void: feature.emit(&"target", seat, ball))
	bank.bank_complete.connect(func(ball: Ball) -> void: feature.emit(&"bank", seat, ball))
	banks[seat] = bank
	devices.append(bank)
	return bank


## A spinner across a lane centred at seat-local `at`, lane running toward
## seat-local `toward`.
func add_spinner(seat: int, at: Vector2, toward: Vector2, dressing := Spinner.Dressing.NONE) -> Spinner:
	var spinner := Spinner.new()
	spinner.name = "Spinner%d" % seat
	spinner.dressing = dressing
	add_child(spinner)
	var p := L(seat, at.x, at.y)
	spinner.setup(p, L(seat, toward.x, toward.y) - p, palette.chrome, palette.steel)
	spinner.turned.connect(func(driver: int) -> void: spun.emit(seat, driver, spinner.global_position))
	spinners[seat] = spinner
	devices.append(spinner)
	return spinner


## The two designs share a fork and RETURN bend, mirrored across the
## seat axis for a ramp on the inner side.
func add_return_ramp(seat: int, entry_s: float, style: Ramp.Style) -> void:
	var side := signf(entry_s)
	var return_s := side * absf(RAMP_RETURN_S)
	var pts: Array[Vector2] = []
	var hs: Array[float] = []
	# Entrance climb, ending at the fork.
	for i in RAMP_FORK + 1:
		var t := float(i) / float(RAMP_FORK)
		pts.append(Vector2(lerpf(RAMP_ENTRY_U, RAMP_TURN_U, t), entry_s))
		# Eases off the playfield but still climbs at the fork, so a ball
		# arriving there from a crossfire track rolls on down the stem.
		hs.append(RAMP_HEIGHT * (0.75 * t * t * (3.0 - 2.0 * t) + 0.25 * t))
	# U-turn toward the inlane. Its floor overlaps the crossfire
	# branch's at the fork, so it starts at the fork's absolute height
	# rather than following the playfield up toward the ridge, where a
	# raised edge would stop a ball arriving from the track. It then falls
	# a little round the bend so nothing can rest in it.
	var r := absf(return_s - entry_s) * 0.5
	var centre := Vector2(RAMP_TURN_U, entry_s + side * r)
	var fork := L(seat, RAMP_TURN_U, entry_s)
	var fork_y := TableGeometry.surface_height(fork.x, fork.y) + RAMP_HEIGHT
	for i in range(1, 12):
		var phi := PI * 0.5 - PI * float(i) / 11.0
		var p := centre + Vector2(cos(phi), -side * sin(phi)) * r
		pts.append(p)
		var w := L(seat, p.x, p.y)
		hs.append(fork_y - 0.003 * float(i) / 11.0 - TableGeometry.surface_height(w.x, w.y))
	# Return leg, descending, then easing into the inlane.
	for spec: Array in [[0.70, return_s, RAMP_HEIGHT], [0.58, return_s, RAMP_HEIGHT - 0.004],
			[0.48, return_s - side * 0.01, RAMP_HEIGHT - 0.012], [0.42, side * 0.25, 0.044], [0.37, side * 0.242, 0.034]]:
		pts.append(Vector2(spec[0], spec[1]))
		hs.append(spec[2])
	add_ramp(seat, pts, hs, RAMP_FORK + 6, style)


## Trace the corner first. Its walls depend on the matching crossfire
## track, which can only be built once all four forks are known.
func add_ramp(seat: int, pts: Array, hs: Array, crest: int, style := Ramp.Style.CLEAR) -> Ramp:
	var world := PackedVector2Array()
	for p: Vector2 in pts:
		world.append(L(seat, p.x, p.y))
	var ramp := Ramp.new()
	ramp.name = "Ramp%d" % seat
	ramp.style = style
	add_child(ramp)
	ramp.crest_index = crest
	ramp.trace(world, PackedFloat32Array(hs))
	ramps[seat] = ramp
	devices.append(ramp)
	return ramp


func _build_route_lamp(seat: int) -> void:
	# Lamp below the entrance in the colour of the corner a crossfire hits.
	var lamp := palette.insert(Palette.SEAT_COLORS[RampRoutes.OPPOSITE[seat]])
	var disc := CylinderMesh.new()
	disc.top_radius = 0.01
	disc.bottom_radius = 0.01
	disc.height = 0.0012
	var spot: Vector2 = ramps[seat].centreline[0] - TableGeometry.inward(seat) * 0.15
	add_mesh(disc, on_surface(spot, 0.0004), lamp)
	halo(spot, disc.top_radius)
	route_lamps[seat] = lamp


## Seat `seat`'s half of a crossfire track, from its fork to the hub:
## [world xz points, floor heights above the playfield]. It curves off the
## stem toward the centre, then runs straight for CROSS_STRAIGHT, so a ball
## enters the hub square to its opening and a kicked one leaves along it.
func _crossfire_half(seat: int) -> Array:
	var ramp: Ramp = ramps[seat]
	var fork := ramp.centreline[RAMP_FORK]
	var inward := TableGeometry.inward(seat)
	# Seat 1's track runs into the hub heading for seat 3, down and right.
	var through := TableGeometry.reflect(seat, Vector2(sin(CROSS_APEX_ANGLE), cos(CROSS_APEX_ANGLE)))
	var straight := -through * CROSS_STRAIGHT
	var inner := absf(fork.y) < absf(TableGeometry.ROW_CENTRE)
	var c1 := fork + inward * (INNER_CROSS_LEAD if inner else CROSS_LEAD)
	var c2 := straight - through * (INNER_CROSS_PULL if inner else CROSS_PULL)
	var pts := PackedVector2Array()
	const STRAIGHT_POINTS := 8
	var curve_points := CROSS_HALF_POINTS - STRAIGHT_POINTS
	for i in curve_points:
		var t := float(i) / float(curve_points - 1)
		var m := 1.0 - t
		pts.append(fork * m * m * m + c1 * 3.0 * m * m * t + c2 * 3.0 * m * t * t + straight * t * t * t)
	for i in range(1, STRAIGHT_POINTS + 1):
		pts.append(straight * (1.0 - float(i) / float(STRAIGHT_POINTS)))
	# A steady fall along the track to the hub's cup, so no ball can come to
	# rest on the way. The cup floor is level: both tracks' floors overlap
	# there, and sloping each along its own direction left one floor's edge
	# standing above the other, a ridge that stopped slow balls.
	var total := 0.0
	for i in range(1, pts.size()):
		total += pts[i].distance_to(pts[i - 1])
	var fall := total - CrossfireHub.RADIUS
	var start := TableGeometry.surface_height(fork.x, fork.y) + ramp.heights[RAMP_FORK]
	var apex := TableGeometry.surface_height(0.0, 0.0) + CROSS_HUB_H
	var hs := PackedFloat32Array()
	var run := 0.0
	for i in pts.size():
		if i > 0:
			run += pts[i].distance_to(pts[i - 1])
		hs.append(lerpf(start, apex, minf(run / fall, 1.0)) - TableGeometry.surface_height(pts[i].x, pts[i].y))
	return [pts, hs]


## The two crossfire tracks (1 <-> 3 and 2 <-> 4), every corner ramp's
## walls, the diverters at the forks and the route logic.
func _build_routes() -> void:
	routes = RampRoutes.new()
	routes.name = "RampRoutes"
	add_child(routes)
	routes.balls_provider = func() -> Array: return balls_provider.call() if balls_provider.is_valid() else []
	var tracks := {}
	for seat: int in [1, 2]:
		var near := _crossfire_half(seat)
		var far := _crossfire_half(RampRoutes.OPPOSITE[seat])
		var pts: PackedVector2Array = near[0]
		var hs: PackedFloat32Array = near[1]
		# The far half runs hub to fork; the hub point is shared.
		for i in range(CROSS_HALF_POINTS - 2, -1, -1):
			pts.append(far[0][i])
			hs.append(far[1][i])
		var track := Ramp.new()
		track.name = "Crossfire%d" % seat
		add_child(track)
		track.trace(pts, hs)
		tracks[seat] = track
	for seat in TableGeometry.SEATS:
		var track: Ramp = tracks[1 if seat == 1 or seat == 3 else 2]
		ramps[seat].build(palette.clear_plastic, palette.chrome, [track] as Array[Ramp])
	tracks[1].build(palette.clear_plastic, palette.chrome, [tracks[2], ramps[1], ramps[3]] as Array[Ramp])
	tracks[2].build(palette.clear_plastic, palette.chrome, [tracks[1], ramps[2], ramps[4]] as Array[Ramp])
	for seat in TableGeometry.SEATS:
		var track: Ramp = tracks[1 if seat == 1 or seat == 3 else 2]
		var at_start: bool = seat == 1 or seat == 2
		routes.add_corner(seat, ramps[seat], RAMP_FORK, _build_diverter(seat, track, at_start))
		spinners[seat].flicked.connect(routes.toggle.bind(seat))
		_build_route_lamp(seat)
	for seat: int in [1, 2]:
		routes.add_track(seat, tracks[seat], CROSS_HALF_POINTS)
	var hub := CrossfireHub.new()
	hub.name = "CrossfireHub"
	add_child(hub)
	hub.setup(TableGeometry.surface_point(Vector2.ZERO, CROSS_HUB_H), palette.chrome)
	hub.balls_provider = routes.balls_provider
	hub.exit_for = routes.exit_for
	routes.hub = hub
	for seat in TableGeometry.SEATS:
		# Out along that corner's straight, which runs into the hub on the
		# line `_crossfire_half` aims through it.
		var toward := -TableGeometry.reflect(seat, Vector2(sin(CROSS_APEX_ANGLE), cos(CROSS_APEX_ANGLE)))
		routes.exits[seat] = Vector3(toward.x, 0.0, toward.y)
	routes.made.connect(func(seat: int, ball: Ball, _route: Diverter.Route) -> void:
		feature.emit(&"ramp", seat, ball))


## The flap at a corner's fork. It hinges at the cusp where the two
## branches' outer walls meet, and swings between the two stem walls.
func _build_diverter(seat: int, track: Ramp, at_start: bool) -> Diverter:
	var ramp: Ramp = ramps[seat]
	var bend := _open_wall(ramp, RAMP_FORK, 1)
	var cross := _open_wall(track, 0, 1) if at_start else _open_wall(track, track.centreline.size() - 2, -1)
	var cusp: Vector2 = (bend["point"] + cross["point"]) * 0.5
	# The stem wall on the bend's outer side carries on as the crossfire
	# branch's inner wall; closing the flap onto it sends the ball round the
	# bend. Closing it onto the other stem wall opens the crossfire.
	var outer: int = bend["side"]
	var tip_return: Vector2 = ramp.wall_points[outer][RAMP_FORK]
	var length := cusp.distance_to(tip_return)
	var tip_cross := _wall_point_at(ramp, 1 - outer, cusp, length)
	var lift := ramp.heights[RAMP_FORK]
	var diverter := Diverter.new()
	diverter.name = "Diverter%d" % seat
	add_child(diverter)
	diverter.setup(TableGeometry.surface_point(cusp, lift), TableGeometry.surface_point(tip_return, lift),
		TableGeometry.surface_point(tip_cross, lift), TableGeometry.surface_normal(cusp.x, cusp.y), palette.chrome)
	return diverter


## Where a trough's wall opens near a fork: the side with a gap walking
## from segment `from` along `step`, and the point where that wall starts
## again after the gap.
static func _open_wall(r: Ramp, from: int, step: int) -> Dictionary:
	for side in 2:
		var spans: Array = r.wall_spans[side]
		# Only the side cut at the fork itself.
		if spans[from] == [Vector2(0, 1)]:
			continue
		# Walk the built parts of the wall in travel order; the first one
		# that begins after a gap is where the wall resumes.
		var gap := false
		var i := from
		while i >= 0 and i < spans.size() and absi(i - from) < 12:
			var kept: Array = spans[i].duplicate()
			if step < 0:
				kept.reverse()
			if kept.is_empty():
				gap = true
			for span: Vector2 in kept:
				var start := span.x if step > 0 else span.y
				var end := span.y if step > 0 else span.x
				var opened := not is_equal_approx(start, 0.0 if step > 0 else 1.0)
				if gap or opened:
					var p0: Vector2 = r.wall_points[side][i]
					return {"side": side, "point": p0.lerp(r.wall_points[side][i + 1], start)}
				gap = not is_equal_approx(end, 1.0 if step > 0 else 0.0)
			i += step
	assert(false, "%s has no opening near segment %d" % [r.name, from])
	return {}


## The point on a stem wall of `r`, near the fork, that lies `length` from
## `from`.
static func _wall_point_at(r: Ramp, side: int, from: Vector2, length: float) -> Vector2:
	var wall: PackedVector2Array = r.wall_points[side]
	var best := wall[RAMP_FORK]
	var error := INF
	for i in range(RAMP_FORK - 4, RAMP_FORK):
		for k in 10:
			var p := wall[i].lerp(wall[i + 1], float(k) / 10.0)
			var e := absf(p.distance_to(from) - length)
			if e < error:
				error = e
				best = p
	return best


# --- centre ----------------------------------------------------------------

func _build_centre() -> void:
	# Chrome dome over the apex so no ball can balance there.
	var sink := DOME_SINK if routes != null else 0.02
	var dome := StaticBody3D.new()
	dome.position = TableGeometry.surface_point(Vector2.ZERO)
	var shape := SphereShape3D.new()
	shape.radius = 0.05
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position.y = -sink
	dome.add_child(collider)
	dome.physics_material_override = PhysicsMaterial.new()
	dome.physics_material_override.bounce = 0.4
	add_child(dome)
	var dome_mesh := SphereMesh.new()
	dome_mesh.radius = 0.05
	dome_mesh.height = 0.06
	dome_mesh.is_hemisphere = true
	add_mesh(dome_mesh, Transform3D(Basis.IDENTITY, dome.position + Vector3(0, -sink, 0)), palette.chrome)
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
		add_mesh(disc, on_surface(p, 0.0004), m)
		halo(p, disc.top_radius)
		ring_lamps.append(m)
	inserts[0] = ring_lamps
	design.build_centre(self)
	# Row dividers between the paired shooter lanes at each end.
	for sx: float in [-1.0, 1.0]:
		var a := Vector2(sx * TableGeometry.HALF_WIDTH, 0.0)
		var b := Vector2(sx * (TableGeometry.HALF_WIDTH - TableGeometry.POCKET_INSET - lane_top + 0.02), 0.0)
		Walls.segment(self, a, b, TableGeometry.DIVIDER_THICKNESS, 0.045, palette.chrome, 0.3)
		# A slim end post: a fat one would catch balls leaving the lanes.
		Walls.post(self, b, 0.003, 0.045, palette.chrome, palette.rubber)
		_build_lane_guide(sx)


## The highest pocket-local u at which hardware may meet the field side of
## a shooter lane. Above it the lane's one-way gate sheds a ball that rolls
## back down the exit arc into the field, and that way out must stay open.
func lane_side_top() -> float:
	return lane_top - 0.06 - 0.02


## Pocket-local centre of a shooter lane's exit arc.
func _exit_arc_centre() -> Vector2:
	var lane_s := TableGeometry.ROW_HALF + TableGeometry.LANE_WIDTH * 0.5
	return Vector2(lane_top, lane_s - lane_radius)


## Radius of the centreline of a shooter lane's outer exit-arc rail. The
## arc's top touches the mirror line, where it meets its partner's.
func _exit_arc_radius() -> float:
	return lane_radius + TableGeometry.LANE_WIDTH * 0.5 + 0.003


## The paired lanes' exit arcs curve apart from the mirror line and leave a
## V between them that opens uphill: a funnel that caught every ball rolling
## down near the centre line and held it there until the stuck-ball service
## lifted it out. A wedge-shaped lane guide fills the V. Its faces meet the
## arcs just past their noses, where the arcs already shed a ball back into
## a row, so no pocket is left between face and arc. Its point sits a little
## off the mirror line, toward the bottom row at the left end and the top row
## at the right, so a ball rolling straight down the line cannot balance on
## it and neither row is favoured. The wedge is solid under its plastic, so a
## ball that hops over a rail has nowhere to fall. A design may stand a pop
## bumper on the point (straight Jade Jaguar does); the plastic then stops
## short of it by TableDesign.lane_guide_cap_inset().
func _build_lane_guide(sx: float) -> void:
	var top := 1 if sx < 0.0 else 2
	var bottom := 4 if sx < 0.0 else 3
	var join := _exit_arc_centre() + Vector2(cos(GUIDE_JOIN), sin(GUIDE_JOIN)) * _exit_arc_radius()
	var u := _lane_guide_u()
	# The point in each seat's local terms. Both name the same world point
	# because the bottom seat's local s runs the other way.
	var top_point := Vector2(u, -TableGeometry.ROW_CENTRE - sx * GUIDE_OFFSET)
	var bottom_point := Vector2(u, -TableGeometry.ROW_CENTRE + sx * GUIDE_OFFSET)
	# Where a bumper stands on the point (straight Jade Jaguar), the rails,
	# plastic and solid stop short of its cap; its body closes the point.
	var inset := design.lane_guide_cap_inset()
	var top_end := top_point + (join - top_point).normalized() * inset
	var bottom_end := bottom_point + (join - bottom_point).normalized() * inset
	rail(top, [join, top_end], palette.steel, 0.008, 0.045, 0.3, palette.rubber)
	rail(bottom, [join, bottom_end], palette.steel, 0.008, 0.045, 0.3, palette.rubber)
	if inset == 0.0:
		# A post rounds the point; it stays under the plastic.
		Walls.post(self, L(top, top_point.x, top_point.y), 0.004, 0.04, palette.steel, palette.rubber)
	var tip := L(top, top_point.x, top_point.y)
	var base := (L(top, join.x, join.y) + L(bottom, join.x, join.y)) * 0.5
	tip += (base - tip).normalized() * inset
	var outline: Array[Vector2] = [tip, L(top, join.x, join.y), L(bottom, join.x, join.y)]
	var mid := (outline[0] + outline[1] + outline[2]) / 3.0
	var frame := on_surface(mid, 0.046)
	var local := PackedVector2Array()
	for p: Vector2 in outline:
		var l := frame.affine_inverse() * TableGeometry.surface_point(p, 0.046)
		local.append(Vector2(l.x, l.z))
	add_mesh(MeshKit.extrude(local, 0.002, 0.0), frame, palette.cream_plastic)
	var bottom_join := TableGeometry.world_to_local(top, L(bottom, join.x, join.y))
	var solid: Array[Vector2] = [top_end, join, bottom_join]
	if inset > 0.0:
		solid.append(TableGeometry.world_to_local(top, L(bottom, bottom_end.x, bottom_end.y)))
	fill(top, solid, 0.045)


## World xz of the lane guide's point at end `sx` (-1 left, 1 right).
func lane_guide_tip(sx: float) -> Vector2:
	var top := 1 if sx < 0.0 else 2
	return L(top, _lane_guide_u(), -TableGeometry.ROW_CENTRE - sx * GUIDE_OFFSET)


func _lane_guide_u() -> float:
	return lane_top + _exit_arc_radius() + GUIDE_REACH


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
