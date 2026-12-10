class_name JaguarTemple
extends HeroToy
## Temple of the Jade Jaguar centrepiece: a stepped limestone shrine on a
## rock pinnacle, circled by a suspended sun calendar. The assembly is visual
## only. Its narrow stem is the only part below the ball-clearance plane; the
## calendar and its four rods hang from the glass around the pyramid.
##
## build() constructs the toy once. set_progress() derives every pose and lamp
## from the supplied stage and time, so stage 0 at time zero is a full reset.

enum Stage { DORMANT, GLYPHS, AWAKE, REVEAL }

const FACE_TILT := deg_to_rad(45.0)
const RING_Y := 0.181
const RING_INNER := 0.120
const RING_OUTER := 0.150
const RING_ROD_RADIUS := 0.146
const GLYPH_COUNT := 20
const BASE_Y := 0.194
const TOP_Y := 0.262
const IDOL_ORIGIN := Vector3(0.0, 0.262, -0.014)
const IDOL_LIFT := 0.032
const BRAZIER_RADIUS := 0.076

const LIMESTONE_SHADER := """
shader_type spatial;
render_mode cull_disabled;

uniform vec4 base_color : source_color = vec4(0.42, 0.40, 0.34, 1.0);
varying vec3 cabinet_pos;
varying vec3 cabinet_normal;

float grain(vec3 cell) {
	cell = fract(cell * 0.1031);
	cell += dot(cell, cell.yzx + 33.33);
	return fract((cell.x + cell.y) * cell.z);
}

float casting(vec3 p) {
	vec3 i = floor(p), f = fract(p);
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
	float broad = casting(cabinet_pos * 41.0);
	float fine = casting(cabinet_pos * 193.0);
	float weather = broad * 0.72 + fine * 0.28;
	float course = abs(fract(cabinet_pos.y / 0.014 + 0.5) - 0.5);
	float joint = 1.0 - smoothstep(0.0, 0.16, course);
	float upward = smoothstep(0.20, 0.86, cabinet_normal.y);
	float moss_noise = smoothstep(0.58, 0.82, casting(cabinet_pos * 31.0) + upward * 0.12);
	float moss = clamp(moss_noise * (upward * 0.75 + joint * 0.90) + joint * 0.12, 0.0, 0.88);
	vec3 stone = mix(base_color.rgb * 0.58, base_color.rgb * 1.16, smoothstep(0.18, 0.82, weather));
	stone *= 1.0 - joint * 0.24;
	ALBEDO = mix(stone, vec3(0.16, 0.24, 0.10), moss);
	ROUGHNESS = 0.85 + weather * 0.09;
	METALLIC = 0.0;
}
"""

var _built := false
var _static_root: Node3D
var _motion_root: Node3D
var _calendar_rotor: Node3D
var _door_left: Node3D
var _door_right: Node3D
var _idol_lift: Node3D
var _lit_glyphs: MultiMesh
var _flames: MultiMesh
var _brazier_light: OmniLight3D
var _reveal_light: OmniLight3D

var _limestone: ShaderMaterial
var _riser: ShaderMaterial
var _dark: StandardMaterial3D
var _bronze: StandardMaterial3D
var _gold: StandardMaterial3D
var _jade: StandardMaterial3D
var _terracotta: StandardMaterial3D
var _glyph_lamp: StandardMaterial3D
var _eye_lamp: StandardMaterial3D
var _flame: StandardMaterial3D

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
	_make_unit_meshes()

	_static_root = Node3D.new()
	_static_root.name = "TempleStatic"
	add_child(_static_root)
	_motion_root = Node3D.new()
	_motion_root.name = "TempleMotion"
	add_child(_motion_root)

	_build_pinnacle()
	_build_pyramid()
	_build_shrine()
	_build_suspension_and_calendar()
	_build_braziers()
	_build_idol()

	Batcher.merge_static(_static_root, [
		_limestone, _riser, _dark, _bronze, _gold, _jade, _terracotta])
	set_progress(Stage.DORMANT, 0.0)


func set_progress(p_stage: int, elapsed_since_event: float) -> void:
	if not _built:
		return
	var next_stage := clampi(p_stage, Stage.DORMANT, Stage.REVEAL)
	var time := maxf(0.0, elapsed_since_event)
	var glyphs := 0.0
	var awake := 0.0
	var reveal := 0.0
	match next_stage:
		Stage.GLYPHS:
			glyphs = _ratchet01(time / 1.5, 6)
		Stage.AWAKE:
			glyphs = 1.0
			awake = _smooth01(time / 1.4)
		Stage.REVEAL:
			glyphs = 1.0
			awake = 1.0
			reveal = _ratchet01(time / 2.2, 8)

	var quarter_turn := PI * 0.5
	var ring_angle := quarter_turn * glyphs
	if next_stage == Stage.REVEAL:
		ring_angle += time * 0.42
	_calendar_rotor.rotation.y = ring_angle

	var lamp_count := 0
	if next_stage == Stage.GLYPHS:
		lamp_count = int(floor(clampf(time / 1.5, 0.0, 1.0) * float(GLYPH_COUNT)))
	elif next_stage >= Stage.AWAKE:
		lamp_count = GLYPH_COUNT
	_lit_glyphs.visible_instance_count = lamp_count
	_glyph_lamp.emission_energy_multiplier = 0.06 + 1.94 * float(lamp_count > 0)

	var door_slide := awake * 0.017
	_door_left.position.x = -0.0095 - door_slide
	_door_right.position.x = 0.0095 + door_slide

	_idol_lift.position = IDOL_ORIGIN + Vector3.UP * IDOL_LIFT * reveal
	_idol_lift.rotation.y = time * 0.30 * reveal
	var eye_energy := 0.0
	if next_stage == Stage.AWAKE:
		eye_energy = 2.4 * _smooth01((time - 0.35) / 0.8)
	elif next_stage == Stage.REVEAL:
		eye_energy = 3.2 + 0.45 * sin(time * 3.1)
	_eye_lamp.emission_energy_multiplier = eye_energy

	var fire := 0.0
	if next_stage == Stage.AWAKE:
		fire = _smooth01(time / 0.8)
	elif next_stage == Stage.REVEAL:
		fire = 1.0
	_flames.visible_instance_count = 4 if fire > 0.0 else 0
	_flame.emission_energy_multiplier = fire * (2.2 + 0.35 * sin(time * 8.3))
	_update_flames(time)
	_brazier_light.light_energy = fire * (0.16 + 0.025 * sin(time * 7.7))

	var gold_energy := 0.0
	if next_stage == Stage.REVEAL:
		gold_energy = 0.42 + 0.20 * sin(time * 2.5)
	_gold.emission_energy_multiplier = gold_energy
	_reveal_light.light_energy = reveal * (0.12 + 0.04 * sin(time * 2.5))
	_reveal_light.light_color = Color(1.0, 0.72 + 0.05 * sin(time * 2.5), 0.28)


# --- construction -----------------------------------------------------------

func _make_materials() -> void:
	_limestone = _limestone_material(Color(0.42, 0.40, 0.34))
	_riser = _limestone_material(Color(0.29, 0.28, 0.24))
	_dark = _material(Color(0.12, 0.12, 0.11), 0.03, 0.90)
	_bronze = _material(Color(0.34, 0.17, 0.055), 0.78, 0.36)
	_gold = _material(Color(0.76, 0.47, 0.12), 0.84, 0.25)
	_gold.emission_enabled = true
	_gold.emission = Color(1.0, 0.66, 0.18)
	_gold.emission_energy_multiplier = 0.0
	_jade = _material(Color(0.05, 0.38, 0.24), 0.16, 0.24)
	_jade.clearcoat_enabled = true
	_jade.clearcoat = 0.65
	_terracotta = _material(Color(0.44, 0.105, 0.055), 0.04, 0.70)
	_glyph_lamp = _material(Color(0.018, 0.16, 0.09), 0.08, 0.20)
	_glyph_lamp.emission_enabled = true
	_glyph_lamp.emission = Color(0.08, 1.0, 0.52)
	_glyph_lamp.emission_energy_multiplier = 0.06
	_eye_lamp = _material(Color(0.04, 0.30, 0.13), 0.0, 0.14)
	_eye_lamp.emission_enabled = true
	_eye_lamp.emission = Color(0.72, 1.0, 0.88)
	_eye_lamp.emission_energy_multiplier = 0.0
	_flame = _material(Color(0.95, 0.18, 0.01), 0.0, 0.28)
	_flame.emission_enabled = true
	_flame.emission = Color(1.0, 0.28, 0.02)
	_flame.emission_energy_multiplier = 0.0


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
	_unit_sphere.radial_segments = 20
	_unit_sphere.rings = 10
	_unit_cone = CylinderMesh.new()
	_unit_cone.top_radius = 0.0
	_unit_cone.bottom_radius = 0.5
	_unit_cone.height = 1.0
	_unit_cone.radial_segments = 12
	_unit_cone.rings = 1


func _build_pinnacle() -> void:
	# The foot and stem stay inside the dome's protected centre footprint.
	_beam(_static_root, Vector3(0.0, 0.149, 0.0), Vector3(0.0, 0.176, 0.0), 0.012, _dark)
	_part(_static_root, _unit_cylinder,
		Transform3D(Basis.from_scale(Vector3(0.036, 0.006, 0.036)), Vector3(0.0, 0.154, 0.0)), _bronze)

	var rock: Array[Vector2] = [
		Vector2(0.0, 0.0), Vector2(0.043, 0.0), Vector2(0.060, 0.005),
		Vector2(0.071, 0.012), Vector2(0.065, 0.018), Vector2(0.084, 0.024),
		Vector2(0.076, 0.030), Vector2(0.0, 0.032)]
	_part(_static_root, _lathe(rock, 9), Transform3D(Basis.IDENTITY, Vector3(0.0, 0.168, 0.0)), _limestone)
	for spec: Array in [
		[Vector3(-0.042, 0.183, -0.034), Vector3(0.026, 0.006, 0.018)],
		[Vector3(0.047, 0.187, 0.020), Vector3(0.022, 0.005, 0.028)],
		[Vector3(0.010, 0.181, 0.057), Vector3(0.030, 0.005, 0.016)],
		[Vector3(-0.058, 0.190, 0.012), Vector3(0.016, 0.004, 0.024)]]:
		_part(_static_root, _unit_sphere,
			Transform3D(Basis.from_scale(spec[1]), spec[0]), _limestone)


func _build_pyramid() -> void:
	var widths := [0.166, 0.144, 0.122, 0.100, 0.078]
	for i in widths.size():
		var width: float = widths[i]
		var bottom := BASE_Y + float(i) * 0.014
		_box(_static_root, Vector3(width, 0.012, width), Vector3(0.0, bottom + 0.006, 0.0), _riser)
		_box(_static_root, Vector3(width + 0.001, 0.0015, width + 0.001),
			Vector3(0.0, bottom + 0.0125, 0.0), _limestone)
		if i < widths.size() - 1:
			_box(_static_root, Vector3(widths[i + 1] + 0.003, 0.0022, widths[i + 1] + 0.003),
				Vector3(0.0, bottom + 0.013, 0.0), _limestone)
		for side: float in [-1.0, 1.0]:
			_box(_static_root, Vector3(0.0018, 0.0022, width * 0.30),
				Vector3(side * (width * 0.5 + 0.0004), bottom + 0.006, 0.0), _gold)
	_box(_static_root, Vector3(0.080, 0.002, 0.080), Vector3(0.0, TOP_Y + 0.001, 0.0), _limestone)

	# A steep, genuinely stepped stair climbs the north face. Each tread is a
	# solid riser down to the base, keeping the silhouette crisp from above.
	const STEP_COUNT := 12
	var run := 0.045
	var rise := TOP_Y - BASE_Y
	for i in STEP_COUNT:
		var height := rise * float(i + 1) / float(STEP_COUNT)
		var depth := run / float(STEP_COUNT)
		var z := -0.083 + depth * (float(i) + 0.5)
		_box(_static_root, Vector3(0.034, height, depth),
			Vector3(0.0, BASE_Y + height * 0.5, z), _riser)
		_box(_static_root, Vector3(0.034, 0.0012, depth + 0.0004),
			Vector3(0.0, BASE_Y + height + 0.0006, z), _limestone)
	for side: float in [-1.0, 1.0]:
		_beam(_static_root, Vector3(side * 0.023, BASE_Y + 0.004, -0.083),
			Vector3(side * 0.023, TOP_Y + 0.003, -0.038), 0.0022, _bronze)
		for i in range(0, STEP_COUNT + 1, 3):
			var t := float(i) / float(STEP_COUNT)
			var at := Vector3(side * 0.023, BASE_Y + rise * t, -0.083 + run * t)
			_box(_static_root, Vector3(0.004, 0.008, 0.004), at + Vector3.UP * 0.004, _limestone)
			_part(_static_root, _unit_sphere,
				Transform3D(Basis.from_scale(Vector3(0.005, 0.004, 0.005)), at + Vector3.UP * 0.008), _bronze)

	# Small carved jade insets break up the limestone tiers without adding
	# fine detail that would disappear in the overhead game camera.
	for i in 5:
		var width: float = widths[i]
		var y := BASE_Y + float(i) * 0.014 + 0.006
		for side: float in [-1.0, 1.0]:
			_box(_static_root, Vector3(0.010, 0.006, 0.0018),
				Vector3(side * width * 0.28, y, -width * 0.5 - 0.0010), _jade)
			_box(_static_root, Vector3(0.0018, 0.006, 0.010),
				Vector3(width * 0.5 + 0.0010, y, side * width * 0.28), _jade)


func _build_shrine() -> void:
	_box(_static_root, Vector3(0.078, 0.004, 0.064), Vector3(0.0, 0.265, 0.004), _limestone)
	_box(_static_root, Vector3(0.078, 0.032, 0.006), Vector3(0.0, 0.282, 0.030), _limestone)
	for side: float in [-1.0, 1.0]:
		_box(_static_root, Vector3(0.006, 0.032, 0.044),
			Vector3(side * 0.036, 0.282, 0.008), _limestone)
	_box(_static_root, Vector3(0.060, 0.026, 0.002), Vector3(0.0, 0.279, 0.024), _dark)

	# The roof sits behind the idol's lift so the upward-facing jaguar clears
	# its front edge during the reveal.
	for side: float in [-1.0, 1.0]:
		var roof := Transform3D(Basis.from_euler(Vector3(0.0, 0.0, side * deg_to_rad(8.0))),
			Vector3(side * 0.011, 0.299, 0.017))
		roof.basis = roof.basis * Basis.from_scale(Vector3(0.022, 0.006, 0.042))
		_part(_static_root, _unit_box, roof, _limestone)
	for z in [-0.004, 0.038]:
		_box(_static_root, Vector3(0.080, 0.006, 0.006), Vector3(0.0, 0.296, z), _limestone)
		_box(_static_root, Vector3(0.046, 0.002, 0.002), Vector3(0.0, 0.303, z), _gold)
	for side: float in [-1.0, 1.0]:
		_box(_static_root, Vector3(0.002, 0.002, 0.044),
			Vector3(side * 0.023, 0.303, 0.017), _gold)

	var facade := Node3D.new()
	facade.name = "UpwardFacingShrineFront"
	facade.transform = Transform3D(Basis.from_euler(Vector3(FACE_TILT, 0.0, 0.0)),
		Vector3(0.0, 0.267, -0.031))
	_static_root.add_child(facade)
	for side: float in [-1.0, 1.0]:
		_box(facade, Vector3(0.008, 0.040, 0.008),
			Vector3(side * 0.026, 0.020, 0.0), _limestone)
		_box(facade, Vector3(0.002, 0.026, 0.0018),
			Vector3(side * 0.026, 0.020, -0.0048), _gold)
	_box(facade, Vector3(0.060, 0.008, 0.010), Vector3(0.0, 0.041, 0.0), _limestone)
	_box(facade, Vector3(0.044, 0.003, 0.0018), Vector3(0.0, 0.041, -0.006), _terracotta)
	for x in [-0.014, 0.0, 0.014]:
		_box(facade, Vector3(0.006, 0.006, 0.002), Vector3(x, 0.041, -0.0072), _jade)

	var door_frame := Node3D.new()
	door_frame.name = "ShrineDoorFrame"
	door_frame.transform = facade.transform
	_motion_root.add_child(door_frame)
	_door_left = Node3D.new()
	_door_left.name = "LeftStoneDoor"
	_door_right = Node3D.new()
	_door_right.name = "RightStoneDoor"
	door_frame.add_child(_door_left)
	door_frame.add_child(_door_right)
	_build_door(_door_left, -1.0)
	_build_door(_door_right, 1.0)


func _build_door(door: Node3D, side: float) -> void:
	_box(door, Vector3(0.019, 0.038, 0.003), Vector3(0.0, 0.019, -0.001), _riser)
	_box(door, Vector3(0.0022, 0.020, 0.0015), Vector3(0.0, 0.016, -0.0030), _gold)
	_box(door, Vector3(0.008, 0.002, 0.0015), Vector3(0.0, 0.008, -0.0030), _gold)
	door.position.x = side * 0.0095
	Batcher.merge_static(door, [_riser, _gold])


func _build_suspension_and_calendar() -> void:
	for sx: float in [-1.0, 1.0]:
		for sz: float in [-1.0, 1.0]:
			var x := sx * RING_ROD_RADIUS * 0.70710678
			var z := sz * RING_ROD_RADIUS * 0.70710678
			var top := Vector3(x, 0.327, z)
			var bottom := Vector3(x, RING_Y + 0.004, z)
			# A bronze rod from a round ceiling rose flush under the glass;
			# from the overhead camera only the rose and the rod's end show.
			_beam(_static_root, top, bottom, 0.002, _bronze)
			_part(_static_root, _unit_cylinder,
				Transform3D(Basis.from_scale(Vector3(0.014, 0.002, 0.014)), top + Vector3.UP * 0.001), _gold)
			_part(_static_root, _unit_cylinder,
				Transform3D(Basis.from_scale(Vector3(0.005, 0.006, 0.005)), bottom), _bronze)

	_calendar_rotor = Node3D.new()
	_calendar_rotor.name = "SunCalendarRotor"
	_calendar_rotor.position.y = RING_Y
	_motion_root.add_child(_calendar_rotor)
	var calendar_static := Node3D.new()
	calendar_static.name = "CalendarStoneAndTrim"
	_calendar_rotor.add_child(calendar_static)

	var ring_profile: Array[Vector2] = [
		Vector2(RING_INNER, -0.0035), Vector2(RING_OUTER, -0.0035),
		Vector2(RING_OUTER, 0.0035), Vector2(RING_INNER, 0.0035),
		Vector2(RING_INNER, -0.0035)]
	_part(calendar_static, _lathe(ring_profile, 64), Transform3D.IDENTITY, _dark)
	_add_torus(calendar_static, RING_OUTER - 0.003, RING_OUTER + 0.001,
		Vector3(0.0, 0.0015, 0.0), _gold)
	_add_torus(calendar_static, RING_INNER - 0.001, RING_INNER + 0.003,
		Vector3(0.0, 0.0015, 0.0), _bronze)
	Batcher.merge_static(calendar_static, [_dark, _gold, _bronze])

	var glyph_mesh := BoxMesh.new()
	glyph_mesh.size = Vector3.ONE
	var glyphs := MultiMesh.new()
	glyphs.transform_format = MultiMesh.TRANSFORM_3D
	glyphs.mesh = glyph_mesh
	glyphs.instance_count = GLYPH_COUNT
	var inlays := MultiMesh.new()
	inlays.transform_format = MultiMesh.TRANSFORM_3D
	inlays.mesh = glyph_mesh
	inlays.instance_count = GLYPH_COUNT
	_lit_glyphs = MultiMesh.new()
	_lit_glyphs.transform_format = MultiMesh.TRANSFORM_3D
	_lit_glyphs.mesh = glyph_mesh
	_lit_glyphs.instance_count = GLYPH_COUNT
	_lit_glyphs.visible_instance_count = 0
	for i in GLYPH_COUNT:
		var a := TAU * float(i) / float(GLYPH_COUNT)
		var radial := Vector3(cos(a), 0.0, sin(a))
		var tangent_basis := Basis.from_euler(Vector3(0.0, PI * 0.5 - a, 0.0))
		glyphs.set_instance_transform(i, Transform3D(
			tangent_basis * Basis.from_scale(Vector3(0.011, 0.003, 0.012)),
			radial * 0.135 + Vector3.UP * 0.0045))
		inlays.set_instance_transform(i, Transform3D(
			tangent_basis * Basis.from_scale(Vector3(0.008, 0.0015, 0.008)),
			radial * 0.135 + Vector3.UP * 0.0065))
		_lit_glyphs.set_instance_transform(i, Transform3D(
			tangent_basis * Basis.from_scale(Vector3(0.008, 0.001, 0.008)),
			radial * 0.135 + Vector3.UP * 0.0075))
	_add_multimesh(_calendar_rotor, glyphs, "CalendarGoldGlyphBlocks", _gold)
	_add_multimesh(_calendar_rotor, inlays, "DimJadeGlyphInlays", _jade)
	_add_multimesh(_calendar_rotor, _lit_glyphs, "LitJadeGlyphLamps", _glyph_lamp)


func _build_braziers() -> void:
	var bowl_profile: Array[Vector2] = [
		Vector2(0.0, 0.0), Vector2(0.0045, 0.0), Vector2(0.0075, 0.003),
		Vector2(0.0085, 0.006), Vector2(0.0065, 0.008), Vector2(0.0, 0.008)]
	for sx: float in [-1.0, 1.0]:
		for sz: float in [-1.0, 1.0]:
			var at := Vector3(sx * BRAZIER_RADIUS, 0.207, sz * BRAZIER_RADIUS)
			_part(_static_root, _unit_cylinder,
				Transform3D(Basis.from_scale(Vector3(0.012, 0.004, 0.012)), at + Vector3.UP * 0.002), _bronze)
			_part(_static_root, _unit_cylinder,
				Transform3D(Basis.from_scale(Vector3(0.006, 0.010, 0.006)), at + Vector3.UP * 0.008), _bronze)
			_part(_static_root, _lathe(bowl_profile, 14),
				Transform3D(Basis.IDENTITY, at + Vector3.UP * 0.012), _bronze)
			_part(_static_root, _unit_sphere,
				Transform3D(Basis.from_scale(Vector3(0.010, 0.003, 0.010)),
					at + Vector3.UP * 0.019), _dark)

	_flames = MultiMesh.new()
	_flames.transform_format = MultiMesh.TRANSFORM_3D
	_flames.mesh = _unit_cone
	_flames.instance_count = 4
	_flames.visible_instance_count = 0
	_add_multimesh(_motion_root, _flames, "BrazierFlames", _flame)

	_brazier_light = OmniLight3D.new()
	_brazier_light.name = "BrazierGlow"
	_brazier_light.position = Vector3(0.0, 0.224, -0.086)
	_brazier_light.light_color = Color(1.0, 0.32, 0.04)
	_brazier_light.light_energy = 0.0
	_brazier_light.omni_range = 0.20
	_brazier_light.omni_attenuation = 1.5
	_brazier_light.shadow_enabled = false
	_motion_root.add_child(_brazier_light)


func _build_idol() -> void:
	_idol_lift = Node3D.new()
	_idol_lift.name = "JaguarLift"
	_idol_lift.position = IDOL_ORIGIN
	_motion_root.add_child(_idol_lift)
	var face := Node3D.new()
	face.name = "UpwardFacingJaguar"
	face.rotation.x = FACE_TILT
	_idol_lift.add_child(face)

	_part(_idol_lift, _unit_cylinder,
		Transform3D(Basis.from_scale(Vector3(0.010, 0.018, 0.010)), Vector3(0.0, -0.009, 0.0)), _gold)
	_part(face, _unit_sphere,
		Transform3D(Basis.from_scale(Vector3(0.030, 0.024, 0.024)), Vector3(0.0, 0.018, 0.0)), _jade)
	for side: float in [-1.0, 1.0]:
		_part(face, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3(0.014, 0.014, 0.012)),
				Vector3(side * 0.011, 0.012, -0.006)), _jade)
		_part(face, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3(0.010, 0.012, 0.007)),
				Vector3(side * 0.012, 0.030, 0.002)), _jade)
		_part(face, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3(0.005, 0.006, 0.003)),
				Vector3(side * 0.012, 0.030, -0.002)), _dark)
		_part(face, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3(0.008, 0.006, 0.004)),
				Vector3(side * 0.010, 0.024, -0.014)), _dark)
		_part(face, _unit_sphere,
			Transform3D(Basis.from_scale(Vector3(0.005, 0.004, 0.003)),
				Vector3(side * 0.010, 0.024, -0.017)), _eye_lamp)
		var fang := Transform3D(
			Basis.from_euler(Vector3(PI, 0.0, 0.0)) * Basis.from_scale(Vector3(0.003, 0.007, 0.003)),
			Vector3(side * 0.007, 0.003, -0.023))
		_part(face, _unit_cone, fang, _gold)
		_box(face, Vector3(0.010, 0.003, 0.004),
			Vector3(side * 0.009, 0.028, -0.013), _gold)
	_part(face, _unit_sphere,
		Transform3D(Basis.from_scale(Vector3(0.020, 0.012, 0.014)), Vector3(0.0, 0.010, -0.016)), _jade)
	_box(face, Vector3(0.008, 0.004, 0.004), Vector3(0.0, 0.014, -0.024), _dark)
	_box(face, Vector3(0.010, 0.0015, 0.002), Vector3(0.0, 0.006, -0.024), _dark)
	_box(face, Vector3(0.034, 0.005, 0.020), Vector3(0.0, 0.002, 0.002), _gold)
	_box(face, Vector3(0.008, 0.008, 0.002), Vector3(0.0, 0.025, -0.010), _gold)
	_box(face, Vector3(0.004, 0.004, 0.002), Vector3(0.0, 0.025, -0.0112), _jade)
	Batcher.merge_static(_idol_lift, [_jade, _gold, _dark, _eye_lamp])

	_reveal_light = OmniLight3D.new()
	_reveal_light.name = "JackpotGoldGlow"
	_reveal_light.position = Vector3(0.0, 0.318, -0.020)
	_reveal_light.light_color = Color(1.0, 0.72, 0.28)
	_reveal_light.light_energy = 0.0
	_reveal_light.omni_range = 0.16
	_reveal_light.omni_attenuation = 1.4
	_reveal_light.shadow_enabled = false
	_motion_root.add_child(_reveal_light)


# --- animation --------------------------------------------------------------

func _update_flames(time: float) -> void:
	var index := 0
	for sx: float in [-1.0, 1.0]:
		for sz: float in [-1.0, 1.0]:
			var phase := float(index) * 1.71
			var flicker := 0.84 + 0.14 * sin(time * 7.3 + phase) + 0.07 * sin(time * 12.1 + phase * 2.0)
			var lean := Vector3(sin(time * 5.2 + phase) * 0.10, 0.0, cos(time * 4.7 + phase) * 0.08)
			var basis := Basis.from_euler(lean) * Basis.from_scale(
				Vector3(0.009 * flicker, 0.018 * flicker, 0.009 * flicker))
			var at := Vector3(sx * BRAZIER_RADIUS, 0.229 + 0.011 * flicker, sz * BRAZIER_RADIUS)
			_flames.set_instance_transform(index, Transform3D(basis, at))
			index += 1


# --- mesh and material helpers ---------------------------------------------

func _limestone_material(base: Color) -> ShaderMaterial:
	var shader := Shader.new()
	shader.code = LIMESTONE_SHADER
	var m := ShaderMaterial.new()
	m.shader = shader
	m.set_shader_parameter("base_color", base)
	return m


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


func _box(parent: Node3D, size: Vector3, at: Vector3, material: Material) -> MeshInstance3D:
	return _part(parent, _unit_box, Transform3D(Basis.from_scale(size), at), material)


func _beam(parent: Node3D, a: Vector3, b: Vector3, radius: float, material: Material) -> MeshInstance3D:
	var d := b - a
	var basis := _basis_along_y(d) * Basis.from_scale(Vector3(radius * 2.0, d.length(), radius * 2.0))
	return _part(parent, _unit_cylinder, Transform3D(basis, (a + b) * 0.5), material)


func _add_multimesh(parent: Node3D, multimesh: MultiMesh, node_name: String, material: Material) -> void:
	var view := MultiMeshInstance3D.new()
	view.name = node_name
	view.multimesh = multimesh
	view.material_override = material
	parent.add_child(view)


func _add_torus(parent: Node3D, inner: float, outer: float, at: Vector3, material: Material) -> void:
	var ring := TorusMesh.new()
	ring.inner_radius = inner
	ring.outer_radius = outer
	ring.rings = 48
	ring.ring_segments = 6
	_part(parent, ring, Transform3D(Basis.IDENTITY, at), material)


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
			var n00 := _lathe_normal(a0, nr, ny)
			var n01 := _lathe_normal(a1, nr, ny)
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


func _smooth01(x: float) -> float:
	x = clampf(x, 0.0, 1.0)
	return x * x * (3.0 - 2.0 * x)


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
