class_name Colossus
extends HeroToy
## Iron Colossus centrepiece: a riveted foundry automaton suspended in a
## crucible beneath the protective glass. The assembly is visual only and
## self-contained apart from the table's batching and mesh helpers.
##
## The face leans back 40 degrees toward the overhead camera. Static hardware
## is merged per material; the chest, head, shoulder plates and gears remain
## separate rigid assemblies so set_progress() can pose them deterministically.

const ToyArt = preload("res://scripts/table/_salvage_toy_art.gd")

const HEAD_TILT := deg_to_rad(40.0)
const HEAD_DORMANT_Y := 0.226
const REVEAL_LIFT := 0.030
const CRUCIBLE_RADIUS := 0.176
const GEAR_RADIUS := 0.045
const HANGER_ANGLES := [PI * 0.25, PI * 0.75, PI * 1.25, PI * 1.75]

var stage := 0
var stage_time := 0.0

var _static_root: Node3D
var _motion_root: Node3D
var _body_root: Node3D
var _head_pivot: Node3D
var _left_shoulder: Node3D
var _right_shoulder: Node3D
var _left_gear: Node3D
var _right_gear: Node3D
var _furnace_light: OmniLight3D
var _eye_light: OmniLight3D

var _iron: ShaderMaterial
var _brass: StandardMaterial3D
var _copper: StandardMaterial3D
var _patina: StandardMaterial3D
var _soot: StandardMaterial3D
var _cream: StandardMaterial3D
var _eye: StandardMaterial3D
var _fire: StandardMaterial3D
var _molten: StandardMaterial3D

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
	stage = 0
	stage_time = 0.0
	_make_materials()
	_make_unit_meshes()

	_static_root = Node3D.new()
	_static_root.name = "SuspendedFoundry"
	add_child(_static_root)
	_motion_root = Node3D.new()
	_motion_root.name = "MechanicalMotion"
	add_child(_motion_root)

	_build_crucible()
	_build_suspension()
	_build_gears()
	_build_body()
	_build_head()
	_build_shoulders()

	# The suspension, crucible and pour spout never move. Everything that
	# changes pose or lamp intensity is deliberately outside this batch.
	Batcher.merge_static(_static_root, [
		_iron, _brass, _copper, _patina, _soot, _cream, _molten])
	set_progress(0, 0.0)


func set_progress(p_stage: int, elapsed_since_event: float) -> void:
	if not _built:
		return
	stage = clampi(p_stage, 0, 3)
	stage_time = maxf(0.0, elapsed_since_event)

	var stoke := 0.0
	var frame := 0.0
	var reveal := 0.0
	match stage:
		1:
			stoke = _ratchet01(stage_time / 1.25, 5)
		2:
			stoke = 1.0
			frame = _ratchet01(stage_time / 1.5, 6)
		3:
			stoke = 1.0
			frame = 1.0
			reveal = _ratchet01(stage_time / 2.1, 8)

	_body_root.position.y = REVEAL_LIFT * reveal
	_head_pivot.rotation = Vector3(
		HEAD_TILT,
		sin(stage_time * 1.35) * 0.15 * reveal,
		0.0)

	var shoulder_open := 1.0 - frame
	_left_shoulder.rotation.y = -0.95 * shoulder_open
	_right_shoulder.rotation.y = 0.95 * shoulder_open
	_left_shoulder.rotation.z = -0.07 * shoulder_open
	_right_shoulder.rotation.z = 0.07 * shoulder_open

	var gear_turn := 0.0
	if stage == 2:
		gear_turn = TAU * 1.25 * frame + maxf(0.0, stage_time - 1.5) * 0.35
	elif stage == 3:
		gear_turn = TAU * 1.25 + stage_time * 1.9
	_left_gear.rotation.y = gear_turn
	_right_gear.rotation.y = -gear_turn

	_update_lamps(stoke, frame, reveal)


# --- construction -----------------------------------------------------------

func _make_materials() -> void:
	_iron = ShaderMaterial.new()
	_iron.shader = Shader.new()
	_iron.shader.code = """
shader_type spatial;
render_mode cull_disabled;
varying vec3 cabinet_pos;
varying vec3 cabinet_normal;
float grain(vec3 p) {
	p = fract(p * 0.1031);
	p += dot(p, p.yzx + 33.33);
	return fract((p.x + p.y) * p.z);
}
float casting(vec3 p) {
	vec3 i = floor(p);
	vec3 f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(grain(i), grain(i + vec3(1,0,0)), f.x),
		mix(grain(i + vec3(0,1,0)), grain(i + vec3(1,1,0)), f.x), f.y),
		mix(mix(grain(i + vec3(0,0,1)), grain(i + vec3(1,0,1)), f.x),
		mix(grain(i + vec3(0,1,1)), grain(i + vec3(1,1,1)), f.x), f.y), f.z);
}
void vertex() {
	cabinet_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	cabinet_normal = normalize(MODEL_NORMAL_MATRIX * NORMAL);
}
void fragment() {
	float mottling = casting(cabinet_pos * 79.0) * 0.68 + casting(cabinet_pos * 233.0) * 0.32;
	float rim = pow(1.0 - abs(dot(normalize(NORMAL), normalize(VIEW))), 3.0);
	vec3 iron = mix(vec3(0.043, 0.038, 0.032), vec3(0.135, 0.105, 0.070), mottling);
	iron += vec3(0.055, 0.030, 0.010) * rim * 0.35;
	ALBEDO = iron;
	METALLIC = 0.74;
	ROUGHNESS = 0.59 + mottling * 0.12;
}
"""
	_brass = _material(Color(0.55, 0.32, 0.095), 0.92, 0.29)
	_brass.clearcoat_enabled = true
	_brass.clearcoat = 0.22
	_copper = _material(Color(0.49, 0.205, 0.082), 0.84, 0.35)
	_patina = _material(Color(0.035, 0.225, 0.190), 0.42, 0.64)
	_soot = _material(Color(0.008, 0.009, 0.008), 0.24, 0.82)
	_cream = _material(Color(0.72, 0.61, 0.42), 0.08, 0.50)

	_eye = _material(Color(0.12, 0.045, 0.012), 0.10, 0.18)
	_eye.emission_enabled = true
	_eye.emission = Color(1.0, 0.30, 0.025)
	_eye.emission_energy_multiplier = 0.0
	_fire = _material(Color(0.24, 0.038, 0.004), 0.12, 0.38)
	_fire.emission_enabled = true
	_fire.emission = Color(1.0, 0.205, 0.008)
	_fire.emission_energy_multiplier = 0.0
	_molten = _material(Color(0.30, 0.052, 0.005), 0.18, 0.26)
	_molten.emission_enabled = true
	_molten.emission = Color(1.0, 0.32, 0.012)
	_molten.emission_energy_multiplier = 0.0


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


func _build_crucible() -> void:
	# The central spindle is the only part allowed to meet the dome. Its
	# radius is below the 20 mm stem limit in HeroToy's contract.
	_part(_static_root, _unit_cylinder,
		Transform3D(Basis.from_scale(Vector3(0.034, 0.049, 0.034)), Vector3(0.0, 0.190, 0.0)), _iron)
	for y in [0.171, 0.205]:
		_part(_static_root, _unit_cylinder,
			Transform3D(Basis.from_scale(Vector3(0.041, 0.006, 0.041)), Vector3(0.0, y, 0.0)), _brass)

	var bowl_profile: Array[Vector2] = [
		Vector2(0.020, 0.176), Vector2(0.112, 0.176), Vector2(0.142, 0.182),
		Vector2(0.161, 0.194), Vector2(0.171, 0.207), Vector2(0.166, 0.214),
		Vector2(0.144, 0.214), Vector2(0.133, 0.204), Vector2(0.112, 0.196),
		Vector2(0.020, 0.196)]
	_part(_static_root, _lathe(bowl_profile, 48), Transform3D.IDENTITY, _iron)
	_add_torus(_static_root, 0.161, CRUCIBLE_RADIUS, Vector3(0.0, 0.211, 0.0), _copper)
	_add_torus(_static_root, 0.115, 0.137, Vector3(0.0, 0.201, 0.0), _molten)

	for i in 12:
		var a := TAU * float(i) / 12.0
		var radial := Vector3(cos(a), 0.0, sin(a))
		var lower := radial * 0.148 + Vector3(0.0, 0.184, 0.0)
		var upper := radial * 0.166 + Vector3(0.0, 0.209, 0.0)
		_beam(_static_root, lower, upper, 0.0024, _copper)
		var rivet := radial * 0.169 + Vector3(0.0, 0.213, 0.0)
		_part(_static_root, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3.ONE * 0.0050), rivet), _brass)

	_build_pour_spout()


func _build_pour_spout() -> void:
	# The spout stays inside the 200 mm radial envelope, including its lip.
	var slope := Basis.from_euler(Vector3(0.0, 0.0, -0.12))
	var centre := Vector3(0.173, 0.198, 0.0)
	_part(_static_root, _unit_box,
		Transform3D(slope * Basis.from_scale(Vector3(0.042, 0.006, 0.024)), centre), _soot)
	for z in [-0.014, 0.014]:
		_part(_static_root, _unit_box,
			Transform3D(slope * Basis.from_scale(Vector3(0.044, 0.010, 0.004)),
				centre + Vector3(0.0, 0.004, z)), _copper)
	_part(_static_root, _unit_box,
		Transform3D(slope * Basis.from_scale(Vector3(0.004, 0.014, 0.030)),
			Vector3(0.194, 0.194, 0.0)), _brass)


func _build_suspension() -> void:
	for angle in HANGER_ANGLES:
		var radial := Vector3(cos(angle), 0.0, sin(angle))
		var bottom := radial * 0.158 + Vector3(0.0, 0.240, 0.0)
		var top := radial * 0.145 + Vector3(0.0, 0.329, 0.0)
		_ibeam(_static_root, bottom, top, 0.014, 0.008, _iron)

		# Alternating chain links make the load path legible in close-up.
		for i in 3:
			var link := TorusMesh.new()
			link.inner_radius = 0.0032
			link.outer_radius = 0.0056
			link.rings = 14
			link.ring_segments = 5
			var link_basis := Basis(Vector3.UP, angle)
			if i % 2 == 1:
				link_basis = link_basis * Basis(Vector3.RIGHT, PI * 0.5)
			var at := radial * 0.158 + Vector3(0.0, 0.218 + float(i) * 0.008, 0.0)
			_part(_static_root, link, Transform3D(link_basis, at), _copper)

		var plate_basis := Basis(Vector3.UP, -angle)
		var plate := Vector3(0.0, 0.3315, 0.0) + radial * 0.145
		_part(_static_root, _unit_box,
			Transform3D(plate_basis * Basis.from_scale(Vector3(0.030, 0.003, 0.022)), plate), _brass)
		for sx in [-1.0, 1.0]:
			for sz in [-1.0, 1.0]:
				var bolt := plate + plate_basis * Vector3(sx * 0.010, 0.0022, sz * 0.0065)
				_part(_static_root, _unit_sphere,
					Transform3D(Basis.from_scale(Vector3.ONE * 0.0028), bolt), _patina)


func _build_gears() -> void:
	for sign in [-1.0, 1.0]:
		var centre := Vector3(sign * 0.132, 0.229, 0.012)
		_part(_static_root, _unit_cylinder,
			Transform3D(Basis.from_scale(Vector3(0.016, 0.020, 0.016)),
				centre - Vector3(0.0, 0.010, 0.0)), _iron)
		_add_torus(_static_root, 0.008, 0.012,
			centre - Vector3(0.0, 0.017, 0.0), _copper)

		var gear := Node3D.new()
		gear.name = "LeftLiftGear" if sign < 0.0 else "RightLiftGear"
		gear.position = centre
		_motion_root.add_child(gear)
		_part(gear, _gear_mesh(), Transform3D.IDENTITY, _brass)
		if sign < 0.0:
			_left_gear = gear
		else:
			_right_gear = gear

	# Twin lift columns read as the gear drive behind the automaton.
	for x in [-0.052, 0.052]:
		_part(_static_root, _unit_cylinder,
			Transform3D(Basis.from_scale(Vector3(0.010, 0.052, 0.010)),
				Vector3(x, 0.222, 0.060)), _copper)
		for i in 7:
			_part(_static_root, _unit_box,
				Transform3D(Basis.from_scale(Vector3(0.016, 0.003, 0.012)),
					Vector3(x, 0.201 + float(i) * 0.006, 0.060)), _brass)


func _build_body() -> void:
	_body_root = Node3D.new()
	_body_root.name = "LiftAssembly"
	_motion_root.add_child(_body_root)
	var chest := Node3D.new()
	chest.name = "RibbedChest"
	_body_root.add_child(chest)

	var chest_profile: Array[Vector2] = [
		Vector2(0.0, -0.034), Vector2(0.052, -0.034), Vector2(0.074, -0.026),
		Vector2(0.086, -0.005), Vector2(0.086, 0.015), Vector2(0.074, 0.031),
		Vector2(0.052, 0.036), Vector2(0.0, 0.036)]
	var chest_basis := Basis.from_scale(Vector3(1.0, 1.0, 0.72))
	_part(chest, _lathe(chest_profile, 44),
		Transform3D(chest_basis, Vector3(0.0, 0.218, 0.018)), _iron)
	for y in [-0.023, -0.008, 0.008, 0.024]:
		var rib := TorusMesh.new()
		rib.inner_radius = 0.080
		rib.outer_radius = 0.087
		rib.rings = 36
		rib.ring_segments = 6
		_part(chest, rib,
			Transform3D(chest_basis, Vector3(0.0, 0.218 + y, 0.018)), _copper)
	_add_torus(chest, 0.054, 0.066, Vector3(0.0, 0.250, 0.018), _brass)

	for x in [-0.066, 0.066]:
		_part(chest, _unit_box,
			Transform3D(Basis.from_scale(Vector3(0.008, 0.052, 0.008)),
				Vector3(x, 0.222, -0.031)), _copper)

	_build_furnace(chest)

	# A small enamel maker's plate gives the chest a crisp art-deco accent.
	_part(chest, _unit_box,
		Transform3D(Basis.from_scale(Vector3(0.036, 0.013, 0.004)),
			Vector3(0.0, 0.247, -0.043)), _copper)
	_part(chest, _unit_box,
		Transform3D(Basis.from_scale(Vector3(0.029, 0.008, 0.0045)),
			Vector3(0.0, 0.247, -0.046)), _cream)

	Batcher.merge_static(chest, [
		_iron, _brass, _copper, _patina, _soot, _cream, _fire])


func _build_furnace(chest: Node3D) -> void:
	var frame := Node3D.new()
	frame.name = "FurnaceGrate"
	frame.position = Vector3(0.0, 0.242, 0.062)
	frame.rotation.x = deg_to_rad(55.0)
	chest.add_child(frame)

	_part(frame, _unit_box,
		Transform3D(Basis.from_scale(Vector3(0.080, 0.046, 0.006)), Vector3.ZERO), _soot)
	for x in [-0.043, 0.043]:
		_part(frame, _unit_box,
			Transform3D(Basis.from_scale(Vector3(0.007, 0.052, 0.008)),
				Vector3(x, 0.0, -0.002)), _brass)
	for y in [-0.025, 0.025]:
		_part(frame, _unit_box,
			Transform3D(Basis.from_scale(Vector3(0.090, 0.007, 0.008)),
				Vector3(0.0, y, -0.002)), _copper)
	for i in 7:
		var x := -0.033 + float(i) * 0.011
		_part(frame, _unit_box,
			Transform3D(Basis.from_scale(Vector3(0.0042, 0.038, 0.005)),
				Vector3(x, 0.0, -0.006)), _fire)
	for y in [-0.012, 0.0, 0.012]:
		_part(frame, _unit_box,
			Transform3D(Basis.from_scale(Vector3(0.074, 0.0032, 0.005)),
				Vector3(0.0, y, -0.0065)), _fire)

	_furnace_light = OmniLight3D.new()
	_furnace_light.name = "FurnaceGlow"
	_furnace_light.position = Vector3(0.0, 0.262, 0.075)
	_furnace_light.light_color = Color(1.0, 0.24, 0.025)
	_furnace_light.omni_range = 0.16
	_furnace_light.omni_attenuation = 1.5
	_furnace_light.light_energy = 0.0
	_furnace_light.shadow_enabled = false
	_body_root.add_child(_furnace_light)


func _build_head() -> void:
	_head_pivot = Node3D.new()
	_head_pivot.name = "TurningHead"
	_head_pivot.position = Vector3(0.0, HEAD_DORMANT_Y, 0.0)
	_head_pivot.rotation.x = HEAD_TILT
	_body_root.add_child(_head_pivot)

	var shell_profile: Array[Vector2] = [
		Vector2(0.0, -0.034), Vector2(0.040, -0.034), Vector2(0.054, -0.026),
		Vector2(0.058, -0.010), Vector2(0.058, 0.012), Vector2(0.052, 0.030),
		Vector2(0.038, 0.044), Vector2(0.020, 0.050), Vector2(0.0, 0.052)]
	_part(_head_pivot, _lathe(shell_profile, 52), Transform3D.IDENTITY, _iron)
	_add_torus(_head_pivot, 0.055, 0.062, Vector3(0.0, -0.006, 0.0), _copper)
	_add_torus(_head_pivot, 0.047, 0.054, Vector3(0.0, 0.029, 0.0), _brass)
	_part(_head_pivot, _unit_cylinder,
		Transform3D(Basis.from_scale(Vector3(0.026, 0.010, 0.026)),
			Vector3(0.0, 0.052, 0.0)), _copper)

	for sign in [-1.0, 1.0]:
		var ear_basis := _basis_along_y(Vector3(sign, 0.0, 0.0))
		_part(_head_pivot, _unit_cylinder,
			Transform3D(ear_basis * Basis.from_scale(Vector3(0.030, 0.012, 0.030)),
				Vector3(sign * 0.061, -0.005, 0.004)), _copper)
		_part(_head_pivot, _unit_cylinder,
			Transform3D(ear_basis * Basis.from_scale(Vector3(0.018, 0.014, 0.018)),
				Vector3(sign * 0.065, -0.005, 0.004)), _brass)
		_build_eye(sign)

	_build_mouth()
	_build_head_rivets()

	_eye_light = OmniLight3D.new()
	_eye_light.name = "EyeGlow"
	_eye_light.position = Vector3(0.0, 0.042, -0.052)
	_eye_light.light_color = Color(1.0, 0.46, 0.12)
	_eye_light.omni_range = 0.13
	_eye_light.omni_attenuation = 1.6
	_eye_light.light_energy = 0.0
	_eye_light.shadow_enabled = false
	_head_pivot.add_child(_eye_light)

	# The head turns as one rigid piece; only its lamps remain independent.
	Batcher.merge_static(_head_pivot, [
		_iron, _brass, _copper, _patina, _soot, _cream, _eye])


func _build_eye(sign: float) -> void:
	var centre := Vector3(sign * 0.026, 0.006, -0.060)
	var face_basis := Basis(Vector3.RIGHT, Vector3.FORWARD, Vector3.UP)
	var bezel := TorusMesh.new()
	bezel.inner_radius = 0.0175
	bezel.outer_radius = 0.0225
	bezel.rings = 36
	bezel.ring_segments = 7
	_part(_head_pivot, bezel, Transform3D(face_basis, centre), _brass)

	var inner := TorusMesh.new()
	inner.inner_radius = 0.0140
	inner.outer_radius = 0.0172
	inner.rings = 30
	inner.ring_segments = 6
	_part(_head_pivot, inner,
		Transform3D(face_basis, centre + Vector3(0.0, 0.0, -0.0015)), _soot)
	var lens_basis := face_basis * Basis.from_scale(Vector3(0.031, 0.011, 0.031))
	_part(_head_pivot, _unit_sphere,
		Transform3D(lens_basis, centre + Vector3(0.0, 0.0, -0.0035)), _eye)

	for i in 8:
		var a := TAU * float(i) / 8.0
		var rivet := centre + Vector3(cos(a) * 0.021, sin(a) * 0.021, -0.001)
		_part(_head_pivot, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3.ONE * 0.0028), rivet), _copper)


func _build_mouth() -> void:
	var mouth := Node3D.new()
	mouth.name = "VentMouth"
	mouth.position = Vector3(0.0, -0.027, -0.055)
	_head_pivot.add_child(mouth)
	_part(mouth, _unit_box,
		Transform3D(Basis.from_scale(Vector3(0.043, 0.015, 0.005)), Vector3.ZERO), _soot)
	for x in [-0.024, 0.024]:
		_part(mouth, _unit_box,
			Transform3D(Basis.from_scale(Vector3(0.005, 0.019, 0.006)),
				Vector3(x, 0.0, -0.001)), _brass)
	for y in [-0.009, 0.009]:
		_part(mouth, _unit_box,
			Transform3D(Basis.from_scale(Vector3(0.051, 0.004, 0.006)),
				Vector3(0.0, y, -0.001)), _copper)
	for i in 5:
		var x := -0.016 + float(i) * 0.008
		_part(mouth, _unit_box,
			Transform3D(Basis.from_scale(Vector3(0.003, 0.014, 0.006)),
				Vector3(x, 0.0, -0.003)), _brass)
	_part(mouth, _unit_box,
		Transform3D(Basis.from_scale(Vector3(0.006, 0.031, 0.005)),
			Vector3(0.0, 0.023, 0.004)), _copper)


func _build_head_rivets() -> void:
	var rivet_mesh := SphereMesh.new()
	rivet_mesh.radius = 0.5
	rivet_mesh.height = 1.0
	rivet_mesh.radial_segments = 8
	rivet_mesh.rings = 4
	var positions: Array[Vector3] = []
	for i in 18:
		var a := TAU * float(i) / 18.0
		positions.append(Vector3(cos(a) * 0.060, -0.004, sin(a) * 0.060))
	for i in 10:
		var a := TAU * float(i) / 10.0
		positions.append(Vector3(cos(a) * 0.045, 0.037, sin(a) * 0.045))
	for i in 7:
		var x := -0.030 + float(i) * 0.010
		var z := -sqrt(maxf(0.0, 0.052 * 0.052 - x * x))
		positions.append(Vector3(x, 0.030, z - 0.001))

	var rivets := MultiMesh.new()
	rivets.transform_format = MultiMesh.TRANSFORM_3D
	rivets.mesh = rivet_mesh
	rivets.instance_count = positions.size()
	for i in positions.size():
		rivets.set_instance_transform(i,
			Transform3D(Basis.from_scale(Vector3.ONE * 0.0046), positions[i]))
	var view := MultiMeshInstance3D.new()
	view.name = "CrownRivets"
	view.multimesh = rivets
	view.material_override = _copper
	_head_pivot.add_child(view)


func _build_shoulders() -> void:
	_left_shoulder = _build_shoulder(-1.0, "LeftShoulder")
	_right_shoulder = _build_shoulder(1.0, "RightShoulder")


func _build_shoulder(sign: float, node_name: String) -> Node3D:
	var pivot := Node3D.new()
	pivot.name = node_name
	pivot.position = Vector3(sign * 0.064, 0.239, 0.005)
	# Shoulders ride the same lift as the chest and head.
	_body_root.add_child(pivot)

	var outline := PackedVector2Array([
		Vector2(0.000, -0.019), Vector2(0.018, -0.024), Vector2(0.044, -0.019),
		Vector2(0.060, -0.007), Vector2(0.057, 0.014), Vector2(0.033, 0.024),
		Vector2(0.009, 0.019)])
	for i in outline.size():
		outline[i].x *= sign
	_part(pivot, MeshKit.extrude(outline, 0.004, -0.004), Transform3D.IDENTITY, _iron)

	var trim := PackedVector2Array([
		Vector2(0.042, -0.017), Vector2(0.060, -0.007), Vector2(0.057, 0.014),
		Vector2(0.043, 0.017)])
	for i in trim.size():
		trim[i].x *= sign
	_part(pivot, MeshKit.extrude(trim, 0.0015, 0.0040), Transform3D.IDENTITY, _copper)

	var enamel := PackedVector2Array([
		Vector2(0.014, -0.010), Vector2(0.038, -0.010), Vector2(0.033, 0.010),
		Vector2(0.014, 0.010)])
	for i in enamel.size():
		enamel[i].x *= sign
	_part(pivot, MeshKit.extrude(enamel, 0.0012, 0.0040), Transform3D.IDENTITY, _cream)

	for point: Vector2 in [Vector2(0.010, -0.014), Vector2(0.010, 0.014),
			Vector2(0.035, -0.015), Vector2(0.035, 0.015), Vector2(0.052, 0.0)]:
		var at := Vector3(point.x * sign, 0.0058, point.y)
		_part(pivot, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3.ONE * 0.0042), at), _copper)

	Batcher.merge_static(pivot, [_iron, _copper, _cream])
	return pivot


# --- animation --------------------------------------------------------------

func _update_lamps(stoke: float, frame: float, reveal: float) -> void:
	var fire_level := 0.0
	var molten_level := 0.0
	var eye_level := 0.0
	var flicker := 0.82 + 0.12 * sin(stage_time * 13.1) + 0.06 * sin(stage_time * 23.7)
	match stage:
		0:
			fire_level = 0.0
			molten_level = 0.0
			eye_level = 0.0
		1:
			fire_level = (0.25 + 1.25 * stoke) * flicker
			molten_level = 0.20 + 1.05 * stoke * (0.90 + 0.10 * sin(stage_time * 4.3))
			eye_level = 0.0
		2:
			fire_level = 1.65 + 0.20 * frame + 0.18 * flicker
			molten_level = 1.35 + 0.20 * frame
			var ignition := 0.5 + 0.5 * sin(stage_time * 16.0)
			eye_level = frame * (0.22 + 0.20 * ignition)
		3:
			fire_level = 2.35 + 0.55 * reveal + 0.22 * flicker
			molten_level = 2.10 + 0.35 * reveal
			eye_level = 0.65 + 2.65 * reveal + 0.22 * sin(stage_time * 5.2)

	_fire.emission_energy_multiplier = fire_level
	_molten.emission_energy_multiplier = molten_level
	_eye.emission_energy_multiplier = eye_level
	_eye.emission = Color(1.0, lerpf(0.30, 0.76, reveal), lerpf(0.025, 0.38, reveal))
	_furnace_light.light_energy = fire_level * 0.045
	_eye_light.light_energy = eye_level * 0.055


# --- mesh utilities ---------------------------------------------------------

func _material(color: Color, metallic: float, roughness: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = roughness
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


func _part(parent: Node3D, mesh: Mesh, at: Transform3D, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = at
	view.material_override = material
	parent.add_child(view)
	return view


func _beam(parent: Node3D, a: Vector3, b: Vector3, radius: float, material: Material) -> MeshInstance3D:
	var d := b - a
	var basis := _basis_along_y(d) * Basis.from_scale(Vector3(radius * 2.0, d.length(), radius * 2.0))
	return _part(parent, _unit_cylinder, Transform3D(basis, (a + b) * 0.5), material)


func _ibeam(parent: Node3D, a: Vector3, b: Vector3, width: float, depth: float, material: Material) -> void:
	var d := b - a
	var basis := _basis_along_y(d)
	var centre := (a + b) * 0.5
	for offset in [-depth * 0.5, depth * 0.5]:
		var flange := Transform3D(
			basis * Basis.from_scale(Vector3(width, d.length(), 0.0026)),
			centre + basis.z * offset)
		_part(parent, _unit_box, flange, material)
	var web := Transform3D(
		basis * Basis.from_scale(Vector3(0.0032, d.length(), depth)),
		centre)
	_part(parent, _unit_box, web, material)


func _add_torus(parent: Node3D, inner_radius: float, outer_radius: float,
		at: Vector3, material: Material) -> void:
	var ring := TorusMesh.new()
	ring.inner_radius = inner_radius
	ring.outer_radius = outer_radius
	ring.rings = 40
	ring.ring_segments = 7
	_part(parent, ring, Transform3D(Basis.IDENTITY, at), material)


func _gear_mesh() -> ArrayMesh:
	var parts: Array = []
	var ring_profile: Array[Vector2] = [
		Vector2(0.026, -0.004), Vector2(0.043, -0.004), Vector2(0.043, 0.004),
		Vector2(0.026, 0.004), Vector2(0.026, -0.004)]
	parts.append([_lathe(ring_profile, 40), Transform3D.IDENTITY])
	for i in 18:
		var a := TAU * float(i) / 18.0
		var basis := Basis(Vector3.UP, -a) * Basis.from_scale(Vector3(0.010, 0.008, 0.0065))
		parts.append([_unit_box, Transform3D(basis, Vector3(cos(a) * 0.044, 0.0, sin(a) * 0.044))])
	for i in 6:
		var a := TAU * float(i) / 6.0
		var basis := Basis(Vector3.UP, -a) * Basis.from_scale(Vector3(0.032, 0.006, 0.005))
		parts.append([_unit_box, Transform3D(basis, Vector3(cos(a) * 0.017, 0.0, sin(a) * 0.017))])
	parts.append(ToyArt.cylinder_part(0.011, 0.013, Vector3.ZERO, Vector3.UP, 16))
	return ToyArt.mesh_from_parts(parts)


func _basis_along_y(direction: Vector3) -> Basis:
	var y := direction.normalized()
	if y.length() < 0.001:
		y = Vector3.UP
	var reference := Vector3.FORWARD
	if absf(y.dot(reference)) > 0.88:
		reference = Vector3.RIGHT
	var x := y.cross(reference).normalized()
	var z := x.cross(y).normalized()
	return Basis(x, y, z)


func _lathe(profile: Array[Vector2], segments: int) -> ArrayMesh:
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


func _lathe_point(p: Vector2, angle: float) -> Vector3:
	return Vector3(cos(angle) * p.x, p.y, sin(angle) * p.x)


func _lathe_normal(angle: float, radial: float, up: float) -> Vector3:
	return Vector3(cos(angle) * radial, up, sin(angle) * radial).normalized()


func _lathe_vertex(st: SurfaceTool, p: Vector3, normal: Vector3) -> void:
	st.set_normal(normal)
	st.set_uv(Vector2(p.x + p.z, p.y))
	st.add_vertex(p)


func _ratchet01(x: float, steps: int) -> float:
	x = clampf(x, 0.0, 1.0)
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
