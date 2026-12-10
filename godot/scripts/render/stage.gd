class_name Stage
extends Node3D
## Camera, lights and environment.
##
## The camera looks straight down from above the table centre with a real
## perspective lens. That keeps the view identical for all four corners
## while raised hardware reads as raised: it grows slightly and leans
## outward from the centre, the way a cabinet looks from above.

const FOV := 42.0
## World extent that must stay visible: cabinet plus rails, with room for
## the score panels at the short screen edges.
const VIEW_HALF := Vector2(1.30, 0.78)

var camera: Camera3D
var key_light: DirectionalLight3D
var _probe: ReflectionProbe


func build() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color(0.05, 0.045, 0.05)
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_color = Color(0.55, 0.58, 0.7)
	env.ambient_light_energy = 0.48
	env.ambient_light_sky_contribution = 0.72
	# A measured indoor panorama supplies real window and ceiling highlights.
	var sky_material := PanoramaSkyMaterial.new()
	sky_material.panorama = preload("res://art/foundry.hdr")
	var sky := Sky.new()
	sky.radiance_size = Sky.RADIANCE_SIZE_256
	sky.sky_material = sky_material
	env.sky = sky
	env.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	env.tonemap_mode = Environment.TONE_MAPPER_AGX
	env.tonemap_exposure = 1.05
	env.glow_enabled = true
	env.glow_intensity = 0.6
	env.glow_bloom = 0.04
	env.glow_hdr_threshold = 1.1
	env.ssao_enabled = true
	env.ssao_radius = 0.06
	env.ssao_intensity = 1.6
	env.ssr_enabled = false
	var world_env := WorldEnvironment.new()
	world_env.environment = env
	add_child(world_env)

	# Warm key light from the top left, low enough for readable shadows.
	key_light = DirectionalLight3D.new()
	key_light.light_color = Color(1.0, 0.93, 0.82)
	key_light.light_energy = 1.4
	key_light.shadow_enabled = true
	key_light.shadow_bias = 0.018
	key_light.shadow_normal_bias = 0.55
	key_light.shadow_blur = 1.2
	key_light.shadow_opacity = 0.9
	key_light.directional_shadow_max_distance = 6.0
	key_light.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	key_light.rotation = Vector3(deg_to_rad(-34.0), deg_to_rad(-30.0), 0.0)
	add_child(key_light)
	# Cool fill from the opposite side.
	var fill := DirectionalLight3D.new()
	fill.light_color = Color(0.7, 0.8, 1.0)
	fill.light_energy = 0.25
	fill.rotation = Vector3(deg_to_rad(-30.0), deg_to_rad(150.0), 0.0)
	add_child(fill)
	# General-illumination bulbs under the cabinet rails, as on a real
	# machine: warm pools of light along each wall.
	var w := TableGeometry.HALF_WIDTH
	var d := TableGeometry.HALF_DEPTH
	# Clear of the ramps, which run along the long walls between |x| 0.25 and 0.7.
	for x in [-0.95, 0.0, 0.95]:
		for z in [-d, d]:
			_gi_bulb(Vector3(x, 0.085 + TableGeometry.surface_height(x, z), z))
	# A reflection probe gives chrome and the balls something to mirror.
	_probe = ReflectionProbe.new()
	_probe.size = Vector3(2.0 * w + 0.4, 0.8, 2.0 * d + 0.4)
	_probe.position = Vector3(0, 0.25, 0)
	_probe.box_projection = true
	_probe.intensity = 1.0
	_probe.update_mode = ReflectionProbe.UPDATE_ONCE
	add_child(_probe)

	camera = Camera3D.new()
	camera.fov = FOV
	camera.near = 0.1
	camera.far = 10.0
	add_child(camera)
	camera.make_current()
	get_viewport().size_changed.connect(_frame)
	_frame()


## Capture the reflection probe again after the table under it changed.
func refresh_reflections() -> void:
	_probe.update_mode = ReflectionProbe.UPDATE_ALWAYS
	await get_tree().process_frame
	await get_tree().process_frame
	_probe.update_mode = ReflectionProbe.UPDATE_ONCE


func _gi_bulb(p: Vector3) -> void:
	var bulb := OmniLight3D.new()
	bulb.position = p
	bulb.light_color = Color(1.0, 0.78, 0.5)
	bulb.light_specular = 0.20
	bulb.light_energy = 0.12
	bulb.omni_range = 0.35
	bulb.omni_attenuation = 1.6
	add_child(bulb)


## Place the camera so the whole cabinet fits whatever the aspect ratio.
func _frame() -> void:
	var size := get_viewport().get_visible_rect().size
	var aspect := size.x / maxf(1.0, size.y)
	var half_v := tan(deg_to_rad(FOV) * 0.5)
	var half_h := half_v * aspect
	var height := maxf(VIEW_HALF.y / half_v, VIEW_HALF.x / half_h)
	camera.keep_aspect = Camera3D.KEEP_HEIGHT
	camera.transform = Transform3D(Basis.looking_at(Vector3.DOWN, Vector3.FORWARD), Vector3(0, height + Table.GLASS_Y + 0.012, 0))
