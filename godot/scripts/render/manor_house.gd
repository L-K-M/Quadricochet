class_name ManorHouse
extends HeroToy
## Ravenhollow Manor centrepiece: a crooked Victorian house on a rocky knoll,
## with a clock tower, candlelit windows and a ghost that rises at the jackpot.
## The assembly is visual only and is deterministic for each stage and time.

enum Stage { DORMANT, CRYPT_OPEN, SHUTTERS_RATTLE, REVEAL }

const BAT_COUNT := 3
const FENCE_RADIUS := 0.186
const HANGER_RADIUS := 0.190
const CLOCK_TILT := deg_to_rad(-42.0)
const GHOST_RISE := 0.040

var _static_root: Node3D
var _motion_root: Node3D
var _clock_hour: Node3D
var _clock_minute: Node3D
var _ghost_root: Node3D
var _ghost_light: OmniLight3D
var _warm_light: OmniLight3D
var _bat_bodies: MultiMeshInstance3D
var _bat_wings: MultiMeshInstance3D

var _windows: Array[Dictionary] = []
var _shutters: Array[Dictionary] = []

var _plaster: StandardMaterial3D
var _timber: StandardMaterial3D
var _slate: StandardMaterial3D
var _ridge: StandardMaterial3D
var _stone: StandardMaterial3D
var _iron: StandardMaterial3D
var _ivy: StandardMaterial3D
var _glass: StandardMaterial3D
var _amber: StandardMaterial3D
var _ghost: StandardMaterial3D

var _unit_box: BoxMesh
var _unit_cylinder: CylinderMesh
var _unit_sphere: SphereMesh
var _built := false


func build() -> void:
	if _built:
		for child in get_children():
			remove_child(child)
			child.queue_free()
	_built = true
	_windows.clear()
	_shutters.clear()
	_make_materials()
	_make_unit_meshes()

	_static_root = Node3D.new()
	_static_root.name = "ManorStatic"
	add_child(_static_root)
	_motion_root = Node3D.new()
	_motion_root.name = "ManorMotion"
	add_child(_motion_root)

	_build_knoll()
	_build_house()
	_build_main_roof()
	_build_porch()
	_build_dormers()
	_build_tower()
	_build_chimneys()
	_build_windows()
	_build_ivy()
	_build_fence()
	_build_bats()
	_build_ghost()

	# Seven opaque materials collapse to seven draws. Windows, shutters, bats,
	# hands and the ghost stay independent because their state changes.
	Batcher.merge_static(_static_root, [
		_plaster, _timber, _slate, _ridge, _stone, _iron, _ivy])
	set_progress(Stage.DORMANT, 0.0)


func set_progress(p_stage: int, elapsed_since_event: float) -> void:
	if not _built:
		return
	var next_stage := clampi(p_stage, Stage.DORMANT, Stage.REVEAL)
	var time := maxf(0.0, elapsed_since_event)
	var wake := 0.0
	var rattle := 0.0
	var reveal := 0.0
	match next_stage:
		Stage.CRYPT_OPEN:
			wake = _ratchet01(time / 1.65, 6)
		Stage.SHUTTERS_RATTLE:
			wake = 1.0
			rattle = _ease01(time / 0.65)
		Stage.REVEAL:
			wake = 1.0
			rattle = 1.0
			reveal = _ease01(time / 2.1)

	_update_windows(next_stage, time, wake, rattle, reveal)
	_update_shutters(next_stage, time, rattle)
	_update_clock(next_stage, time)
	_update_bats(next_stage, time, rattle, reveal)
	_update_ghost(time, reveal)
	_update_lights(next_stage, time, wake, reveal)


# --- construction -----------------------------------------------------------

func _make_materials() -> void:
	_plaster = _material(Color(0.26, 0.28, 0.26), 0.03, 0.86)
	_timber = _material(Color(0.16, 0.105, 0.078), 0.0, 0.74)
	_slate = _material(Color(0.16, 0.17, 0.21), 0.16, 0.62)
	_ridge = _material(Color(0.52, 0.50, 0.46), 0.35, 0.5)
	_stone = _material(Color(0.33, 0.35, 0.31), 0.0, 0.94)
	_iron = _material(Color(0.032, 0.038, 0.043), 0.72, 0.43)
	_ivy = _material(Color(0.095, 0.19, 0.125), 0.0, 0.90)
	_glass = _material(Color(0.016, 0.027, 0.026), 0.12, 0.20)
	_amber = _material(Color(0.52, 0.19, 0.028), 0.02, 0.24)
	_amber.emission_enabled = true
	_amber.emission = Color(1.0, 0.36, 0.045)
	_amber.emission_energy_multiplier = 2.4
	_ghost = _material(Color(0.64, 0.82, 0.67, 0.76), 0.0, 0.42)
	_ghost.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_ghost.emission_enabled = true
	_ghost.emission = Color(0.50, 0.78, 0.56)
	_ghost.emission_energy_multiplier = 1.4
	_ghost.cull_mode = BaseMaterial3D.CULL_DISABLED


func _make_unit_meshes() -> void:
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


func _build_knoll() -> void:
	# Only this slender stem enters the dome's ball-free centre region.
	_beam(_static_root, Vector3(0.0, 0.167, 0.0), Vector3(0.0, 0.194, 0.0), 0.017, _stone)
	_box(_static_root, Vector3(0.178, 0.012, 0.136), Vector3(0.0, 0.194, 0.0), _stone)
	var rocks: Array[Array] = [
		[Vector3(-0.066, 0.188, -0.040), Vector3(0.052, 0.016, 0.040)],
		[Vector3(0.061, 0.189, -0.044), Vector3(0.048, 0.015, 0.036)],
		[Vector3(-0.072, 0.188, 0.025), Vector3(0.036, 0.014, 0.032)],
		[Vector3(0.073, 0.188, 0.028), Vector3(0.038, 0.014, 0.030)],
		[Vector3(0.005, 0.190, -0.064), Vector3(0.058, 0.016, 0.032)],
		[Vector3(0.004, 0.190, 0.061), Vector3(0.056, 0.015, 0.030)],
		[Vector3(-0.025, 0.191, 0.004), Vector3(0.042, 0.018, 0.038)]]
	for rock: Array in rocks:
		_part(_static_root, _unit_sphere,
			Transform3D(Basis.from_scale(rock[1]), rock[0]), _stone)


func _build_house() -> void:
	_box(_static_root, Vector3(0.166, 0.058, 0.124), Vector3(0.0, 0.219, 0.0), _plaster)
	_box(_static_root, Vector3(0.170, 0.006, 0.128), Vector3(0.0, 0.197, 0.0), _timber)
	_box(_static_root, Vector3(0.170, 0.005, 0.128), Vector3(0.0, 0.246, 0.0), _timber)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_box(_static_root, Vector3(0.0045, 0.058, 0.0045),
				Vector3(sx * 0.083, 0.219, sz * 0.062), _timber)
	# Front door and raised panels keep the small facade legible at an angle.
	_box(_static_root, Vector3(0.026, 0.041, 0.004), Vector3(0.0, 0.216, 0.064), _timber)
	for y in [0.207, 0.224]:
		_box(_static_root, Vector3(0.017, 0.011, 0.0015), Vector3(0.0, y, 0.0665), _ridge)
	_part(_static_root, _unit_sphere,
		Transform3D(Basis.from_scale(Vector3(0.003, 0.003, 0.002)), Vector3(0.008, 0.216, 0.068)), _iron)


func _build_main_roof() -> void:
	_roof(Vector3(0.0, 0.0, 0.0), 0.094, 0.070, 0.249, 0.292)
	# A slight rear lean gives the silhouette the requested crooked profile.
	_beam(_static_root, Vector3(0.0, 0.294, -0.071), Vector3(0.0, 0.294, 0.071), 0.0038, _ridge)


func _build_porch() -> void:
	_box(_static_root, Vector3(0.066, 0.006, 0.036), Vector3(0.0, 0.198, 0.080), _stone)
	_box(_static_root, Vector3(0.074, 0.005, 0.014), Vector3(0.0, 0.193, 0.100), _stone)
	for sx in [-1.0, 1.0]:
		_beam(_static_root, Vector3(sx * 0.029, 0.199, 0.094),
			Vector3(sx * 0.029, 0.227, 0.094), 0.0022, _timber)
		_beam(_static_root, Vector3(sx * 0.029, 0.224, 0.066),
			Vector3(sx * 0.029, 0.224, 0.094), 0.0018, _timber)
	_roof(Vector3(0.0, 0.0, 0.077), 0.041, 0.022, 0.227, 0.240)
	_beam(_static_root, Vector3(-0.041, 0.227, 0.099), Vector3(0.041, 0.227, 0.099), 0.0022, _timber)


func _build_dormers() -> void:
	for sx in [-1.0, 1.0]:
		var x: float = sx * 0.047
		_box(_static_root, Vector3(0.036, 0.034, 0.034), Vector3(x, 0.267, 0.046), _plaster)
		_roof(Vector3(x, 0.0, 0.042), 0.023, 0.018, 0.282, 0.293)
		_box(_static_root, Vector3(0.038, 0.003, 0.030), Vector3(x, 0.283, 0.042), _timber)


func _build_tower() -> void:
	# The tower projects beyond the main gable so its uptilted clock face is
	# visible from both the overhead camera and the three-quarter review view.
	_box(_static_root, Vector3(0.046, 0.050, 0.072), Vector3(0.0, 0.265, 0.046), _plaster)
	for sx in [-1.0, 1.0]:
		for sz in [-1.0, 1.0]:
			_beam(_static_root, Vector3(sx * 0.023, 0.241, 0.046 + sz * 0.036),
				Vector3(sx * 0.023, 0.288, 0.046 + sz * 0.036), 0.0018, _timber)
	_box(_static_root, Vector3(0.052, 0.004, 0.078), Vector3(0.0, 0.289, 0.046), _ridge)
	var crown := CylinderMesh.new()
	crown.bottom_radius = 0.036
	crown.top_radius = 0.0
	crown.height = 0.010
	crown.radial_segments = 4
	_part(_static_root, crown,
		Transform3D(Basis(Vector3.UP, PI * 0.25), Vector3(0.0, 0.294, 0.046)), _slate)
	_build_clock_face()


func _build_clock_face() -> void:
	var centre := Vector3(0.0, 0.272, 0.084)
	var face_basis := Basis.from_euler(Vector3(CLOCK_TILT, 0.0, 0.0))
	var disk := CylinderMesh.new()
	disk.top_radius = 0.018
	disk.bottom_radius = 0.018
	disk.height = 0.002
	disk.radial_segments = 32
	_part(_static_root, disk,
		Transform3D(face_basis * Basis.from_euler(Vector3(PI * 0.5, 0.0, 0.0)), centre), _plaster)
	var bezel := TorusMesh.new()
	bezel.inner_radius = 0.0165
	bezel.outer_radius = 0.0195
	bezel.rings = 32
	bezel.ring_segments = 6
	_part(_static_root, bezel,
		Transform3D(face_basis * Basis.from_euler(Vector3(PI * 0.5, 0.0, 0.0)),
			centre + face_basis.z * 0.0015), _ridge)
	for i in 12:
		var a := TAU * float(i) / 12.0
		var local := Vector3(sin(a) * 0.0145, cos(a) * 0.0145, 0.0022)
		var tick_basis := face_basis * Basis(Vector3.BACK, -a)
		_box(_static_root, Vector3(0.0012, 0.0030, 0.0010),
			centre + face_basis * local, _ridge, tick_basis)

	_clock_hour = Node3D.new()
	_clock_hour.name = "ClockHourHand"
	_clock_hour.transform = Transform3D(face_basis, centre + face_basis.z * 0.0035)
	_motion_root.add_child(_clock_hour)
	_box(_clock_hour, Vector3(0.0018, 0.010, 0.0014), Vector3(0.0, 0.0045, 0.0), _timber)
	_clock_minute = Node3D.new()
	_clock_minute.name = "ClockMinuteHand"
	_clock_minute.transform = Transform3D(face_basis, centre + face_basis.z * 0.0045)
	_motion_root.add_child(_clock_minute)
	_box(_clock_minute, Vector3(0.0012, 0.014, 0.0014), Vector3(0.0, 0.0065, 0.0), _timber)
	_part(_clock_minute, _unit_sphere,
		Transform3D(Basis.from_scale(Vector3(0.003, 0.003, 0.0015)), Vector3.ZERO), _ridge)


func _build_chimneys() -> void:
	for sx in [-1.0, 1.0]:
		var x: float = sx * 0.060
		_box(_static_root, Vector3(0.018, 0.043, 0.019), Vector3(x, 0.289, -0.037), _plaster)
		for y in [0.276, 0.291, 0.305]:
			_box(_static_root, Vector3(0.020, 0.002, 0.021), Vector3(x, y, -0.037), _ridge)
		_box(_static_root, Vector3(0.025, 0.004, 0.026), Vector3(x, 0.312, -0.037), _ridge)


func _build_windows() -> void:
	var front := Basis.IDENTITY
	_add_window(Vector3(-0.050, 0.218, 0.0635), front, 0.020, 0.025, 0, 0)
	_add_window(Vector3(0.050, 0.218, 0.0635), front, 0.020, 0.025, 0, 1)
	_add_window(Vector3(0.0, 0.239, 0.0635), front, 0.014, 0.008, 0, 2)
	for sx in [-1.0, 1.0]:
		_add_window(Vector3(sx * 0.0845, 0.218, 0.0),
			Basis.from_euler(Vector3(0.0, sx * PI * 0.5, 0.0)), 0.018, 0.023, 0, 3 if sx < 0.0 else 4)
		var dormer_basis := Basis.from_euler(Vector3(deg_to_rad(-58.0), 0.0, 0.0))
		_add_window(Vector3(sx * 0.047, 0.2845, 0.0660), dormer_basis,
			0.019, 0.020, 1, 0 if sx < 0.0 else 1, true)


func _add_window(centre: Vector3, basis: Basis, width: float, height: float,
		tier: int, order: int, shutters := false) -> void:
	var dark := _part(_motion_root, _unit_box,
		Transform3D(basis * Basis.from_scale(Vector3(width, height, 0.0012)), centre), _glass)
	var lit := _part(_motion_root, _unit_box,
		Transform3D(basis * Basis.from_scale(Vector3(width, height, 0.0012)),
			centre + basis.z * 0.0013 + Vector3.UP * 0.0010), _amber)
	lit.visible = false
	_windows.append({"dark": dark, "lit": lit, "tier": tier, "order": order})

	var rail := 0.003
	var depth := 0.004
	for sy in [-1.0, 1.0]:
		var local := Vector3(0.0, sy * (height * 0.5 + rail * 0.5), 0.0)
		_box(_static_root, Vector3(width + rail * 2.0, rail, depth),
			centre + basis * local, _timber, basis)
	for sx in [-1.0, 1.0]:
		var local := Vector3(sx * (width * 0.5 + rail * 0.5), 0.0, 0.0)
		_box(_static_root, Vector3(rail, height, depth),
			centre + basis * local, _timber, basis)
	_box(_static_root, Vector3(width + 0.008, 0.003, 0.007),
		centre + basis * Vector3(0.0, -height * 0.5 - 0.003, 0.0015), _ridge, basis)
	if not shutters:
		return
	for sx in [-1.0, 1.0]:
		var hinge := Node3D.new()
		hinge.name = "UpperShutter"
		hinge.transform = Transform3D(basis,
			centre + basis * Vector3(sx * (width * 0.5 + 0.002), 0.0, 0.0025))
		_motion_root.add_child(hinge)
		_box(hinge, Vector3(width * 0.40, height + 0.004, 0.003),
			Vector3(-sx * width * 0.20, 0.0, 0.0), _timber)
		_shutters.append({"node": hinge, "sign": sx, "phase": order * 1.7 + sx * 0.35})


func _build_ivy() -> void:
	var front_points: Array[Vector3] = []
	for i in 13:
		var t := float(i) / 12.0
		front_points.append(Vector3(-0.073 + sin(t * 8.0) * 0.004,
			0.199 + t * 0.045, 0.066))
	_part(_static_root, _tube(front_points, 0.0014, 6), Transform3D.IDENTITY, _ivy)
	var side_points: Array[Vector3] = []
	for i in 11:
		var t := float(i) / 10.0
		side_points.append(Vector3(0.0855, 0.200 + t * 0.040,
			-0.052 + sin(t * 7.0) * 0.005))
	_part(_static_root, _tube(side_points, 0.0013, 6), Transform3D.IDENTITY, _ivy)
	for i in 22:
		var t := float(i) / 21.0
		var side := -1.0 if i % 2 == 0 else 1.0
		var p := Vector3(-0.073 + sin(t * 8.0) * 0.004 + side * 0.003,
			0.200 + t * 0.044, 0.0675)
		var leaf_basis := Basis(Vector3.UP, t * 5.0 + side * 0.5) * \
			Basis.from_scale(Vector3(0.007, 0.0018, 0.004))
		_part(_static_root, _unit_sphere, Transform3D(leaf_basis, p), _ivy)
	for i in 12:
		var t := float(i) / 11.0
		var p := Vector3(0.0865, 0.201 + t * 0.039,
			-0.052 + sin(t * 7.0) * 0.005 + 0.003)
		_part(_static_root, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3(0.0018, 0.006, 0.004)), p), _ivy)


func _build_fence() -> void:
	var ring := TorusMesh.new()
	ring.inner_radius = 0.184
	ring.outer_radius = 0.189
	ring.rings = 64
	ring.ring_segments = 6
	_part(_static_root, ring, Transform3D(Basis.IDENTITY, Vector3(0.0, 0.304, 0.0)), _iron)
	for i in 4:
		var a := TAU * float(i) / 4.0
		var top := Vector3(cos(a) * HANGER_RADIUS, 0.3325, sin(a) * HANGER_RADIUS)
		var bottom := Vector3(cos(a) * FENCE_RADIUS, 0.305, sin(a) * FENCE_RADIUS)
		_beam(_static_root, top, bottom, 0.0025, _iron)
		_part(_static_root, _unit_cylinder,
			Transform3D(Basis.from_scale(Vector3(0.016, 0.0015, 0.016)),
				Vector3(top.x, 0.3332, top.z)), _iron)
	for i in 24:
		var a := TAU * float(i) / 24.0
		var p := Vector3(cos(a) * FENCE_RADIUS, 0.308, sin(a) * FENCE_RADIUS)
		_beam(_static_root, p, p + Vector3.UP * 0.008, 0.00085, _iron)
		var finial := CylinderMesh.new()
		finial.top_radius = 0.0
		finial.bottom_radius = 0.0018
		finial.height = 0.005
		finial.radial_segments = 6
		_part(_static_root, finial,
			Transform3D(Basis.IDENTITY, p + Vector3.UP * 0.0105), _iron)


func _build_bats() -> void:
	_bat_bodies = MultiMeshInstance3D.new()
	_bat_bodies.name = "OrbitingBats"
	var bodies := MultiMesh.new()
	bodies.transform_format = MultiMesh.TRANSFORM_3D
	bodies.mesh = _unit_sphere
	bodies.instance_count = BAT_COUNT
	_bat_bodies.multimesh = bodies
	_bat_bodies.material_override = _iron
	_motion_root.add_child(_bat_bodies)

	var wing_outline := PackedVector2Array([
		Vector2(0.0, 0.0), Vector2(0.014, 0.006), Vector2(0.011, -0.005)])
	var wing_mesh := MeshKit.extrude(wing_outline, 0.001, -0.0005)
	_bat_wings = MultiMeshInstance3D.new()
	_bat_wings.name = "BatWings"
	var wings := MultiMesh.new()
	wings.transform_format = MultiMesh.TRANSFORM_3D
	wings.mesh = wing_mesh
	wings.instance_count = BAT_COUNT * 2
	_bat_wings.multimesh = wings
	_bat_wings.material_override = _iron
	_motion_root.add_child(_bat_wings)


func _build_ghost() -> void:
	_ghost_root = Node3D.new()
	_ghost_root.name = "RavenhollowGhost"
	_ghost_root.visible = false
	_motion_root.add_child(_ghost_root)
	var profile: Array[Vector2] = [
		Vector2(0.0, -0.032), Vector2(0.006, -0.030), Vector2(0.013, -0.023),
		Vector2(0.018, -0.012), Vector2(0.017, -0.002), Vector2(0.011, 0.008),
		Vector2(0.006, 0.014), Vector2(0.0, 0.0155)]
	var parts: Array = [[_lathe(profile, 28), Transform3D.IDENTITY]]
	for sx in [-1.0, 1.0]:
		var arm: Array[Vector3] = [
			Vector3(sx * 0.010, 0.001, 0.0), Vector3(sx * 0.016, -0.005, 0.003),
			Vector3(sx * 0.013, -0.014, 0.006)]
		parts.append([_tube(arm, 0.004, 7), Transform3D.IDENTITY])
	var body := _combine(parts)
	_part(_ghost_root, body, Transform3D.IDENTITY, _ghost)
	# A dark, upturned face opening gives the hood a readable orientation.
	_part(_ghost_root, _unit_sphere,
		Transform3D(Basis.from_euler(Vector3(deg_to_rad(-48.0), 0.0, 0.0)) *
			Basis.from_scale(Vector3(0.011, 0.008, 0.003)), Vector3(0.0, 0.005, 0.013)), _glass)

	var wisp_parts: Array = []
	for i in 3:
		var points: Array[Vector3]
		if i == 0:
			points = [Vector3(-0.006, -0.020, 0.0), Vector3(-0.018, -0.026, 0.004),
				Vector3(-0.028, -0.031, -0.002), Vector3(-0.032, -0.036, -0.006)]
		elif i == 1:
			points = [Vector3(0.0, -0.022, 0.004), Vector3(0.004, -0.028, 0.018),
				Vector3(-0.002, -0.034, 0.030), Vector3(-0.008, -0.039, 0.038)]
		else:
			points = [Vector3(0.006, -0.020, 0.0), Vector3(0.018, -0.026, 0.004),
				Vector3(0.028, -0.031, -0.002), Vector3(0.032, -0.036, -0.006)]
		wisp_parts.append([_tube(points, 0.0022, 6), Transform3D.IDENTITY])
	_part(_ghost_root, _combine(wisp_parts), Transform3D.IDENTITY, _ghost)
	_ghost_light = OmniLight3D.new()
	_ghost_light.name = "GhostGlow"
	_ghost_light.position = Vector3(0.0, 0.004, 0.0)
	_ghost_light.light_color = Color(0.62, 0.92, 0.68)
	_ghost_light.light_energy = 0.0
	_ghost_light.omni_range = 0.13
	_ghost_light.omni_attenuation = 1.5
	_ghost_light.shadow_enabled = false
	_ghost_root.add_child(_ghost_light)

	_warm_light = OmniLight3D.new()
	_warm_light.name = "CandleGlow"
	_warm_light.position = Vector3(0.0, 0.226, 0.020)
	_warm_light.light_color = Color(1.0, 0.42, 0.10)
	_warm_light.light_energy = 0.0
	_warm_light.omni_range = 0.12
	_warm_light.omni_attenuation = 1.4
	_warm_light.shadow_enabled = false
	_motion_root.add_child(_warm_light)


# --- animation --------------------------------------------------------------

func _update_windows(current_stage: int, time: float, wake: float,
		rattle: float, reveal: float) -> void:
	var pulse := 0.5 + 0.5 * sin(time * 4.2)
	_amber.emission_energy_multiplier = 2.2 + reveal * (0.8 + pulse * 0.35)
	for window: Dictionary in _windows:
		var lit: MeshInstance3D = window["lit"]
		var tier: int = window["tier"]
		var order: int = window["order"]
		var on := false
		match current_stage:
			Stage.DORMANT:
				on = false
			Stage.CRYPT_OPEN:
				if tier == 0:
					on = time >= float(order) * 0.27 and wake >= float(order + 1) / 6.0
			Stage.SHUTTERS_RATTLE:
				if tier == 0:
					on = true
				else:
					var flicker := sin(time * 15.0 + float(order) * 2.3)
					on = rattle > 0.05 and flicker > -0.55
			Stage.REVEAL:
				on = true
		lit.visible = on


func _update_shutters(current_stage: int, time: float, rattle: float) -> void:
	for shutter: Dictionary in _shutters:
		var hinge: Node3D = shutter["node"]
		var sign: float = shutter["sign"]
		var phase: float = shutter["phase"]
		var open := 0.0
		if current_stage == Stage.SHUTTERS_RATTLE:
			open = rattle * (0.18 + 0.82 * (0.5 + 0.5 * sin(time * 6.5 + phase)))
		elif current_stage == Stage.REVEAL:
			open = 0.78 + 0.18 * sin(time * 3.2 + phase)
		hinge.rotation.y = -sign * open * 1.12


func _update_clock(current_stage: int, time: float) -> void:
	var angle := 0.0
	match current_stage:
		Stage.DORMANT:
			angle = 0.0
		Stage.CRYPT_OPEN:
			angle = time * 0.16
		Stage.SHUTTERS_RATTLE:
			angle = 0.45 + time * 0.22
		Stage.REVEAL:
			angle = 1.1 + time * 2.8
	_clock_hour.rotation.z = -angle * 0.11
	_clock_minute.rotation.z = -angle


func _update_bats(current_stage: int, time: float, rattle: float, reveal: float) -> void:
	for i in BAT_COUNT:
		var base := 0.35 + TAU * float(i) / float(BAT_COUNT)
		var angle := base
		var radius := 0.182
		var flap := 0.0
		var spread := 0.52
		if current_stage == Stage.SHUTTERS_RATTLE:
			angle += time * 0.72 * rattle
			radius = lerpf(0.182, 0.178, rattle)
			flap = sin(time * 10.0 + float(i) * 1.9) * 0.55 * rattle
			spread = 1.0
		elif current_stage == Stage.REVEAL:
			angle += 0.8 + time * 2.15
			flap = sin(time * 15.0 + float(i) * 2.1) * 0.72
			spread = 1.0
		var pos := Vector3(cos(angle) * radius,
			0.318 + sin(time * 3.0 + float(i) * 2.0) * 0.0025 * rattle,
			sin(angle) * radius)
		var yaw := Basis(Vector3.UP, -angle + PI * 0.5)
		_bat_bodies.multimesh.set_instance_transform(i,
			Transform3D(yaw * Basis.from_scale(Vector3(0.006, 0.005, 0.010)), pos))
		for side in 2:
			var sign := -1.0 if side == 0 else 1.0
			var wing_basis := yaw * Basis(Vector3.BACK, sign * (0.18 + flap)) * \
				Basis.from_scale(Vector3(sign * spread, 1.0, 1.0))
			_bat_wings.multimesh.set_instance_transform(i * 2 + side,
				Transform3D(wing_basis, pos))


func _update_ghost(time: float, reveal: float) -> void:
	_ghost_root.visible = reveal > 0.001
	var bob := sin(time * 1.9) * 0.0005 * reveal
	_ghost_root.position = Vector3(0.0, 0.2775 + GHOST_RISE * reveal + bob, 0.046)
	_ghost_root.rotation.y = 0.2 + time * 0.22
	var scale_factor := 0.62 + 0.38 * reveal
	_ghost_root.scale = Vector3.ONE * scale_factor
	_ghost_light.light_energy = reveal * 0.10


func _update_lights(current_stage: int, time: float, wake: float, reveal: float) -> void:
	var warmth := 0.0
	match current_stage:
		Stage.DORMANT:
			warmth = 0.0
		Stage.CRYPT_OPEN:
			warmth = wake * 0.075
		Stage.SHUTTERS_RATTLE:
			warmth = 0.11 + 0.015 * sin(time * 5.0)
		Stage.REVEAL:
			warmth = 0.16 + reveal * 0.05
	_warm_light.light_energy = warmth


# --- mesh utilities ---------------------------------------------------------

func _material(color: Color, metallic: float, roughness: float) -> StandardMaterial3D:
	var material := StandardMaterial3D.new()
	material.albedo_color = color
	material.metallic = metallic
	material.roughness = roughness
	material.cull_mode = BaseMaterial3D.CULL_DISABLED
	return material


func _part(parent: Node3D, mesh: Mesh, at: Transform3D, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = at
	view.material_override = material
	parent.add_child(view)
	return view


func _box(parent: Node3D, size: Vector3, at: Vector3, material: Material,
		basis := Basis.IDENTITY) -> MeshInstance3D:
	return _part(parent, _unit_box,
		Transform3D(basis * Basis.from_scale(size), at), material)


func _beam(parent: Node3D, a: Vector3, b: Vector3, radius: float, material: Material) -> MeshInstance3D:
	var delta := b - a
	var basis := _basis_along_y(delta) * Basis.from_scale(Vector3(radius * 2.0, delta.length(), radius * 2.0))
	return _part(parent, _unit_cylinder, Transform3D(basis, (a + b) * 0.5), material)


func _roof(centre: Vector3, half_width: float, half_depth: float,
		eave_y: float, ridge_y: float) -> void:
	var rise := ridge_y - eave_y
	var slope := sqrt(half_width * half_width + rise * rise)
	var angle := atan2(rise, half_width)
	for sign_value in [-1.0, 1.0]:
		var sign := float(sign_value)
		var roof_basis := Basis(Vector3.BACK, -sign * angle)
		_box(_static_root, Vector3(slope, 0.004, half_depth * 2.0),
			Vector3(centre.x + sign * half_width * 0.5, (eave_y + ridge_y) * 0.5, centre.z),
			_slate, roof_basis)
		for row in range(1, 7):
			var t := float(row) / 7.0
			_box(_static_root, Vector3(0.0016, 0.0015, half_depth * 2.0 - 0.004),
				Vector3(centre.x + sign * half_width * (1.0 - t),
					eave_y + rise * t + 0.0032, centre.z), _ridge)
	_beam(_static_root, Vector3(centre.x, ridge_y + 0.002, centre.z - half_depth),
		Vector3(centre.x, ridge_y + 0.002, centre.z + half_depth), 0.0035, _ridge)
	for zoff in [-half_depth, half_depth]:
		var z: float = centre.z + zoff
		_part(_static_root, _gable_prism(half_width * 2.0, rise, 0.004),
			Transform3D(Basis.IDENTITY, Vector3(centre.x, eave_y, z)), _plaster)
		for sx in [-1.0, 1.0]:
			_beam(_static_root, Vector3(centre.x + sx * half_width, eave_y, z),
				Vector3(centre.x, ridge_y, z), 0.0018, _timber)
		_beam(_static_root, Vector3(centre.x - half_width, eave_y, z),
			Vector3(centre.x + half_width, eave_y, z), 0.0018, _timber)


func _gable_prism(width: float, height: float, depth: float) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var a := Vector3(-width * 0.5, 0.0, depth * 0.5)
	var b := Vector3(width * 0.5, 0.0, depth * 0.5)
	var c := Vector3(0.0, height, depth * 0.5)
	var d := Vector3(-width * 0.5, 0.0, -depth * 0.5)
	var e := Vector3(width * 0.5, 0.0, -depth * 0.5)
	var f := Vector3(0.0, height, -depth * 0.5)
	_add_triangle(st, a, b, c, Vector3.BACK)
	_add_triangle(st, d, f, e, Vector3.FORWARD)
	_add_triangle(st, d, e, b, Vector3.DOWN)
	_add_triangle(st, d, b, a, Vector3.DOWN)
	_add_triangle(st, d, a, c, Vector3.LEFT)
	_add_triangle(st, d, c, f, Vector3.LEFT)
	_add_triangle(st, a, b, e, Vector3.RIGHT)
	_add_triangle(st, a, e, d, Vector3.RIGHT)
	_add_triangle(st, b, c, f, Vector3.RIGHT)
	_add_triangle(st, b, f, e, Vector3.RIGHT)
	return st.commit()


func _add_triangle(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, normal: Vector3) -> void:
	var vertices := [a, b, c]
	if (b - a).cross(c - a).dot(normal) > 0.0:
		vertices = [a, c, b]
	for vertex: Vector3 in vertices:
		st.set_normal(normal)
		st.add_vertex(vertex)


func _combine(parts: Array) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for part: Array in parts:
		var mesh: Mesh = part[0]
		var xf: Transform3D = part[1]
		for surface in mesh.get_surface_count():
			st.append_from(mesh, surface, xf)
	return st.commit()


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
			var v00 := Vector3(cos(a0) * p0.x, p0.y, sin(a0) * p0.x)
			var v01 := Vector3(cos(a1) * p0.x, p0.y, sin(a1) * p0.x)
			var v10 := Vector3(cos(a0) * p1.x, p1.y, sin(a0) * p1.x)
			var v11 := Vector3(cos(a1) * p1.x, p1.y, sin(a1) * p1.x)
			var n00 := Vector3(cos(a0) * nr, ny, sin(a0) * nr).normalized()
			var n01 := Vector3(cos(a1) * nr, ny, sin(a1) * nr).normalized()
			var n10 := Vector3(cos(a0) * nr, ny, sin(a0) * nr).normalized()
			var n11 := Vector3(cos(a1) * nr, ny, sin(a1) * nr).normalized()
			_lathe_vertex(st, v00, n00)
			_lathe_vertex(st, v11, n11)
			_lathe_vertex(st, v10, n10)
			_lathe_vertex(st, v00, n00)
			_lathe_vertex(st, v01, n01)
			_lathe_vertex(st, v11, n11)
	return st.commit()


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


static func _ease01(value: float) -> float:
	var x := clampf(value, 0.0, 1.0)
	return x * x * (3.0 - 2.0 * x)


static func _ratchet01(value: float, steps: int) -> float:
	var x := clampf(value, 0.0, 1.0)
	if x <= 0.0:
		return 0.0
	if x >= 1.0:
		return 1.0
	var scaled := x * float(steps)
	var index := floorf(scaled)
	var fraction := scaled - index
	var move := clampf(fraction / 0.42, 0.0, 1.0)
	move = move * move * (3.0 - 2.0 * move)
	return clampf((index + move) / float(steps), 0.0, 1.0)
