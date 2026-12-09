class_name Palette
extends RefCounted
## Materials and seat identities taken from the v3 concept art: navy
## lacquer, cream silkscreen, chrome, red rubber and four enamelled corner
## colours, each paired with a shape so colour is never the only cue.

const SEAT_COLORS := {
	1: Color(0.86, 0.60, 0.16),  # amber, triangle
	2: Color(0.16, 0.62, 0.70),  # teal, square
	3: Color(0.78, 0.14, 0.42),  # magenta, diamond
	4: Color(0.14, 0.52, 0.28),  # green, circle
}
const SEAT_SHAPES := {1: "triangle", 2: "square", 3: "diamond", 4: "circle"}
const SEAT_NAMES := {1: "Amber", 2: "Teal", 3: "Magenta", 4: "Green"}

const CREAM := Color(0.93, 0.88, 0.76)
const RUBBER_RED := Color(0.62, 0.07, 0.06)

var chrome: StandardMaterial3D
var steel: StandardMaterial3D
var brushed: ShaderMaterial
var rubber: StandardMaterial3D
var white_rubber: StandardMaterial3D
var cream_plastic: StandardMaterial3D
var clear_plastic: StandardMaterial3D
var ball_steel: ShaderMaterial
var glass: ShaderMaterial
var hole: StandardMaterial3D
var wood: ShaderMaterial
## Cream silkscreen ink for printed lines on the playfield.
var ink: StandardMaterial3D
var playfield: ShaderMaterial
var design: TableDesign
var _cap_shader: Shader
var _plates := {}


## Materials for `p_design`'s finishes; Midnight Salvage by default.
func _init(p_design: TableDesign = null) -> void:
	design = p_design if p_design != null else SalvageDesign.new()
	chrome = _metal(Color(0.92, 0.92, 0.94), 0.12)
	steel = _metal(Color(0.80, 0.80, 0.82), 0.17)
	brushed = ShaderMaterial.new()
	brushed.shader = preload("res://shaders/brushed_steel.gdshader")
	brushed.set_shader_parameter("playfield_half", Vector2(TableGeometry.HALF_WIDTH, TableGeometry.HALF_DEPTH))
	ball_steel = ShaderMaterial.new()
	ball_steel.shader = preload("res://shaders/pinball_steel.gdshader")
	glass = ShaderMaterial.new()
	glass.shader = preload("res://shaders/cabinet_glass.gdshader")
	glass.render_priority = 10
	glass.set_shader_parameter("room_light", preload("res://art/foundry.hdr"))
	rubber = _plain(design.rubber, 0.55)
	rubber.clearcoat_enabled = true
	rubber.clearcoat = 0.3
	white_rubber = _plain(Color(0.9, 0.88, 0.82), 0.6)
	cream_plastic = _plain(CREAM, 0.3)
	cream_plastic.clearcoat_enabled = true
	cream_plastic.clearcoat = 0.8
	clear_plastic = StandardMaterial3D.new()
	clear_plastic.albedo_color = Color(0.82, 0.9, 1.0, 0.1)
	clear_plastic.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	clear_plastic.roughness = 0.06
	clear_plastic.metallic_specular = 0.45
	clear_plastic.rim_enabled = true
	clear_plastic.rim = 0.25
	clear_plastic.rim_tint = 0.8
	clear_plastic.cull_mode = BaseMaterial3D.CULL_DISABLED
	hole = _plain(Color(0.01, 0.01, 0.015), 0.9)
	wood = ShaderMaterial.new()
	wood.shader = load("res://shaders/wood.gdshader")
	ink = _plain(CREAM, 0.35)
	playfield = ShaderMaterial.new()
	playfield.shader = load("res://shaders/playfield.gdshader")
	playfield.set_shader_parameter("lacquer", design.lacquer)
	playfield.set_shader_parameter("lacquer_light", design.lacquer_light)
	playfield.set_shader_parameter("stripe", design.stripe)
	playfield.set_shader_parameter("ink_tint", design.ink_tint)
	# A table's baked occlusion is produced from its own hardware by
	# scripts/bake-cabinet-occlusion.gd; until then the lacquer is unshaded.
	if ResourceLoader.exists(design.occlusion_path):
		playfield.set_shader_parameter("fixed_visibility", load(design.occlusion_path))
	var printed: Texture2D = load(design.print_path)
	for m: ShaderMaterial in [ball_steel, playfield]:
		m.set_shader_parameter("room_light", preload("res://art/foundry.hdr"))
		m.set_shader_parameter("printed_ink", printed)
		m.set_shader_parameter("board_half", Vector2(TableGeometry.HALF_WIDTH, TableGeometry.HALF_DEPTH))
		m.set_shader_parameter("board_pitch", TableGeometry.PITCH)
		m.set_shader_parameter("ridge_radius", TableGeometry.RIDGE_ROUNDING)
	_cap_shader = load("res://shaders/bumper_cap.gdshader")


## Materials that never change at run time, so meshes using them can be
## merged into one draw call per material.
func static_materials() -> Array:
	var out := [chrome, steel, brushed, rubber, white_rubber, ink, wood, hole, clear_plastic]
	for seat in TableGeometry.SEATS:
		out.append(plate(seat))
	return out


## Enamelled corner plate for a seat.
func plate(seat: int) -> StandardMaterial3D:
	if not _plates.has(seat):
		var m := StandardMaterial3D.new()
		m.albedo_color = SEAT_COLORS[seat]
		m.metallic = 0.45
		m.roughness = 0.42
		m.clearcoat_enabled = true
		m.clearcoat = 0.5
		m.clearcoat_roughness = 0.25
		_plates[seat] = m
	return _plates[seat]


## A lamp insert that can be lit. Each call returns its own material.
func insert(color: Color) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color.darkened(0.55)
	m.emission_enabled = true
	m.emission = color
	m.emission_energy_multiplier = 0.15
	m.roughness = 0.1
	m.clearcoat_enabled = true
	m.clearcoat = 1.0
	return m


## Sling plastics glow when the kicker fires; each sling needs its own.
func sling_plastic(seat: int) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	var c: Color = SEAT_COLORS[seat]
	m.albedo_color = Color(c.r, c.g, c.b, 0.75)
	m.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	m.roughness = 0.08
	m.emission_enabled = true
	m.emission = c
	m.emission_energy_multiplier = 0.4
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


func bumper_cap() -> ShaderMaterial:
	var m := ShaderMaterial.new()
	m.shader = _cap_shader
	m.set_shader_parameter("cream", design.bumper_cream)
	m.set_shader_parameter("burst", design.bumper_burst)
	return m


static func _metal(c: Color, roughness: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.metallic = 1.0
	m.roughness = roughness
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


static func _plain(c: Color, roughness: float) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = roughness
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m
