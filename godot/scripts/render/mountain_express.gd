class_name MountainExpress
extends HeroToy
## The signal clears, the engine rolls forward, then circles the summit.

enum Stage { DORMANT, SIGNAL, START, EXPRESS }

const TRACK_RADIUS := 0.120
const PARK_ANGLE := -PI * 0.5
const SIGNAL_ANGLE := PARK_ANGLE + 0.40
const WHEEL_RADIUS := 0.0055
const WHEEL_Z := [-0.031, -0.011, 0.009]

var _built := false
var _static_root: Node3D
var _motion_root: Node3D
var _train: Node3D
var _signal_arm: Node3D
var _wheel_mm: MultiMesh
var _smoke_mm: MultiMesh
var _lamp: StandardMaterial3D
var _signal: StandardMaterial3D
var _m := {}
var _unit_box: BoxMesh
var _unit_cylinder: CylinderMesh
var _unit_sphere: SphereMesh
var _unit_cone: CylinderMesh


func build() -> void:
	if _built:
		for child in get_children():
			remove_child(child)
			child.queue_free()
	_built = true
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
	_unit_sphere.radial_segments = 16
	_unit_sphere.rings = 8
	_unit_cone = CylinderMesh.new()
	_unit_cone.top_radius = 0.0
	_unit_cone.bottom_radius = 0.5
	_unit_cone.height = 1.0
	_unit_cone.radial_segments = 12
	_unit_cone.rings = 1
	_static_root = Node3D.new()
	_static_root.name = "AlpineSummit"
	add_child(_static_root)
	_motion_root = Node3D.new()
	_motion_root.name = "ExpressMotion"
	add_child(_motion_root)
	_build_island()
	_build_mountain()
	_build_track()
	_build_signal()
	_build_train()
	Batcher.merge_static(_static_root, [_m.stone, _m.teal, _m.snow, _m.chrome, _m.dark, _m.brass, _signal])
	set_progress(Stage.DORMANT, 0.0)


func set_progress(p_stage: int, elapsed_since_event: float) -> void:
	if not _built:
		return
	var current := clampi(p_stage, Stage.DORMANT, Stage.EXPRESS)
	var time := maxf(0.0, elapsed_since_event)
	var travel := _travel(current, time)
	var angle := PARK_ANGLE + travel
	_train.position = Vector3(cos(angle) * TRACK_RADIUS, 0.0, sin(angle) * TRACK_RADIUS)
	_train.rotation.y = -angle
	var spin := travel * TRACK_RADIUS / WHEEL_RADIUS
	var wheel_basis := Basis(Vector3.RIGHT, spin) * Basis.from_euler(Vector3(0.0, 0.0, PI * 0.5))
	for i in 6:
		var side := -1.0 if i < 3 else 1.0
		var at := Vector3(side * 0.012, 0.210, WHEEL_Z[i % 3])
		_wheel_mm.set_instance_transform(i, Transform3D(wheel_basis * Basis.from_scale(Vector3(0.011, 0.003, 0.011)), at))
	var clear := 1.0 if current >= Stage.START else (_smooth01(time / 0.75) if current == Stage.SIGNAL else 0.0)
	_signal_arm.rotation.z = -PI * 0.5 * clear
	var signal_color := Color(1.0, 0.08, 0.025)
	var signal_energy := 0.9
	if current == Stage.SIGNAL:
		signal_energy = 1.4 if time < 0.32 else (1.8 if time < 0.68 else 2.0)
		signal_color = Color(1.0, 0.08, 0.025) if time < 0.32 else (Color(1.0, 0.42, 0.025) if time < 0.68 else Color(0.08, 1.0, 0.38))
	elif current >= Stage.START:
		signal_color = Color(0.08, 1.0, 0.38)
		signal_energy = 2.0
	_signal.albedo_color = signal_color.darkened(0.55)
	_signal.emission = signal_color
	_signal.emission_energy_multiplier = signal_energy
	var lamps := 0.04
	if current == Stage.SIGNAL:
		lamps = 0.3 + clear
	elif current == Stage.START:
		lamps = 1.25
	elif current == Stage.EXPRESS:
		lamps = 1.7 + 0.25 * sin(time * 6.0)
	_lamp.emission_energy_multiplier = lamps
	_update_smoke(current, time)


func _travel(stage: int, time: float) -> float:
	if stage == Stage.START:
		return 0.60 * _smooth01(time / 1.4)
	if stage == Stage.EXPRESS:
		return 0.60 + 1.65 * time + 0.28 * time * time
	return 0.0


func _update_smoke(stage: int, time: float) -> void:
	_smoke_mm.visible_instance_count = 4 if stage >= Stage.START else 0
	if stage < Stage.START:
		return
	for i in 4:
		var age := fposmod(time * 1.4 - float(i) * 0.18, 0.72)
		var past := PARK_ANGLE + _travel(stage, maxf(0.0, time - age))
		var radius := TRACK_RADIUS + age * 0.018
		var at := Vector3(cos(past) * radius - sin(past) * 0.017, 0.252 + age * 0.070, sin(past) * radius + cos(past) * 0.017)
		var size := lerpf(0.0025, 0.0060, age / 0.72)
		_smoke_mm.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3(size, size * 0.8, size)), at))


func _make_materials() -> void:
	_m.stone = _mat(Color(0.27, 0.30, 0.29), 0.04, 0.88)
	_m.teal = _mat(Color(0.025, 0.34, 0.30), 0.22, 0.27)
	_m.teal.clearcoat_enabled = true
	_m.teal.clearcoat = 0.85
	_m.snow = _mat(Color(0.88, 0.94, 0.92), 0.0, 0.66)
	_m.chrome = _mat(Color(0.84, 0.89, 0.91), 1.0, 0.13)
	_m.dark = _mat(Color(0.035, 0.045, 0.048), 0.72, 0.36)
	_m.brass = _mat(Color(0.72, 0.43, 0.12), 1.0, 0.23)
	_m.brass.clearcoat_enabled = true
	_m.brass.clearcoat = 0.35
	_m.scarlet = _mat(Color(0.74, 0.035, 0.025), 0.32, 0.22)
	_m.scarlet.clearcoat_enabled = true
	_m.scarlet.clearcoat = 1.0
	_lamp = _lamp_mat(Color(1.0, 0.62, 0.22))
	_signal = _lamp_mat(Color(1.0, 0.08, 0.025))
	_m.smoke = _mat(Color(0.72, 0.79, 0.78, 0.58), 0.0, 1.0)
	_m.smoke.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA


func _build_island() -> void:
	_part(_static_root, MeshKit.extrude(_ring(14, 0.154, 0.151), 0.196, 0.186), Transform3D.IDENTITY, _m.stone)
	_cyl(_static_root, 0.149, 0.004, Vector3(0.0, 0.198, 0.0), _m.dark)


func _build_mountain() -> void:
	_part(_static_root, MeshKit.extrude(_ring(9, 0.082, 0.074), 0.208, 0.196), Transform3D.IDENTITY, _m.stone)
	_cone(_static_root, 0.076, 0.085, Vector3(0.0, 0.2495, 0.0), _m.teal, 0.18)
	_cone(_static_root, 0.031, 0.030, Vector3(0.0, 0.285, -0.001), _m.snow, 0.18)
	_cone(_static_root, 0.040, 0.056, Vector3(-0.032, 0.235, 0.020), _m.teal, -0.22)
	_cone(_static_root, 0.017, 0.020, Vector3(-0.032, 0.258, 0.020), _m.snow, -0.22)
	for spec in [Vector3(-0.061, 0.204, -0.025), Vector3(0.058, 0.204, 0.030), Vector3(0.020, 0.204, -0.066)]:
		_part(_static_root, _unit_sphere, Transform3D(Basis.from_scale(Vector3(0.020, 0.008, 0.015)), spec), _m.stone)


func _build_track() -> void:
	_torus(_static_root, 0.106, 0.134, Vector3(0.0, 0.199, 0.0), _m.dark, Basis.from_scale(Vector3(1.0, 0.25, 1.0)))
	_torus(_static_root, 0.1062, 0.1098, Vector3(0.0, 0.203, 0.0), _m.chrome)
	_torus(_static_root, 0.1302, 0.1338, Vector3(0.0, 0.203, 0.0), _m.chrome)
	for i in 28:
		var a := TAU * float(i) / 28.0
		_box(_static_root, Vector3(0.028, 0.002, 0.003), Vector3(cos(a) * 0.120, 0.200, sin(a) * 0.120), _m.dark, Basis(Vector3.UP, -a))
	var lenses := _mm(_motion_root, "SummitLamps", 4, _lamp, _unit_sphere)
	for i in 4:
		var a := -0.55 + float(i) * 1.45
		var at := Vector3(cos(a) * 0.145, 0.202, sin(a) * 0.145)
		_cyl(_static_root, 0.0045, 0.006, at, _m.brass)
		lenses.set_instance_transform(i, Transform3D(Basis.from_scale(Vector3(0.006, 0.003, 0.006)), at + Vector3(0.0, 0.005, 0.0)))


func _build_signal() -> void:
	var mount := Transform3D(Basis(Vector3.UP, -SIGNAL_ANGLE + PI * 0.5), Vector3(cos(SIGNAL_ANGLE) * 0.146, 0.0, sin(SIGNAL_ANGLE) * 0.146))
	var fixed := Node3D.new()
	fixed.transform = mount
	_static_root.add_child(fixed)
	_cyl(fixed, 0.007, 0.006, Vector3(0.0, 0.198, 0.0), _m.dark)
	_cyl(fixed, 0.0025, 0.034, Vector3(0.0, 0.218, 0.0), _m.brass)
	_box(fixed, Vector3(0.020, 0.008, 0.008), Vector3(0.0, 0.238, 0.0), _m.dark)
	for i in 3:
		_cyl(fixed, 0.0026, 0.002, Vector3(-0.006 + float(i) * 0.006, 0.243, 0.0), _signal)
	var moving := Node3D.new()
	moving.transform = mount
	_motion_root.add_child(moving)
	_signal_arm = Node3D.new()
	_signal_arm.position = Vector3(-0.010, 0.239, 0.005)
	moving.add_child(_signal_arm)
	_box(_signal_arm, Vector3(0.024, 0.003, 0.004), Vector3(0.010, 0.0, 0.0), _m.scarlet)
	_box(_signal_arm, Vector3(0.004, 0.0032, 0.0042), Vector3(0.016, 0.0, 0.0), _m.snow)
	_box(_signal_arm, Vector3(0.006, 0.004, 0.005), Vector3(-0.005, 0.0, 0.0), _m.dark)


func _build_train() -> void:
	_train = Node3D.new()
	_train.name = "SwitchbackExpress"
	_motion_root.add_child(_train)
	for s in [
		[Vector3(0.026, 0.005, 0.061), Vector3(0.0, 0.216, -0.006), _m.dark],
		[Vector3(0.023, 0.019, 0.018), Vector3(0.0, 0.226, -0.020), _m.scarlet],
		[Vector3(0.027, 0.003, 0.022), Vector3(0.0, 0.238, -0.020), _m.dark],
		[Vector3(0.024, 0.016, 0.018), Vector3(0.0, 0.223, -0.039), _m.scarlet],
		[Vector3(0.025, 0.002, 0.019), Vector3(0.0, 0.232, -0.039), _m.brass],
		[Vector3(0.016, 0.003, 0.010), Vector3(0.0, 0.234, -0.039), _m.dark]]:
		_box(_train, s[0], s[1], s[2])
	_cyl(_train, 0.0095, 0.032, Vector3(0.0, 0.225, 0.006), _m.scarlet, Vector3.BACK)
	_cyl(_train, 0.0098, 0.006, Vector3(0.0, 0.225, 0.023), _m.dark, Vector3.BACK)
	_cyl(_train, 0.0035, 0.013, Vector3(0.0, 0.240, 0.017), _m.dark)
	_cyl(_train, 0.0045, 0.003, Vector3(0.0, 0.248, 0.017), _m.brass)
	_part(_train, _unit_sphere, Transform3D(Basis.from_scale(Vector3(0.006, 0.004, 0.006)), Vector3(0.0, 0.234, 0.002)), _m.brass)
	for z in [-0.002, 0.014]:
		_torus(_train, 0.0092, 0.0102, Vector3(0.0, 0.225, z), _m.brass, Basis.from_euler(Vector3(PI * 0.5, 0.0, 0.0)))
	_cyl(_train, 0.004, 0.003, Vector3(0.0, 0.225, 0.027), _m.brass, Vector3.BACK)
	_part(_train, _unit_sphere, Transform3D(Basis.from_scale(Vector3(0.003, 0.003, 0.002)), Vector3(0.0, 0.225, 0.029)), _lamp)
	var pilot := PackedVector2Array([Vector2(-0.014, 0.026), Vector2(0.014, 0.026), Vector2(0.0, 0.036)])
	_part(_train, MeshKit.extrude(pilot, 0.216, 0.211), Transform3D.IDENTITY, _m.brass)
	for side in [-1.0, 1.0]:
		_box(_train, Vector3(0.003, 0.003, 0.052), Vector3(side * 0.014, 0.216, -0.006), _m.brass)
	Batcher.merge_static(_train, [_m.dark, _m.scarlet, _m.brass, _lamp])
	_wheel_mm = _mm(_train, "Wheels", 6, _m.dark, _unit_cylinder)
	_smoke_mm = _mm(_motion_root, "Steam", 4, _m.smoke, _unit_sphere)
	_smoke_mm.visible_instance_count = 0


func _ring(count: int, outer: float, inner: float) -> PackedVector2Array:
	var points := PackedVector2Array()
	for i in count:
		var a := TAU * float(i) / float(count)
		points.append(Vector2(cos(a), sin(a)) * (outer if i % 2 == 0 else inner))
	return points


func _mm(parent: Node3D, node_name: String, count: int, material: Material, mesh: Mesh) -> MultiMesh:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = mesh
	mm.instance_count = count
	var view := MultiMeshInstance3D.new()
	view.name = node_name
	view.multimesh = mm
	view.material_override = material
	parent.add_child(view)
	return mm


func _mat(color: Color, metallic: float, roughness: float) -> StandardMaterial3D:
	var m := MeshKit.material(color, metallic, roughness)
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


func _lamp_mat(color: Color) -> StandardMaterial3D:
	var m := _mat(color.darkened(0.55), 0.05, 0.16)
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = 0.0
	m.clearcoat_enabled = true
	m.clearcoat = 1.0
	return m


func _part(parent: Node3D, mesh: Mesh, at: Transform3D, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = at
	view.material_override = material
	parent.add_child(view)
	return view


func _box(parent: Node3D, size: Vector3, at: Vector3, material: Material, basis := Basis.IDENTITY) -> MeshInstance3D:
	return _part(parent, _unit_box, Transform3D(basis * Basis.from_scale(size), at), material)


func _cyl(parent: Node3D, radius: float, height: float, at: Vector3, material: Material, axis := Vector3.UP) -> MeshInstance3D:
	return _part(parent, _unit_cylinder, Transform3D(_basis_along_y(axis) * Basis.from_scale(Vector3(radius * 2.0, height, radius * 2.0)), at), material)


func _cone(parent: Node3D, radius: float, height: float, at: Vector3, material: Material, yaw: float) -> MeshInstance3D:
	return _part(parent, _unit_cone, Transform3D(Basis(Vector3.UP, yaw) * Basis.from_scale(Vector3(radius * 2.0, height, radius * 2.0)), at), material)


func _torus(parent: Node3D, inner: float, outer: float, at: Vector3, material: Material, basis := Basis.IDENTITY) -> void:
	var mesh := TorusMesh.new()
	mesh.inner_radius = inner
	mesh.outer_radius = outer
	mesh.rings = 64
	mesh.ring_segments = 6
	_part(parent, mesh, Transform3D(basis, at), material)


func _basis_along_y(direction: Vector3) -> Basis:
	var y := direction.normalized()
	if y.length() < 0.001:
		y = Vector3.UP
	var reference := Vector3.FORWARD
	if absf(y.dot(reference)) > 0.88:
		reference = Vector3.RIGHT
	var x := y.cross(reference).normalized()
	return Basis(x, y, x.cross(y).normalized())


func _smooth01(value: float) -> float:
	var x := clampf(value, 0.0, 1.0)
	return x * x * (3.0 - 2.0 * x)
