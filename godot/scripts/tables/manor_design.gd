class_name ManorDesign
extends TableDesign
## Ravenhollow Manor: a Victorian ghost story. Each corner has upper
## flippers on both walls, a crypt high on the outer side whose scoop (the
## lock) is walled in behind three gravestone drop targets, a "stair"
## spinner between two posts on the inner side, three pop bumpers (the
## rattling shutters) and a kickback in the outer outlane that the
## gravestones relight. Two bumpers stand on the ridge near the rosette,
## and the manor house hangs over it.

## The crypt: an alcove open toward the flippers, closed by the gravestones.
const CRYPT_MOUTH_U := 0.79
const CRYPT_BACK_U := 0.905
const CRYPT_S := -0.16
const CRYPT_HALF := 0.052
const GRAVES := [Vector2(0.79, -0.19), Vector2(0.79, -0.16), Vector2(0.79, -0.13)]
const SPINNER := Vector2(0.72, 0.19)
const BUMPERS := [Vector2(0.60, -0.02), Vector2(0.63, 0.09), Vector2(0.72, 0.035)]
## Leave a clear shot from the lower bats to the gravestones as they
## turn inward. The shutters move out to the old crypt approach.
const OUTER_BUMPERS := [Vector2(0.60, -0.16), Vector2(0.63, -0.05), Vector2(0.72, -0.105)]
const KICKBACK := Vector2(0.13, -0.295)
## The mausoleum roof over the back of the crypt: where it starts, how
## high its eaves stand off the board (balls roll beneath), and its pitch.
const ROOF_FRONT_U := 0.835
const ROOF_UNDERSIDE := 0.05
const ROOF_EAVE := 0.006
const ROOF_PITCH := 0.02
const ROOF_OVERHANG := 0.01
const COLUMN_RADIUS := 0.0045

## Weathered granite for the gravestones and the mausoleum columns, and
## slate for its roof.
var stone := StandardMaterial3D.new()
var slate := StandardMaterial3D.new()
var _crypt_s := CRYPT_S


func _init(p_layout := Layout.STRAIGHT) -> void:
	layout = p_layout
	rules = TableRules.ravenhollow(layout == Layout.CENTRE)
	blurb = "A Victorian ghost story."
	print_path = "res://art/ravenhollow-manor.webp"
	occlusion_path = "res://art/ravenhollow-manor-occlusion.png"
	if layout == Layout.CENTRE:
		_crypt_s = 0.12
		blurb = "Shoot diagonally through the haunted hall."
		occlusion_path = "res://art/ravenhollow-centre-occlusion.png"
	lacquer = Color(0.06, 0.03, 0.06)
	lacquer_light = Color(0.10, 0.055, 0.10)
	stripe = Color(0.84, 0.86, 0.72)
	ink_tint = Color(0.38, 0.33, 0.38)
	rubber = Color(0.32, 0.11, 0.40)
	bumper_cream = Color(0.86, 0.85, 0.80)
	bumper_burst = Color(0.30, 0.07, 0.36)
	accent = Color(0.82, 0.88, 0.72)
	plates = ["RAVENHOLLOW MANOR", "GRAVES  •  SHUTTERS  •  CRYPT"]
	stone.albedo_color = Color(0.50, 0.49, 0.47)
	stone.roughness = 0.88
	slate.albedo_color = Color(0.13, 0.12, 0.15)
	slate.roughness = 0.6
	slate.metallic = 0.1


func make_hero() -> HeroToy:
	return ManorHouse.new()


func build_corner(table: Table, seat: int) -> void:
	var palette := table.palette
	# Upper flippers on both walls, each with a guide closing the gap
	# between its pivot and the wall.
	for k: float in [-1.0, 1.0]:
		var u := 0.45 if layout == Layout.CENTRE and k > 0 else 0.50
		var pivot := Vector2(u, k * (TableGeometry.ROW_HALF - 0.035))
		table.add_upper_flipper(seat, pivot, pivot + Vector2(-0.018, -k * 0.068))
		if k < 0:
			table.add_outer_guide(seat, Vector2(pivot.x + 0.06, -(TableGeometry.ROW_HALF - 0.003)),
				Vector2(pivot.x + 0.004, pivot.y - 0.006))
			continue
		# The inner guide meets the shooter lane's side.
		var top := minf(pivot.x + 0.06, table.lane_side_top())
		table.rail(seat, [Vector2(top, TableGeometry.ROW_HALF - 0.003),
			Vector2(pivot.x + 0.004, pivot.y + 0.006)], palette.chrome, 0.006, 0.03)
	_build_crypt(table, seat)
	# The stair spinner hangs between two posts opposite the crypt.
	var stair := Vector2(0.84, -0.04) if layout == Layout.CENTRE else SPINNER
	table.add_spinner(seat, stair, stair + Vector2(0.1, 0.0))
	for k: float in [-1.0, 1.0]:
		Walls.post(table, table.L(seat, stair.x, stair.y + k * 0.034), 0.007, 0.035, palette.chrome, palette.rubber)
	var bumpers := OUTER_BUMPERS if layout == Layout.CENTRE else BUMPERS
	for p: Vector2 in bumpers:
		table.add_bumper(seat, p)
	# The kickback is lit at the start and relit when the gravestones fall.
	var kickback := Kickback.new()
	table.add_child(kickback)
	kickback.setup(table, seat, KICKBACK, Vector2(1.0, 0.0))
	kickback.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"kickback", seat, ball))
	table.devices.append(kickback)
	table.feature.connect(func(kind: StringName, at_seat: int, _ball: Ball) -> void:
		if kind == &"bank" and at_seat == seat:
			kickback.arm())
	table.shot_insert(&"pop", table.L(seat, 0.51, bumpers[0].y + 0.02), table.L(seat, 0.60, bumpers[0].y))
	table.shot_insert(&"target", table.L(seat, 0.70, _crypt_s), table.L(seat, 0.79, _crypt_s))
	table.shot_insert(&"spinner", table.L(seat, stair.x - 0.1, stair.y), table.L(seat, stair.x, stair.y))
	table.shot_insert(&"crypt", table.L(seat, 0.735, _crypt_s + 0.055), table.L(seat, 0.80, _crypt_s + 0.03))


## The crypt alcove and its gravestones. The stones stay down for the
## lock window they open, and never rise while a ball is inside the crypt,
## held in its lock included.
func _build_crypt(table: Table, seat: int) -> void:
	var palette := table.palette
	var lo := _crypt_s - CRYPT_HALF
	var hi := _crypt_s + CRYPT_HALF
	table.rail(seat, [Vector2(CRYPT_MOUTH_U - 0.004, lo), Vector2(CRYPT_BACK_U, lo),
		Vector2(CRYPT_BACK_U, hi), Vector2(CRYPT_MOUTH_U - 0.004, hi)], palette.steel, 0.006, 0.035, 0.3, palette.rubber)
	table.add_saucer(seat, Vector2(0.855, _crypt_s), Vector2(0.30, _crypt_s + 0.04), &"crypt")
	var spots := []
	for p: Vector2 in GRAVES:
		spots.append(p + Vector2(0.0, _crypt_s - CRYPT_S))
	var graves := table.add_bank(seat, spots, Vector2(-1.0, 0.0), LockCycle.WINDOW,
		DropTargetBank.Face.GRAVESTONE, stone)
	_build_mausoleum(table, seat)
	table.progress[seat] = graves
	var inside := func() -> bool:
		if not table.balls_provider.is_valid():
			return false
		for ball: Ball in table.balls_provider.call():
			var l := TableGeometry.world_to_local(seat, Vector2(ball.global_position.x, ball.global_position.z))
			if l.x > CRYPT_MOUTH_U - 0.02 and l.x < CRYPT_BACK_U and absf(l.y - _crypt_s) < CRYPT_HALF:
				return true
		return false
	graves.hold_down = inside


## A pitched slate roof over the back of the crypt on four short granite
## columns standing on the alcove rails. Balls roll beneath it to the
## scoop; it is solid, so a ball flying over the crypt glances off it.
func _build_mausoleum(table: Table, seat: int) -> void:
	var back := CRYPT_BACK_U + ROOF_OVERHANG
	var centre := Vector2((ROOF_FRONT_U + back) * 0.5, _crypt_s)
	var p := table.L(seat, centre.x, centre.y)
	var n := TableGeometry.surface_normal(p.x, p.y)
	var toward := table.L(seat, centre.x + 1.0, centre.y) - p
	var along := Vector3(toward.x, 0.0, toward.y)
	along = (along - n * along.dot(n)).normalized()
	var frame := Transform3D(Basis(n.cross(along).normalized(), n, along), TableGeometry.surface_point(p))
	# The roof's cross-section across the crypt, given as (s, -height) and
	# extruded along the alcove; see DropTargetBank._UPRIGHT.
	var half := CRYPT_HALF + ROOF_OVERHANG
	var section := PackedVector2Array([Vector2(-half, -ROOF_UNDERSIDE), Vector2(half, -ROOF_UNDERSIDE),
		Vector2(half, -(ROOF_UNDERSIDE + ROOF_EAVE)), Vector2(0.0, -(ROOF_UNDERSIDE + ROOF_EAVE + ROOF_PITCH)),
		Vector2(-half, -(ROOF_UNDERSIDE + ROOF_EAVE))])
	var length := back - ROOF_FRONT_U
	var upright := DropTargetBank._UPRIGHT
	var roof := StaticBody3D.new()
	roof.name = "Mausoleum%d" % seat
	roof.transform = frame
	var shape := ConvexPolygonShape3D.new()
	var points := PackedVector3Array()
	for q in MeshKit.extrude_points(section, length * 0.5, -length * 0.5):
		points.append(upright * q)
	shape.points = points
	var collider := CollisionShape3D.new()
	collider.shape = shape
	roof.add_child(collider)
	table.add_child(roof)
	var slab := MeshKit.extrude(section, length * 0.5, -length * 0.5)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.append_from(slab, 0, Transform3D(upright, Vector3.ZERO))
	st.append_from(slab, 0, Transform3D(Basis(Vector3.UP, PI) * upright, Vector3.ZERO))
	table.add_mesh(st.commit(), frame, slate)
	# A granite ridge cap marks the pitch from the overhead camera, where
	# both slopes catch the same light.
	var cap := BoxMesh.new()
	cap.size = Vector3(0.008, 0.004, length + 0.004)
	var ridge := ROOF_UNDERSIDE + ROOF_EAVE + ROOF_PITCH
	table.add_mesh(cap, frame * Transform3D(Basis.IDENTITY, Vector3(0.0, ridge, 0.0)), stone)
	# Columns stand on the rails at the roof's corners, from the rail tops
	# up to the eaves.
	var column := CylinderMesh.new()
	column.top_radius = COLUMN_RADIUS
	column.bottom_radius = COLUMN_RADIUS * 1.15
	column.height = ROOF_UNDERSIDE - 0.035
	column.radial_segments = 10
	for du: float in [-length * 0.5 + 0.01, length * 0.5 - 0.02]:
		for k: float in [-1.0, 1.0]:
			var at := Vector3(k * CRYPT_HALF, 0.035 + column.height * 0.5, du)
			table.add_mesh(column, frame * Transform3D(Basis.IDENTITY, at), stone)


func static_materials() -> Array:
	return [stone, slate]


func build_centre(table: Table) -> void:
	# Two bumpers on the ridge close to the rosette.
	for z: float in [-0.24, 0.24]:
		var p := Vector2(0.0, z)
		table.shot_insert(&"pop", p + Vector2(0.068, 0.0), p)
		var b := PopBumper.new()
		b.setup(p, table.palette.bumper_cap(), table.palette.chrome, table.palette.rubber)
		table.add_child(b)
		table.bumpers.append(b)
		b.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"pop", 0, ball))
