class_name PopBumper
extends StaticBody3D
## A pop bumper. When the ball strikes the skirt the coil pulls the ring down
## and drives the ball away; modelled as an impulse along the contact
## direction at the moment of contact.

signal fired(ball: Ball)

const RADIUS := 0.031
const KICK_SPEED := 1.25
const COOLDOWN := 0.1

var lamp: OmniLight3D
var cap_material: ShaderMaterial
var _cooldown := 0.0
var _flash := 0.0


func setup(p: Vector2, cap: ShaderMaterial, metal: Material, skirt: Material) -> void:
	var base := TableGeometry.surface_point(p)
	transform = Transform3D(Walls.upright(TableGeometry.surface_normal(p.x, p.y)), base)
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.bounce = 0.5
	var shape := CylinderShape3D.new()
	shape.radius = RADIUS
	shape.height = 0.045
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position.y = 0.0225
	add_child(collider)
	# Base plate, skirt ring, body and cap, bottom to top.
	_add_cylinder(0.042, 0.043, 0.004, 0.002, metal)
	_add_cylinder(RADIUS + 0.002, RADIUS + 0.004, 0.006, 0.008, skirt)
	_add_cylinder(0.022, 0.024, 0.03, 0.026, metal)
	cap_material = cap
	var cap_mesh := SphereMesh.new()
	cap_mesh.radius = 0.036
	cap_mesh.height = 0.018
	cap_mesh.is_hemisphere = true
	cap_mesh.radial_segments = 32
	cap_mesh.rings = 8
	var cap_view := MeshInstance3D.new()
	cap_view.mesh = cap_mesh
	cap_view.position.y = 0.037
	cap_view.material_override = cap
	add_child(cap_view)
	_add_cylinder(0.035, 0.036, 0.003, 0.037, metal)
	_add_cylinder(0.005, 0.008, 0.004, 0.056, metal)
	lamp = OmniLight3D.new()
	lamp.light_color = Color(1.0, 0.82, 0.55)
	lamp.light_energy = 0.0
	lamp.omni_range = 0.16
	lamp.position.y = 0.03
	add_child(lamp)


func _add_cylinder(r_top: float, r_bottom: float, h: float, y: float, m: Material) -> void:
	var mesh := CylinderMesh.new()
	mesh.top_radius = r_top
	mesh.bottom_radius = r_bottom
	mesh.height = h
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.position.y = y
	view.material_override = m
	add_child(view)


func ball_hit(ball: Ball) -> void:
	if _cooldown > 0.0:
		return
	_cooldown = COOLDOWN
	var away := ball.global_position - global_position
	var up := global_transform.basis.y
	away -= up * away.dot(up)
	if away.length() < 0.001:
		return
	away = away.normalized()
	var outward := ball.linear_velocity.dot(away)
	ball.apply_central_impulse(away * ball.mass * maxf(0.0, KICK_SPEED - outward * 0.5))
	_flash = 1.0
	fired.emit(ball)


func _physics_process(delta: float) -> void:
	_cooldown = maxf(0.0, _cooldown - delta)


func _process(delta: float) -> void:
	_flash = maxf(0.0, _flash - delta * 6.0)
	lamp.light_energy = 0.25 + 1.6 * _flash
	cap_material.set_shader_parameter("glow", 0.25 + 0.75 * _flash)
