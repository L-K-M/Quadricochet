class_name DivingBell
extends HeroToy
## Midnight Salvage centrepiece: a miniature brass diving helmet and its
## mechanical kraken, suspended beneath the protective glass over the centre
## rosette. It is deliberately visual only: nothing here has a collider or
## reaches down into the ball envelope.
##
## The class is self-contained apart from the table's Batcher. Add it as a
## child of the table root at identity, call build(), and call
## set_progress(stage, elapsed_since_event) whenever the stage or the
## animation clock changes. Calling set_progress(0, 0.0) is also the rematch
## reset: every moving part, lamp and transform is deterministic.

enum Stage { DORMANT, AWAKE, SURFACED, REVEAL }

const BELL_CENTRE := Vector3(0.0, 0.242, 0.0)
const BELL_TILT := deg_to_rad(47.0)
const FRONT_PORT_LOCAL := Vector3(0.0, 0.004, -0.085)
const FRONT_PORT_RADIUS := 0.041
const EYE_CENTRE := Vector3(0.0, 0.302, 0.043)

const ARM_COUNT := 6
const ARM_SEGMENTS := 7
const ARM_RADIUS := Vector2(0.074, 0.058)

var stage := Stage.DORMANT
var stage_time := 0.0

var _static_root: Node3D
var _motion_root: Node3D
var _optic_frame: Node3D
var _iris_rotor: Node3D
var _eye_left: Node3D
var _eye_right: Node3D
var _eye_iris: MeshInstance3D
var _eye_slit: MeshInstance3D
var _front_lens_material: StandardMaterial3D
var _eye_material: StandardMaterial3D
var _side_lens_materials: Array[StandardMaterial3D] = []
var _centre_light: OmniLight3D
var _segments_mm: MultiMeshInstance3D
var _collars_mm: MultiMeshInstance3D
var _tips_mm: MultiMeshInstance3D
var _suckers: MultiMesh

var _brass: ShaderMaterial
var _brass_dark: StandardMaterial3D
var _copper: StandardMaterial3D
var _copper_red: StandardMaterial3D
var _patina: StandardMaterial3D
var _cream: StandardMaterial3D
var _dark: StandardMaterial3D
var _arm_teal: StandardMaterial3D
var _hose_copper: StandardMaterial3D

var _unit_box: BoxMesh
var _unit_cylinder: CylinderMesh
var _unit_sphere: SphereMesh
var _built := false


## Build the complete suspended assembly. Rebuilding is explicit: gameplay
## rematches should normally reuse the node and call set_progress(0, 0.0).
func build() -> void:
	if _built:
		for child in get_children():
			remove_child(child)
			child.queue_free()
	_built = true
	stage = Stage.DORMANT
	stage_time = 0.0
	_side_lens_materials.clear()
	_make_materials()
	_make_unit_meshes()

	_static_root = Node3D.new()
	_static_root.name = "SuspendedStatic"
	add_child(_static_root)
	_motion_root = Node3D.new()
	_motion_root.name = "MechanicalMotion"
	add_child(_motion_root)

	_build_pedestal()
	_build_suspension()
	_build_helmet()
	_build_hose()
	_build_eye()
	_build_front_iris()
	_build_arm_multimeshes()

	# Static brass, copper, enamel and patina detail collapses to one mesh per
	# material. MultiMeshes and animated lens materials are intentionally not
	# in this material list, so they remain independent.
	Batcher.merge_static(_static_root, [
		_brass, _brass_dark, _copper, _copper_red, _patina, _cream, _dark, _hose_copper])
	set_progress(Stage.DORMANT, 0.0)


## Advance the externally clocked mechanical state. `stage` is:
## 0 dormant, 1 awake/search, 2 surfaced, 3 treasure/reveal.
## `elapsed_since_event` is seconds since that stage was entered. The method
## is deterministic and inexpensive enough to call every frame; stage 0 with
## elapsed 0 restores the exact rematch pose.
func set_progress(p_stage: int, elapsed_since_event: float) -> void:
	if not _built:
		return
	stage = clampi(p_stage, Stage.DORMANT, Stage.REVEAL)
	stage_time = maxf(0.0, elapsed_since_event)
	var wake := 0.0
	var surfaced := 0.0
	var reveal := 0.0
	match stage:
		Stage.AWAKE:
			wake = _ratchet01(stage_time / 1.25, 5)
		Stage.SURFACED:
			wake = 1.0
			surfaced = _ratchet01(stage_time / 1.8, 7)
		Stage.REVEAL:
			wake = 1.0
			surfaced = 1.0
			reveal = _ratchet01(stage_time / 2.2, 8)

	var search := float(stage == Stage.AWAKE)
	var show := float(stage == Stage.REVEAL)
	var arm_raise := maxf(wake * 0.42, surfaced)
	_update_arms(arm_raise, search, show, stage_time)
	_update_eye(wake, surfaced, reveal, stage_time)
	_update_lights(wake, surfaced, reveal, stage_time)
	if _iris_rotor:
		_iris_rotor.rotation.y = reveal * (0.8 + stage_time * 0.75) + search * sin(stage_time * 0.9) * 0.08


# --- construction -----------------------------------------------------------

func _make_materials() -> void:
	_brass = ShaderMaterial.new()
	_brass.shader = preload("res://shaders/diving_brass.gdshader")
	_brass_dark = _material(Color(0.22, 0.115, 0.038), 0.9, 0.42)
	_copper = _material(Color(0.62, 0.35, 0.20), 0.85, 0.32)
	_copper_red = _material(Color(0.43, 0.075, 0.045), 0.72, 0.42)
	_hose_copper = _material(Color(0.50, 0.26, 0.14), 0.78, 0.38)
	_patina = _material(Color(0.055, 0.35, 0.31), 0.18, 0.78)
	_cream = _material(Color(0.74, 0.64, 0.43), 0.05, 0.62)
	_dark = _material(Color(0.012, 0.014, 0.015), 0.35, 0.28)
	_arm_teal = _material(Color(0.16, 0.39, 0.36), 0.32, 0.52)
	_arm_teal.clearcoat_enabled = true
	_arm_teal.clearcoat = 0.3

	_front_lens_material = _material(Color(0.016, 0.13, 0.16), 0.08, 0.13)
	_front_lens_material.emission_enabled = true
	_front_lens_material.emission = Color(0.04, 0.47, 0.43)
	_front_lens_material.emission_energy_multiplier = 0.1
	_front_lens_material.clearcoat_enabled = true
	_front_lens_material.clearcoat = 1.0

	_eye_material = _material(Color(0.45, 0.12, 0.025), 0.1, 0.18)
	_eye_material.emission_enabled = true
	_eye_material.emission = Color(1.0, 0.20, 0.035)
	_eye_material.emission_energy_multiplier = 0.0


static func _material(color: Color, metallic: float, roughness: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = roughness
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


func _make_unit_meshes() -> void:
	_unit_box = BoxMesh.new()
	_unit_box.size = Vector3.ONE
	_unit_cylinder = CylinderMesh.new()
	_unit_cylinder.top_radius = 0.5
	_unit_cylinder.bottom_radius = 0.5
	_unit_cylinder.height = 1.0
	_unit_cylinder.radial_segments = 12
	_unit_cylinder.rings = 1
	_unit_sphere = SphereMesh.new()
	_unit_sphere.radius = 0.5
	_unit_sphere.height = 1.0
	_unit_sphere.radial_segments = 20
	_unit_sphere.rings = 10


func _part(parent: Node3D, mesh: Mesh, at: Transform3D, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = at
	view.material_override = material
	parent.add_child(view)
	return view


func _beam(parent: Node3D, a: Vector3, b: Vector3, radius: float, material: Material) -> MeshInstance3D:
	var d := b - a
	var length := d.length()
	var basis := _basis_along_y(d) * Basis.from_scale(Vector3(radius * 2.0, length, radius * 2.0))
	return _part(parent, _unit_cylinder, Transform3D(basis, (a + b) * 0.5), material)


func _build_pedestal() -> void:
	# A little museum plinth hangs in the cradle rather than standing on the
	# playfield. Its lowest point is 63 mm over the centre surface.
	var profile: Array[Vector2] = [
		Vector2(0.0, -0.015), Vector2(0.041, -0.015), Vector2(0.052, -0.010),
		Vector2(0.057, -0.004), Vector2(0.050, 0.002), Vector2(0.053, 0.010),
		Vector2(0.043, 0.015), Vector2(0.0, 0.015)]
	var plinth := _lathe(profile, 16)
	_part(_static_root, plinth, Transform3D(Basis.IDENTITY, Vector3(0.0, 0.214, 0.0)), _brass)
	var enamel := CylinderMesh.new()
	enamel.top_radius = 0.0525
	enamel.bottom_radius = 0.0525
	enamel.height = 0.005
	enamel.radial_segments = 32
	_part(_static_root, enamel, Transform3D(Basis.IDENTITY, Vector3(0.0, 0.218, 0.0)), _cream)
	for i in 8:
		var a := TAU * float(i) / 8.0
		var p := Vector3(cos(a) * 0.049, 0.205, sin(a) * 0.049)
		var q := p + Vector3(cos(a) * 0.009, -0.006, sin(a) * 0.009)
		_beam(_static_root, p, q, 0.0022, _brass_dark)
		var foot := Vector3(cos(a) * 0.064, 0.199, sin(a) * 0.064)
		_beam(_static_root, q, foot, 0.0028, _copper)
	# Four upward curled claws make the underside read as a held treasure
	# pedestal, while keeping every point far above the ball.
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			var root := Vector3(sx * 0.037, 0.207, sz * 0.037)
			var mid := Vector3(sx * 0.052, 0.202, sz * 0.052)
			var tip := Vector3(sx * 0.056, 0.214, sz * 0.056)
			_beam(_static_root, root, mid, 0.0030, _brass_dark)
			_beam(_static_root, mid, tip, 0.0021, _brass_dark)

	# Repeated pedestal bolts share one hexagonal MultiMesh.
	var bolt_mesh := CylinderMesh.new()
	bolt_mesh.top_radius = 0.5
	bolt_mesh.bottom_radius = 0.5
	bolt_mesh.height = 1.0
	bolt_mesh.radial_segments = 6
	var bolts := MultiMesh.new()
	bolts.transform_format = MultiMesh.TRANSFORM_3D
	bolts.mesh = bolt_mesh
	bolts.instance_count = 20
	for i in 20:
		var a := TAU * float(i) / 20.0
		var normal := Vector3(cos(a), 0.22, sin(a)).normalized()
		var pos := Vector3(cos(a) * 0.0565, 0.214, sin(a) * 0.0565)
		var xf := Transform3D(_basis_along_y(normal) * Basis.from_scale(Vector3(0.004, 0.0032, 0.004)), pos)
		bolts.set_instance_transform(i, xf)
	var bolt_view := MultiMeshInstance3D.new()
	bolt_view.name = "PedestalBolts"
	bolt_view.multimesh = bolts
	bolt_view.material_override = _copper
	_static_root.add_child(bolt_view)


func _build_suspension() -> void:
	# Four paired rods and a thin cradle ring suspend the toy from the glass.
	# The top plates sit just below the cover glass.
	var ring := TorusMesh.new()
	ring.inner_radius = 0.099
	ring.outer_radius = 0.103
	ring.rings = 48
	ring.ring_segments = 6
	_part(_static_root, ring, Transform3D(Basis.IDENTITY, Vector3(0.0, 0.287, 0.0)), _brass_dark)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			var top := Vector3(sx * 0.105, 0.327, sz * 0.083)
			var bottom := Vector3(sx * 0.071, 0.286, sz * 0.056)
			_beam(_static_root, top, bottom, 0.00135, _brass_dark)
			_beam(_static_root, bottom, Vector3(sx * 0.041, 0.224, sz * 0.036), 0.0011, _copper)
			var plate := Transform3D(Basis.IDENTITY, top + Vector3(0.0, 0.001, 0.0))
			plate.basis = plate.basis * Basis.from_scale(Vector3(0.026, 0.002, 0.018))
			_part(_static_root, _unit_box, plate, _brass)
			# Turnbuckle barrels make the support legibly mechanical up close.
			var turn := Transform3D(_basis_along_y(bottom - top) * Basis.from_scale(Vector3(0.006, 0.012, 0.006)), top.lerp(bottom, 0.35))
			_part(_static_root, _unit_cylinder, turn, _copper)


func _build_helmet() -> void:
	var frame := Node3D.new()
	frame.name = "TiltedHelmetRelief"
	frame.position = BELL_CENTRE
	frame.rotation.x = BELL_TILT
	_static_root.add_child(frame)

	# Riveted squat bathysphere/helmet shell, lathed rather than a plain sphere.
	var shell_profile: Array[Vector2] = [
		Vector2(0.0, -0.052), Vector2(0.043, -0.052), Vector2(0.061, -0.047),
		Vector2(0.074, -0.033), Vector2(0.081, -0.012), Vector2(0.080, 0.010),
		Vector2(0.072, 0.030), Vector2(0.057, 0.049), Vector2(0.031, 0.063),
		Vector2(0.0, 0.069)]
	_part(frame, _lathe(shell_profile, 48), Transform3D.IDENTITY, _brass)

	# Breastplate flange and neck rings.
	_add_torus(frame, 0.057, 0.069, Vector3(0.0, -0.047, 0.0), _brass_dark)
	_add_torus(frame, 0.064, 0.073, Vector3(0.0, -0.040, 0.0), _copper)
	_add_torus(frame, 0.074, 0.078, Vector3(0.0, -0.004, 0.0), _brass_dark)
	_add_torus(frame, 0.023, 0.032, Vector3(0.0, 0.063, 0.0), _copper)
	var crown := CylinderMesh.new()
	crown.top_radius = 0.020
	crown.bottom_radius = 0.027
	crown.height = 0.013
	crown.radial_segments = 20
	_part(frame, crown, Transform3D(Basis.IDENTITY, Vector3(0.0, 0.067, 0.0)), _brass_dark)

	# Meridian reinforcing ribs over the shell. These thin raised tubes are the
	# relief that keeps the dome readable in the straight-down camera.
	_add_dome_rib(frame, 0.0, _copper)
	_add_dome_rib(frame, PI * 0.5, _brass_dark)
	_add_dome_rib(frame, PI * 0.25, _brass_dark)
	_add_dome_rib(frame, -PI * 0.25, _brass_dark)

	# Irregular turquoise patina islands, each a thin flattened scale on the
	# shell rather than painted floating noise.
	for spec: Array in [
		[Vector3(-0.036, 0.034, -0.061), Vector3(-0.36, 0.48, -0.80), Vector3(0.020, 0.0022, 0.012)],
		[Vector3(0.046, 0.018, -0.055), Vector3(0.52, 0.26, -0.78), Vector3(0.014, 0.0020, 0.021)],
		[Vector3(-0.065, -0.012, -0.026), Vector3(-0.88, -0.12, -0.34), Vector3(0.012, 0.0018, 0.019)],
		[Vector3(0.022, 0.052, 0.025), Vector3(0.23, 0.83, 0.32), Vector3(0.016, 0.0018, 0.011)],
		[Vector3(0.056, -0.027, 0.034), Vector3(0.70, -0.42, 0.45), Vector3(0.018, 0.0020, 0.010)]]:
		var normal: Vector3 = (spec[1] as Vector3).normalized()
		var scale: Vector3 = spec[2]
		var xf := Transform3D(_basis_along_y(normal) * Basis.from_scale(scale), spec[0])
		_part(frame, _unit_sphere, xf, _patina)

	# Front illuminated porthole, tilted with the helmet so its face points
	# partly toward the overhead camera.
	_add_port(frame, FRONT_PORT_LOCAL, Vector3(0.0, 0.0, -1.0), FRONT_PORT_RADIUS, _front_lens_material, true)
	# Side portholes are smaller and use independent lamp materials for the
	# search/reveal light sequence.
	for sign in [-1.0, 1.0]:
		var lens := _material(Color(0.025, 0.12, 0.12), 0.05, 0.2)
		lens.emission_enabled = true
		lens.emission = Color(0.10, 0.65, 0.58)
		lens.emission_energy_multiplier = 0.08
		_side_lens_materials.append(lens)
		_add_port(frame, Vector3(sign * 0.073, 0.000, -0.006), Vector3(sign, 0.0, -0.12).normalized(), 0.023, lens, false)

	# All shell rivets are one spherical MultiMesh. They include the port
	# bezels, equator seam and neck ring, but cost one draw call total.
	var rivet_mesh := SphereMesh.new()
	rivet_mesh.radius = 0.5
	rivet_mesh.height = 1.0
	rivet_mesh.radial_segments = 8
	rivet_mesh.rings = 4
	var rivets := MultiMesh.new()
	rivets.transform_format = MultiMesh.TRANSFORM_3D
	rivets.mesh = rivet_mesh
	var positions: Array[Vector3] = []
	for i in 12:
		var a := TAU * float(i) / 12.0
		positions.append(FRONT_PORT_LOCAL + Vector3(cos(a), sin(a), 0.0) * 0.047)
	for sign in [-1.0, 1.0]:
		for i in 8:
			var a := TAU * float(i) / 8.0
			positions.append(Vector3(sign * 0.0765, sin(a) * 0.027, -0.006 + cos(a) * 0.027))
	for i in 24:
		var a := TAU * float(i) / 24.0
		positions.append(Vector3(cos(a) * 0.079, -0.004, sin(a) * 0.079))
	for i in 16:
		var a := TAU * float(i) / 16.0
		positions.append(Vector3(cos(a) * 0.066, -0.041, sin(a) * 0.066))
	rivets.instance_count = positions.size()
	for i in positions.size():
		rivets.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3.ONE * 0.0042), positions[i]))
	var rivet_view := MultiMeshInstance3D.new()
	rivet_view.name = "HelmetRivets"
	rivet_view.multimesh = rivets
	rivet_view.material_override = _copper
	frame.add_child(rivet_view)


func _add_port(frame: Node3D, centre: Vector3, normal: Vector3, radius: float,
		lens_material: Material, front_grille: bool) -> void:
	normal = normal.normalized()
	var basis := _basis_along_y(normal)
	# For the front port force a readable upright grille basis: local x is
	# helmet-right, local y is the outward normal, local z is helmet-up.
	if front_grille:
		basis = Basis(Vector3.RIGHT, Vector3(0.0, 0.0, -1.0), Vector3.UP)
	var at := Transform3D(basis, centre)
	var bezel := TorusMesh.new()
	bezel.inner_radius = radius * 0.82
	bezel.outer_radius = radius * 1.10
	bezel.rings = 36 if front_grille else 24
	bezel.ring_segments = 6
	_part(frame, bezel, at, _copper if front_grille else _brass_dark)
	var inner := TorusMesh.new()
	inner.inner_radius = radius * 0.68
	inner.outer_radius = radius * 0.79
	inner.rings = 30 if front_grille else 20
	inner.ring_segments = 5
	_part(frame, inner, Transform3D(basis, centre + normal * 0.001), _brass)
	# Convex illuminated glass. Scaling the shared unit sphere along local y
	# leaves a shallow lens bulging through the bezel.
	var lens_scale := Vector3(radius * 1.42, radius * 0.20, radius * 1.42)
	_part(frame, _unit_sphere, Transform3D(basis * Basis.from_scale(lens_scale), centre + normal * 0.003), lens_material)
	if not front_grille:
		return
	# Heavy circular-window grille: three vertical and two horizontal bars,
	# clipped in length to the circular opening. The tiny end beads are rivets.
	var z := centre.z - 0.011
	for x in [-0.018, 0.0, 0.018]:
		var half := sqrt(maxf(0.0, radius * radius - x * x)) - 0.003
		var xf := Transform3D(Basis.from_scale(Vector3(0.0042, half * 2.0, 0.0032)), Vector3(x, centre.y, z))
		_part(frame, _unit_box, xf, _brass_dark)
	for yoff in [-0.013, 0.013]:
		var half_x := sqrt(maxf(0.0, radius * radius - yoff * yoff)) - 0.003
		var xf2 := Transform3D(Basis.from_scale(Vector3(half_x * 2.0, 0.0042, 0.0032)), Vector3(0.0, centre.y + yoff, z - 0.0004))
		_part(frame, _unit_box, xf2, _brass_dark)


func _add_torus(parent: Node3D, inner_radius: float, outer_radius: float, at: Vector3, material: Material) -> void:
	var ring := TorusMesh.new()
	ring.inner_radius = inner_radius
	ring.outer_radius = outer_radius
	ring.rings = 40
	ring.ring_segments = 6
	_part(parent, ring, Transform3D(Basis.IDENTITY, at), material)


func _add_dome_rib(parent: Node3D, azimuth: float, material: Material) -> void:
	var pts: Array[Vector3] = []
	var ca := cos(azimuth)
	var sa := sin(azimuth)
	for i in 17:
		var t := lerpf(-1.12, 1.12, float(i) / 16.0)
		# A curved meridian hugging the squashed shell, front lip to rear lip.
		var radial := cos(t) * 0.081
		var y := 0.002 + sin(t) * 0.064
		var x := radial * ca
		var z := -radial * sa
		pts.append(Vector3(x, y, z))
	_part(parent, _tube(pts, 0.0025, 7), Transform3D.IDENTITY, material)


func _build_hose() -> void:
	# The air hose is attached in the tilted helmet frame and loops up behind
	# the crown. The base tube is copper; tightly spaced hoops make it ribbed.
	var frame := _static_root.get_node("TiltedHelmetRelief") as Node3D
	var pts: Array[Vector3] = []
	for i in 31:
		var t := float(i) / 30.0
		var a := -0.65 + t * TAU * 1.08
		var r := lerpf(0.012, 0.050, t)
		var centre := Vector3(0.010, 0.060 + t * 0.023, 0.049 + t * 0.008)
		pts.append(centre + Vector3(cos(a) * r, sin(t * PI) * 0.012, sin(a) * r))
	_part(frame, _tube(pts, 0.0060, 9), Transform3D.IDENTITY, _hose_copper)

	var rib_mesh := TorusMesh.new()
	rib_mesh.inner_radius = 0.0062
	rib_mesh.outer_radius = 0.0082
	rib_mesh.rings = 18
	rib_mesh.ring_segments = 4
	var ribs := MultiMesh.new()
	ribs.transform_format = MultiMesh.TRANSFORM_3D
	ribs.mesh = rib_mesh
	ribs.instance_count = pts.size() - 2
	for i in range(1, pts.size() - 1):
		var tangent := (pts[i + 1] - pts[i - 1]).normalized()
		ribs.set_instance_transform(i - 1, Transform3D(_basis_along_y(tangent), pts[i]))
	var rib_view := MultiMeshInstance3D.new()
	rib_view.name = "HoseRibs"
	rib_view.multimesh = ribs
	rib_view.material_override = _copper_red
	frame.add_child(rib_view)

	# Brass compression couplings at both ends.
	for index in [0, pts.size() - 1]:
		var tangent: Vector3
		if index == 0:
			tangent = (pts[1] - pts[0]).normalized()
		else:
			tangent = (pts[index] - pts[index - 1]).normalized()
		var xf := Transform3D(_basis_along_y(tangent) * Basis.from_scale(Vector3(0.016, 0.013, 0.016)), pts[index])
		_part(frame, _unit_cylinder, xf, _brass_dark)


func _build_eye() -> void:
	# A watchful kraken eye peers over the rear crown. Its bezel and cream
	# sclera are static; the iris, pupil slit and two eyelids move.
	var bezel := TorusMesh.new()
	bezel.inner_radius = 0.017
	bezel.outer_radius = 0.023
	bezel.rings = 36
	bezel.ring_segments = 5
	_part(_static_root, bezel, Transform3D(Basis.IDENTITY, EYE_CENTRE), _brass_dark)
	var sclera := Transform3D(Basis.from_scale(Vector3(0.034, 0.010, 0.034)), EYE_CENTRE + Vector3.UP * 0.001)
	_part(_static_root, _unit_sphere, sclera, _cream)

	var iris_mesh := CylinderMesh.new()
	iris_mesh.top_radius = 0.0115
	iris_mesh.bottom_radius = 0.0115
	iris_mesh.height = 0.0025
	iris_mesh.radial_segments = 24
	_eye_iris = _part(_motion_root, iris_mesh, Transform3D(Basis.IDENTITY, EYE_CENTRE + Vector3.UP * 0.007), _eye_material)
	var slit_mesh := BoxMesh.new()
	slit_mesh.size = Vector3(0.0032, 0.0015, 0.014)
	_eye_slit = _part(_motion_root, slit_mesh, Transform3D(Basis.IDENTITY, EYE_CENTRE + Vector3.UP * 0.009), _dark)

	_eye_left = Node3D.new()
	_eye_left.position = EYE_CENTRE + Vector3.UP * 0.010
	_motion_root.add_child(_eye_left)
	_eye_right = Node3D.new()
	_eye_right.position = EYE_CENTRE + Vector3.UP * 0.010
	_motion_root.add_child(_eye_right)
	var left_mesh := MeshKit.extrude(_lid_outline(-1.0), 0.0024)
	var right_mesh := MeshKit.extrude(_lid_outline(1.0), 0.0024)
	_part(_eye_left, left_mesh, Transform3D(Basis.IDENTITY, Vector3.ZERO), _cream)
	_part(_eye_right, right_mesh, Transform3D(Basis.IDENTITY, Vector3.ZERO), _cream)

	_centre_light = OmniLight3D.new()
	_centre_light.name = "RevealGlow"
	_centre_light.position = EYE_CENTRE + Vector3.UP * 0.015
	_centre_light.light_color = Color(1.0, 0.28, 0.08)
	_centre_light.light_energy = 0.0
	_centre_light.omni_range = 0.15
	_centre_light.omni_attenuation = 1.4
	_centre_light.shadow_enabled = false
	_centre_light.light_specular = 0.025
	_motion_root.add_child(_centre_light)


static func _lid_outline(sign: float) -> PackedVector2Array:
	var pts := PackedVector2Array()
	pts.append(Vector2(0.0, -0.014))
	for i in 13:
		var a := -PI * 0.5 + PI * float(i) / 12.0
		pts.append(Vector2(sign * cos(a) * 0.017, sin(a) * 0.015))
	pts.append(Vector2(0.0, 0.014))
	return pts


func _build_front_iris() -> void:
	# A gear-toothed bezel around the front lens. It is outside the static
	# batch because the final reveal turns it like a slow camera iris.
	_optic_frame = Node3D.new()
	_optic_frame.position = BELL_CENTRE
	_optic_frame.rotation.x = BELL_TILT
	_motion_root.add_child(_optic_frame)
	_iris_rotor = Node3D.new()
	var basis := Basis(Vector3.RIGHT, Vector3(0.0, 0.0, -1.0), Vector3.UP)
	_iris_rotor.transform = Transform3D(basis, FRONT_PORT_LOCAL + Vector3(0.0, 0.0, -0.006))
	_optic_frame.add_child(_iris_rotor)
	var teeth := MultiMesh.new()
	teeth.transform_format = MultiMesh.TRANSFORM_3D
	teeth.mesh = _unit_box
	teeth.instance_count = 10
	for i in 10:
		var a := TAU * float(i) / 10.0
		var basis_tooth := Basis(Vector3.UP, a + PI * 0.5) * Basis.from_scale(Vector3(0.008, 0.0024, 0.014))
		teeth.set_instance_transform(i, Transform3D(basis_tooth, Vector3(cos(a) * 0.050, 0.0, sin(a) * 0.050)))
	var tooth_view := MultiMeshInstance3D.new()
	tooth_view.name = "FrontIrisTeeth"
	tooth_view.multimesh = teeth
	tooth_view.material_override = _copper
	_iris_rotor.add_child(tooth_view)


func _build_arm_multimeshes() -> void:
	# Segments, collars and claws are three MultiMeshes. This keeps six moving
	# articulated arms at three draw calls while allowing every joint transform
	# to be recomputed deterministically by set_progress().
	var segment_mesh := CylinderMesh.new()
	segment_mesh.top_radius = 0.34
	segment_mesh.bottom_radius = 0.5
	segment_mesh.height = 1.0
	segment_mesh.radial_segments = 9
	segment_mesh.rings = 1
	var segments := MultiMesh.new()
	segments.transform_format = MultiMesh.TRANSFORM_3D
	segments.mesh = segment_mesh
	segments.instance_count = ARM_COUNT * ARM_SEGMENTS
	segments.visible_instance_count = segments.instance_count
	_segments_mm = MultiMeshInstance3D.new()
	_segments_mm.name = "KrakenArmSegments"
	_segments_mm.multimesh = segments
	_segments_mm.material_override = _arm_teal
	_motion_root.add_child(_segments_mm)

	var collar_mesh := CylinderMesh.new()
	collar_mesh.top_radius = 0.5
	collar_mesh.bottom_radius = 0.5
	collar_mesh.height = 1.0
	collar_mesh.radial_segments = 10
	var collars := MultiMesh.new()
	collars.transform_format = MultiMesh.TRANSFORM_3D
	collars.mesh = collar_mesh
	collars.instance_count = ARM_COUNT * ARM_SEGMENTS
	collars.visible_instance_count = collars.instance_count
	_collars_mm = MultiMeshInstance3D.new()
	_collars_mm.name = "KrakenCopperCollars"
	_collars_mm.multimesh = collars
	_collars_mm.material_override = _copper_red
	_motion_root.add_child(_collars_mm)

	var cup := TorusMesh.new()
	cup.inner_radius = 0.26
	cup.outer_radius = 0.5
	cup.rings = 10
	cup.ring_segments = 4
	_suckers = MultiMesh.new()
	_suckers.transform_format = MultiMesh.TRANSFORM_3D
	_suckers.mesh = cup
	_suckers.instance_count = ARM_COUNT * ARM_SEGMENTS
	var suction := MultiMeshInstance3D.new()
	suction.multimesh = _suckers
	suction.material_override = _cream
	_motion_root.add_child(suction)

	var tip_mesh := CylinderMesh.new()
	tip_mesh.top_radius = 0.0
	tip_mesh.bottom_radius = 0.5
	tip_mesh.height = 1.0
	tip_mesh.radial_segments = 8
	var tips := MultiMesh.new()
	tips.transform_format = MultiMesh.TRANSFORM_3D
	tips.mesh = tip_mesh
	tips.instance_count = ARM_COUNT * 2
	tips.visible_instance_count = tips.instance_count
	_tips_mm = MultiMeshInstance3D.new()
	_tips_mm.name = "KrakenClaws"
	_tips_mm.multimesh = tips
	_tips_mm.material_override = _copper
	_motion_root.add_child(_tips_mm)


# --- animation --------------------------------------------------------------

func _update_arms(activity: float, search: float, show: float, time: float) -> void:
	var segment_index := 0
	var collar_index := 0
	var tip_index := 0
	for arm in ARM_COUNT:
		var theta := PI * float(arm) / float(ARM_COUNT - 1)
		var radial := Vector3(cos(theta), 0.0, sin(theta))
		var wrap_sign := 1.0 if arm < 3 else -1.0
		var scan := sin(time * 1.55 + float(arm) * 1.31) * 0.26 * search
		var finale := sin(time * 2.15 + float(arm) * 0.83) * 0.075 * show
		var yaw := theta + wrap_sign * (1.0 - activity) * 1.42 + scan + finale
		var pos := Vector3(
			radial.x * ARM_RADIUS.x,
			0.225 + sin(theta) * 0.009,
			0.006 + radial.z * ARM_RADIUS.y)
		var total_length := lerpf(0.085, 0.14, activity)
		var seg_len := total_length / float(ARM_SEGMENTS)
		var dir := Vector3.FORWARD
		for joint in ARM_SEGMENTS:
			var t := float(joint) / float(ARM_SEGMENTS - 1)
			var pitch := lerpf(-0.18, 0.82, activity) - t * lerpf(0.12, 0.76, activity)
			pitch += sin(time * 1.8 + float(arm + joint)) * 0.035 * search
			var cp := cos(pitch)
			dir = Vector3(cos(yaw) * cp, sin(pitch), sin(yaw) * cp).normalized()
			var next := pos + dir * seg_len
			var thickness := lerpf(0.0105, 0.0032, t)
			var basis := _basis_along_y(dir) * Basis.from_scale(Vector3(thickness * 2.0, seg_len * 0.94, thickness * 2.0))
			_segments_mm.multimesh.set_instance_transform(segment_index, Transform3D(basis, pos.lerp(next, 0.5)))
			var cup_up := (Vector3.UP - dir * dir.y).normalized()
			var cup_size := thickness * 1.16
			var cup_pose := _basis_along_y(cup_up) * Basis.from_scale(Vector3(cup_size, cup_size * 0.52, cup_size))
			_suckers.set_instance_transform(segment_index, Transform3D(cup_pose, pos.lerp(next, 0.58) + cup_up * thickness * 0.78))
			segment_index += 1

			var collar_basis := _basis_along_y(dir) * Basis.from_scale(Vector3(thickness * 2.45, 0.0038, thickness * 2.45))
			_collars_mm.multimesh.set_instance_transform(collar_index, Transform3D(collar_basis, pos + dir * seg_len * 0.08))
			collar_index += 1
			pos = next
			yaw += wrap_sign * lerpf(0.72, 0.19 + 0.48 * t * t, activity)
			yaw += activity * 0.15 * sin(time * 2.2 + t * 4.0 + theta)

		# Paired copper claws at the tip. Their small spread is what makes the
		# arms read as engineered grasping appendages rather than rope.
		var side := Vector3(-dir.z, 0.0, dir.x)
		if side.length() < 0.01:
			side = Vector3.RIGHT
		side = side.normalized()
		for claw_sign in [-1.0, 1.0]:
			var claw_dir: Vector3 = (dir + side * (0.42 * claw_sign) + Vector3.UP * 0.18).normalized()
			var claw_basis := _basis_along_y(claw_dir) * Basis.from_scale(Vector3(0.007, 0.017, 0.007))
			_tips_mm.multimesh.set_instance_transform(tip_index, Transform3D(claw_basis, pos + claw_dir * 0.006))
			tip_index += 1


func _update_eye(wake: float, surfaced: float, reveal: float, time: float) -> void:
	var open := maxf(wake * 0.18, surfaced * 0.68)
	open = maxf(open, reveal)
	var slide := open * 0.0155
	var droop := (1.0 - open) * 0.002
	_eye_left.position = EYE_CENTRE + Vector3(-slide, 0.010 - droop, 0.0)
	_eye_right.position = EYE_CENTRE + Vector3(slide, 0.010 - droop, 0.0)
	_eye_left.rotation.y = open * 0.18
	_eye_right.rotation.y = -open * 0.18
	# The slit pupil contracts as the treasure light comes up.
	var pupil_width := lerpf(0.0032, 0.0016, reveal)
	_eye_slit.scale.x = pupil_width / 0.0032
	_eye_iris.rotation.y = reveal * time * 0.35 + sin(time * 0.8) * 0.03 * wake


func _update_lights(wake: float, surfaced: float, reveal: float, time: float) -> void:
	var search_pulse := 0.5 + 0.5 * sin(time * 2.6)
	var reveal_pulse := 0.5 + 0.5 * sin(time * 3.4)
	var front := 0.10
	var eye := 0.0
	match stage:
		Stage.DORMANT:
			front = 0.10
			eye = 0.0
		Stage.AWAKE:
			front = 0.30 + 0.65 * wake * search_pulse
			eye = 0.18 * wake
		Stage.SURFACED:
			front = 0.95 + 0.25 * surfaced
			eye = 0.45 + 0.65 * surfaced
		Stage.REVEAL:
			front = 1.25 + 0.65 * reveal_pulse
			eye = 1.5 + 1.5 * reveal + 0.35 * reveal_pulse
	_front_lens_material.emission_energy_multiplier = front
	_eye_material.emission_energy_multiplier = eye
	for i in _side_lens_materials.size():
		var chase := 0.5 + 0.5 * sin(time * 2.1 + float(i) * PI)
		_side_lens_materials[i].emission_energy_multiplier = 0.08 + wake * 0.35 * chase + reveal * (0.75 + 0.25 * chase)
	_centre_light.light_energy = eye * 0.055
	_centre_light.light_color = Color(1.0, lerpf(0.24, 0.55, reveal), lerpf(0.05, 0.18, reveal))


# --- mesh utilities ----------------------------------------------------------

static func _basis_along_y(direction: Vector3) -> Basis:
	var y := direction.normalized()
	if y.length() < 0.001:
		y = Vector3.UP
	var reference := Vector3.FORWARD
	if absf(y.dot(reference)) > 0.88:
		reference = Vector3.RIGHT
	var x := y.cross(reference).normalized()
	var z := x.cross(y).normalized()
	return Basis(x, y, z)


static func _lathe(profile: Array[Vector2], segments: int) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for i in segments:
		var a0 := TAU * float(i) / float(segments)
		var a1 := TAU * float(i + 1) / float(segments)
		for j in profile.size() - 1:
			var p0 := profile[j]
			var p1 := profile[j + 1]
			var dr := p1.x - p0.x
			var dy := p1.y - p0.y
			var nr := dy
			var ny := -dr
			var nl := sqrt(nr * nr + ny * ny)
			if nl > 0.00001:
				nr /= nl
				ny /= nl
			var v00 := _lathe_point(p0, a0)
			var v01 := _lathe_point(p0, a1)
			var v10 := _lathe_point(p1, a0)
			var v11 := _lathe_point(p1, a1)
			var n00: Vector3 = _lathe_normal(a0, nr, ny)
			var n01: Vector3 = _lathe_normal(a1, nr, ny)
			_lathe_vertex(st, v00, n00)
			_lathe_vertex(st, v11, n01)
			_lathe_vertex(st, v10, n00)
			_lathe_vertex(st, v00, n00)
			_lathe_vertex(st, v01, n01)
			_lathe_vertex(st, v11, n01)
	return st.commit()


static func _lathe_point(p: Vector2, angle: float) -> Vector3:
	return Vector3(cos(angle) * p.x, p.y, sin(angle) * p.x)


static func _lathe_normal(angle: float, radial: float, up: float) -> Vector3:
	return Vector3(cos(angle) * radial, up, sin(angle) * radial).normalized()


static func _lathe_vertex(st: SurfaceTool, p: Vector3, normal: Vector3) -> void:
	st.set_normal(normal)
	st.set_uv(Vector2(p.x + p.z, p.y))
	st.add_vertex(p)


static func _tube(points: Array[Vector3], radius: float, sides: int) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var normal := Vector3.RIGHT
	var frames: Array[Array] = []
	for i in points.size():
		var tangent: Vector3
		if i == 0:
			tangent = (points[1] - points[0]).normalized()
		elif i == points.size() - 1:
			tangent = (points[i] - points[i - 1]).normalized()
		else:
			tangent = (points[i + 1] - points[i - 1]).normalized()
		normal -= tangent * normal.dot(tangent)
		if normal.length() < 0.001:
			normal = tangent.cross(Vector3.UP)
			if normal.length() < 0.001:
				normal = Vector3.RIGHT
		normal = normal.normalized()
		var binormal := tangent.cross(normal).normalized()
		frames.append([normal, binormal])
	for i in points.size() - 1:
		for side in sides:
			var a0 := TAU * float(side) / float(sides)
			var a1 := TAU * float(side + 1) / float(sides)
			var ring0: Array = frames[i]
			var ring1: Array = frames[i + 1]
			var n00: Vector3 = (ring0[0] * cos(a0) + ring0[1] * sin(a0)).normalized()
			var n01: Vector3 = (ring0[0] * cos(a1) + ring0[1] * sin(a1)).normalized()
			var n10: Vector3 = (ring1[0] * cos(a0) + ring1[1] * sin(a0)).normalized()
			var n11: Vector3 = (ring1[0] * cos(a1) + ring1[1] * sin(a1)).normalized()
			var v00: Vector3 = points[i] + n00 * radius
			var v01: Vector3 = points[i] + n01 * radius
			var v10: Vector3 = points[i + 1] + n10 * radius
			var v11: Vector3 = points[i + 1] + n11 * radius
			_tube_vertex(st, v00, n00)
			_tube_vertex(st, v10, n10)
			_tube_vertex(st, v11, n11)
			_tube_vertex(st, v00, n00)
			_tube_vertex(st, v11, n11)
			_tube_vertex(st, v01, n01)
	return st.commit()


static func _tube_vertex(st: SurfaceTool, p: Vector3, normal: Vector3) -> void:
	st.set_normal(normal)
	st.set_uv(Vector2(p.x + p.z, p.y))
	st.add_vertex(p)


static func _ratchet01(x: float, steps: int) -> float:
	x = clampf(x, 0.0, 1.0)
	if x <= 0.0:
		return 0.0
	if x >= 1.0:
		return 1.0
	var scaled := x * float(steps)
	var index := floorf(scaled)
	var fraction := scaled - index
	# Each step moves quickly and then dwells, like a small escapement.
	var move := clampf(fraction / 0.42, 0.0, 1.0)
	move = move * move * (3.0 - 2.0 * move)
	return clampf((index + move) / float(steps), 0.0, 1.0)
