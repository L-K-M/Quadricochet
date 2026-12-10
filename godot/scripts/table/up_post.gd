class_name UpPost
extends AnimatableBody3D
## A post between the lower flippers that a coil raises for a few seconds,
## so a ball dropping down the middle bounces back to the flippers instead
## of draining. It is a kinematic body moved every tick like the flippers,
## so a ball meets real contact. It never rises into a ball: while any ball
## is over it, it waits down, and a ball that comes over it during the rise
## sends it back down to wait again. Once fully up it stays up.

const RADIUS := 0.0075
const HEIGHT := 0.03
const RISE_TIME := 0.06
const UP_SECONDS := 8.0
## A ball whose centre is this close (in the board plane) blocks the rise,
## unless its centre is more than OVERHEAD above the board: then it clears
## the raised post's top.
const CLEARANCE := RADIUS + TableGeometry.BALL_RADIUS + 0.003
const OVERHEAD := HEIGHT + TableGeometry.BALL_RADIUS + 0.003

var balls_provider: Callable
var _base := Transform3D.IDENTITY
var _normal := Vector3.UP
var _collider: CollisionShape3D
var _lamp: StandardMaterial3D
## 0 sunk flush with the board, 1 fully raised.
var _height := 0.0
var _up_left := 0.0


## `p` is the world xz point between the flipper tips.
func setup(p: Vector2, metal: Material, ring: Material, lamp: StandardMaterial3D) -> void:
	add_to_group(Batcher.MOVING)
	_normal = TableGeometry.surface_normal(p.x, p.y)
	_base = Transform3D(Walls.upright(_normal), TableGeometry.surface_point(p))
	sync_to_physics = true
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.bounce = 0.55
	physics_material_override.friction = 0.3
	var shape := CylinderShape3D.new()
	shape.radius = RADIUS
	shape.height = HEIGHT
	_collider = CollisionShape3D.new()
	_collider.shape = shape
	_collider.position.y = HEIGHT * 0.5
	_collider.disabled = true
	add_child(_collider)
	var stem := CylinderMesh.new()
	stem.top_radius = RADIUS * 0.7
	stem.bottom_radius = RADIUS * 0.7
	stem.height = HEIGHT
	var stem_view := MeshInstance3D.new()
	stem_view.mesh = stem
	stem_view.position.y = HEIGHT * 0.5
	stem_view.material_override = metal
	add_child(stem_view)
	var rubber := TorusMesh.new()
	rubber.inner_radius = RADIUS * 0.65
	rubber.outer_radius = RADIUS
	var ring_view := MeshInstance3D.new()
	ring_view.mesh = rubber
	ring_view.position.y = HEIGHT * 0.6
	ring_view.scale = Vector3(1.0, 2.0, 1.0)
	ring_view.material_override = ring
	add_child(ring_view)
	var cap := CylinderMesh.new()
	cap.top_radius = RADIUS * 0.85
	cap.bottom_radius = RADIUS * 0.85
	cap.height = 0.003
	var cap_view := MeshInstance3D.new()
	cap_view.mesh = cap
	cap_view.position.y = HEIGHT - 0.0015
	cap_view.material_override = lamp
	add_child(cap_view)
	_lamp = lamp
	_pose()


## Raise the post (or keep it up) for UP_SECONDS from now.
func raise() -> void:
	_up_left = UP_SECONDS


func is_up() -> bool:
	return _height >= 1.0


func reset() -> void:
	_up_left = 0.0
	_height = 0.0
	_pose()


func _physics_process(delta: float) -> void:
	_up_left = maxf(0.0, _up_left - delta)
	var target := 1.0 if _up_left > 0.0 else 0.0
	if target > _height and _blocked():
		target = 0.0
	_height = move_toward(_height, target, delta / RISE_TIME)
	_pose()


func _blocked() -> bool:
	if not balls_provider.is_valid():
		return false
	for ball: Ball in balls_provider.call():
		var d := ball.global_position - _base.origin
		var height := d.dot(_normal)
		if height > OVERHEAD:
			continue
		d -= _normal * height
		if d.length() < CLEARANCE:
			return true
	return false


func _pose() -> void:
	# Sunk below the board the post is out of reach and its collider is off.
	transform = _base.translated_local(Vector3(0.0, -HEIGHT * (1.0 - _height) - 0.001, 0.0))
	_collider.disabled = _height <= 0.0
	_lamp.emission_energy_multiplier = 0.1 + 2.9 * _height
