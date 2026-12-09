class_name Slingshot
extends StaticBody3D
## A triangular slingshot. A hit on its rubber kicking face fires the kicker
## arm into the band, which throws the ball off along the face normal.

signal fired(ball: Ball)

const KICK_SPEED := 1.7
const COOLDOWN := 0.12
const HEIGHT := 0.03

var _face_a := Vector2.ZERO
var _face_b := Vector2.ZERO
var _face_normal := Vector2.ZERO
var _cooldown := 0.0
var _flash := 0.0
var _plastic: StandardMaterial3D


## Points are world xz. The kicking face runs from `a` to `b`; `c` is the
## back corner.
func setup(a: Vector2, b: Vector2, c: Vector2, rubber: Material, plastic: StandardMaterial3D, post_metal: Material) -> void:
	_face_a = a
	_face_b = b
	var edge := (b - a).normalized()
	_face_normal = Vector2(-edge.y, edge.x)
	if _face_normal.dot(((a + b) * 0.5) - c) < 0.0:
		_face_normal = -_face_normal
	var centre := (a + b + c) / 3.0
	var base := TableGeometry.surface_point(centre)
	transform = Transform3D(Walls.upright(TableGeometry.surface_normal(centre.x, centre.y)), base)
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.bounce = 0.55
	var local := PackedVector2Array()
	for p in [a, b, c]:
		var l := transform.affine_inverse() * TableGeometry.surface_point(p)
		local.append(Vector2(l.x, l.z))
	# Rubber outline is slightly larger than the plastic cover.
	var shape := ConvexPolygonShape3D.new()
	shape.points = MeshKit.extrude_points(local, HEIGHT)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	add_child(collider)
	var rubber_view := MeshInstance3D.new()
	rubber_view.mesh = MeshKit.extrude(local, HEIGHT * 0.7, 0.004)
	rubber_view.material_override = rubber
	add_child(rubber_view)
	_plastic = plastic
	var inset := PackedVector2Array()
	var mid := (local[0] + local[1] + local[2]) / 3.0
	for p in local:
		inset.append(mid + (p - mid) * 0.8)
	var plastic_view := MeshInstance3D.new()
	plastic_view.mesh = MeshKit.extrude(inset, HEIGHT + 0.006, HEIGHT + 0.002)
	plastic_view.material_override = plastic
	add_child(plastic_view)
	# Clamp the clear cover between the post and a flared screw head.
	for corner in inset:
		var p := mid.lerp(corner, 0.77)
		var post := MeshInstance3D.new()
		var m := CylinderMesh.new()
		m.top_radius = 0.004
		m.bottom_radius = 0.005
		m.height = HEIGHT + 0.012
		post.mesh = m
		post.position = Vector3(p.x, m.height * 0.5, p.y)
		post.material_override = post_metal
		add_child(post)
		var washer := CylinderMesh.new()
		washer.top_radius = 0.004
		washer.bottom_radius = 0.0065
		washer.height = 0.002
		var head := MeshInstance3D.new()
		head.mesh = washer
		head.material_override = post_metal
		head.position = Vector3(p.x, HEIGHT + 0.007, p.y)
		add_child(head)


func ball_hit(ball: Ball) -> void:
	if _cooldown > 0.0:
		return
	var p := Vector2(ball.global_position.x, ball.global_position.z)
	# Only the rubber face between the two front posts fires the kicker.
	var t := (p - _face_a).dot(_face_b - _face_a) / (_face_b - _face_a).length_squared()
	var off := (p - _face_a).dot(_face_normal)
	if t < 0.12 or t > 0.88 or off < 0.0:
		return
	_cooldown = COOLDOWN
	var dir := Vector3(_face_normal.x, 0.0, _face_normal.y)
	var outward := ball.linear_velocity.dot(dir)
	ball.apply_central_impulse(dir * ball.mass * maxf(0.0, KICK_SPEED - outward * 0.5))
	_flash = 1.0
	fired.emit(ball)


func _physics_process(delta: float) -> void:
	_cooldown = maxf(0.0, _cooldown - delta)


func _process(delta: float) -> void:
	_flash = maxf(0.0, _flash - delta * 5.0)
	_plastic.emission_energy_multiplier = 0.4 + 2.0 * _flash
