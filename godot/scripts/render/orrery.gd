class_name Orrery
extends HeroToy
## Two pairs of planets align in steps before the sun rises.

enum Stage { DORMANT, INNER_ALIGNMENT, OUTER_ALIGNMENT, SOLAR_REVEAL }

const RADII := [0.064, 0.090, 0.116, 0.139]
const SIZES := [0.011, 0.015, 0.016, 0.012]
const PHASES := [-0.65, 0.85, 2.45, -2.20]
const HEIGHTS := [0.221, 0.227, 0.233, 0.239]
const TARGETS := [-PI * 0.5, PI * 0.5, 0.0, -PI]
const SUN_Y := 0.258

var _built := false
var _static_root: Node3D
var _motion_root: Node3D
var _rotors: Array[Node3D] = []
var _planets: Array[StandardMaterial3D] = []
var _sun: Node3D
var _rays: MultiMesh
var _lamps: MultiMesh
var _brass: StandardMaterial3D
var _dark: StandardMaterial3D
var _amber: StandardMaterial3D
var _lamp: StandardMaterial3D
var _unit_box: BoxMesh
var _unit_cylinder: CylinderMesh
var _unit_sphere: SphereMesh


func build() -> void:
	if _built:
		for child in get_children():
			remove_child(child)
			child.queue_free()
	_built = true
	_rotors.clear()
	_planets.clear()
	_make_materials()
	_unit_box = BoxMesh.new()
	_unit_box.size = Vector3.ONE
	_unit_cylinder = CylinderMesh.new()
	_unit_cylinder.top_radius = 0.5
	_unit_cylinder.bottom_radius = 0.5
	_unit_cylinder.height = 1.0
	_unit_cylinder.radial_segments = 16
	_unit_cylinder.rings = 1
	_unit_sphere = SphereMesh.new()
	_unit_sphere.radius = 0.5
	_unit_sphere.height = 1.0
	_unit_sphere.radial_segments = 20
	_unit_sphere.rings = 10
	_static_root = Node3D.new()
	_static_root.name = "OrreryStatic"
	add_child(_static_root)
	_motion_root = Node3D.new()
	_motion_root.name = "OrreryMotion"
	add_child(_motion_root)
	_build_frame()
	for i in 4:
		_build_orbit(i)
	_build_lightwork()
	Batcher.merge_static(_static_root, [_brass, _dark])
	set_progress(0, 0.0)


func set_progress(p_stage: int, elapsed_since_event: float) -> void:
	if not _built:
		return
	var next_stage := clampi(p_stage, Stage.DORMANT, Stage.SOLAR_REVEAL)
	var time := maxf(0.0, elapsed_since_event)
	var inner := 1.0 if next_stage >= Stage.OUTER_ALIGNMENT else (_ratchet01(time / 1.6, 6) if next_stage == Stage.INNER_ALIGNMENT else 0.0)
	var outer := 1.0 if next_stage == Stage.SOLAR_REVEAL else (_ratchet01(time / 1.8, 8) if next_stage == Stage.OUTER_ALIGNMENT else 0.0)
	var reveal := clampf(time / 2.0, 0.0, 1.0) if next_stage == Stage.SOLAR_REVEAL else 0.0
	reveal *= reveal * (3.0 - 2.0 * reveal)
	for i in 4:
		var alignment := inner if i < 2 else outer
		var angle := lerpf(PHASES[i], TARGETS[i], alignment)
		if next_stage == Stage.SOLAR_REVEAL:
			angle += time * (0.18 + float(i) * 0.035) * reveal
		_rotors[i].rotation.y = -angle
	_sun.position.y = SUN_Y + 0.020 * reveal
	_sun.rotation.y = time * 0.22 * reveal
	_rays.visible_instance_count = 12 if reveal > 0.01 else 0
	_amber.emission_energy_multiplier = 0.22 + 2.8 * reveal + 0.12 * sin(time * 3.2) * reveal
	_lamps.visible_instance_count = int(floorf((inner + outer) * 4.0))
	_lamp.emission_energy_multiplier = 0.04 + float(_lamps.visible_instance_count) * 0.16 + reveal * 0.8


func _make_materials() -> void:
	_brass = MeshKit.material(Color(0.62, 0.38, 0.11), 0.92, 0.26)
	_brass.clearcoat_enabled = true
	_brass.clearcoat = 0.35
	_dark = MeshKit.material(Color(0.075, 0.042, 0.018), 0.72, 0.42)
	_amber = MeshKit.material(Color(0.95, 0.30, 0.025), 0.05, 0.18)
	_amber.emission_enabled = true
	_amber.emission = Color(1.0, 0.36, 0.035)
	_amber.emission_energy_multiplier = 0.22
	_lamp = MeshKit.material(Color(0.85, 0.24, 0.018), 0.08, 0.20)
	_lamp.emission_enabled = true
	_lamp.emission = Color(1.0, 0.48, 0.06)
	_lamp.emission_energy_multiplier = 0.04
	for color: Color in [Color(0.78, 0.08, 0.045), Color(0.03, 0.52, 0.43), Color(0.08, 0.30, 0.76), Color(0.88, 0.72, 0.36)]:
		var enamel := MeshKit.material(color, 0.16, 0.20)
		enamel.clearcoat_enabled = true
		enamel.clearcoat = 0.85
		_planets.append(enamel)


func _build_frame() -> void:
	_part(_static_root, _unit_cylinder, Transform3D(Basis.from_scale(Vector3(0.060, 0.012, 0.060)), Vector3(0.0, 0.198, 0.0)), _dark)
	_part(_static_root, _unit_cylinder, Transform3D(Basis.from_scale(Vector3(0.044, 0.020, 0.044)), Vector3(0.0, 0.210, 0.0)), _brass)
	_part(_static_root, _unit_cylinder, Transform3D(Basis.from_scale(Vector3(0.016, 0.042, 0.016)), Vector3(0.0, 0.236, 0.0)), _dark)
	_ring(_static_root, 0.143, 0.150, Vector3(0.0, 0.214, 0.0), _brass)
	_ring(_static_root, 0.137, 0.140, Vector3(0.0, 0.214, 0.0), _dark)
	for i in 3:
		var a := TAU * float(i) / 3.0 + PI / 6.0
		var p := Vector3(cos(a) * 0.146, 0.0, sin(a) * 0.146)
		_part(_static_root, _unit_cylinder, Transform3D(Basis.from_scale(Vector3(0.0024, 0.102, 0.0024)), p + Vector3(0.0, 0.267, 0.0)), _brass)
		_part(_static_root, _unit_cylinder, Transform3D(Basis.from_scale(Vector3(0.012, 0.002, 0.012)), p + Vector3(0.0, 0.319, 0.0)), _brass)
		_part(_static_root, _unit_cylinder, Transform3D(Basis.from_scale(Vector3(0.006, 0.005, 0.006)), p + Vector3(0.0, 0.216, 0.0)), _dark)
	var ticks := MultiMesh.new()
	ticks.transform_format = MultiMesh.TRANSFORM_3D
	ticks.mesh = _unit_box
	ticks.instance_count = 60
	for i in 60:
		var a := TAU * float(i) / 60.0
		var length := 0.008 if i % 5 == 0 else 0.0045
		var basis := Basis(Vector3.UP, -a) * Basis.from_scale(Vector3(length, 0.0009, 0.0011))
		ticks.set_instance_transform(i, Transform3D(basis, Vector3(cos(a) * 0.145, 0.218, sin(a) * 0.145)))
	_add_multimesh(_static_root, ticks, "ChapterTicks", _brass)


func _build_orbit(index: int) -> void:
	var rotor := Node3D.new()
	rotor.name = "Orbit%d" % (index + 1)
	rotor.position.y = HEIGHTS[index]
	_motion_root.add_child(rotor)
	_rotors.append(rotor)
	var radius: float = RADII[index]
	_ring(rotor, radius - 0.0008, radius + 0.0008, Vector3.ZERO, _dark)
	_ring(rotor, radius + 0.0010, radius + 0.0017, Vector3(0.0, 0.0007, 0.0), _brass)
	var arm := radius - 0.012
	_box(rotor, Vector3(arm, 0.0018, 0.0030), Vector3(arm * 0.5, 0.0004, 0.0), _brass)
	_box(rotor, Vector3(0.018, 0.0022, 0.005), Vector3(-0.009, 0.0005, 0.0), _brass)
	_part(rotor, _unit_cylinder, Transform3D(Basis.from_scale(Vector3(0.014, 0.003, 0.014)), Vector3(0.0, 0.001, 0.0)), _brass)
	var size: float = SIZES[index]
	_part(rotor, _unit_sphere, Transform3D(Basis.from_scale(Vector3.ONE * size), Vector3(radius, 0.0045, 0.0)), _planets[index])
	_ring(rotor, size * 0.36, size * 0.48, Vector3(radius, 0.006, 0.0), _brass, 20)
	Batcher.merge_static(rotor, [_brass, _dark])


func _build_lightwork() -> void:
	_sun = Node3D.new()
	_sun.name = "AmberSun"
	_sun.position = Vector3(0.0, SUN_Y, 0.0)
	_motion_root.add_child(_sun)
	_part(_sun, _unit_sphere, Transform3D(Basis.from_scale(Vector3.ONE * 0.036), Vector3.ZERO), _amber)
	_ring(_sun, 0.020, 0.026, Vector3(0.0, -0.010, 0.0), _brass, 40)
	_rays = MultiMesh.new()
	_rays.transform_format = MultiMesh.TRANSFORM_3D
	_rays.mesh = _unit_box
	_rays.instance_count = 12
	for i in 12:
		var a := TAU * float(i) / 12.0
		var basis := Basis(Vector3.UP, -a) * Basis.from_scale(Vector3(0.014, 0.0018, 0.0024))
		_rays.set_instance_transform(i, Transform3D(basis, Vector3(cos(a) * 0.028, 0.004, sin(a) * 0.028)))
	_rays.visible_instance_count = 0
	_add_multimesh(_sun, _rays, "SolarRays", _amber)
	for i in 8:
		var a := TAU * float(i) / 8.0 + PI / 8.0
		var p := Vector3(cos(a) * 0.132, 0.219, sin(a) * 0.132)
		_part(_static_root, _unit_cylinder, Transform3D(Basis.from_scale(Vector3(0.006, 0.0016, 0.006)), p), _dark)
	_lamps = MultiMesh.new()
	_lamps.transform_format = MultiMesh.TRANSFORM_3D
	_lamps.mesh = _unit_sphere
	_lamps.instance_count = 8
	for i in 8:
		var a := TAU * float(i) / 8.0 + PI / 8.0
		_lamps.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3(0.0048, 0.0016, 0.0048)), Vector3(cos(a) * 0.132, 0.221, sin(a) * 0.132)))
	_lamps.visible_instance_count = 0
	_add_multimesh(_motion_root, _lamps, "AlignmentLamps", _lamp)


func _part(parent: Node3D, mesh: Mesh, at: Transform3D, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = at
	view.material_override = material
	parent.add_child(view)
	return view


func _box(parent: Node3D, size: Vector3, at: Vector3, material: Material) -> MeshInstance3D:
	return _part(parent, _unit_box, Transform3D(Basis.from_scale(size), at), material)


func _ring(parent: Node3D, inner: float, outer: float, at: Vector3, material: Material, segments := 64) -> void:
	var ring := TorusMesh.new()
	ring.inner_radius = inner
	ring.outer_radius = outer
	ring.rings = segments
	ring.ring_segments = 5
	_part(parent, ring, Transform3D(Basis.IDENTITY, at), material)


func _add_multimesh(parent: Node3D, multimesh: MultiMesh, node_name: String, material: Material) -> void:
	var view := MultiMeshInstance3D.new()
	view.name = node_name
	view.multimesh = multimesh
	view.material_override = material
	parent.add_child(view)


static func _ratchet01(value: float, steps: int) -> float:
	var x := clampf(value, 0.0, 1.0)
	if x <= 0.0:
		return 0.0
	if x >= 1.0:
		return 1.0
	var scaled := x * float(steps)
	var index := floorf(scaled)
	var move := clampf((scaled - index) / 0.42, 0.0, 1.0)
	move *= move * (3.0 - 2.0 * move)
	return clampf((index + move) / float(steps), 0.0, 1.0)
