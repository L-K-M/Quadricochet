class_name Plunger
extends AnimatableBody3D
## The shooter-lane plunger. Holding launch draws the spring back; release
## drives the tip forward at a speed set by the compression, and the ball is
## launched by the real contact with the moving tip.

const MAX_PULL := 0.032
const PULL_TIME := 0.9
const MIN_SPEED := 1.4
const MAX_SPEED := 3.9
## Opening and timeout launches use this compression (PLAN.md rule).
const AUTO_COMPRESSION := 0.65

var compression := 0.0
var _rest := Transform3D.IDENTITY
var _forward := Vector3.ZERO
var _pulling := false
var _firing := false
var _fire_speed := 0.0
var _offset := 0.0


## `rest` is the world position of the tip face at rest; `forward` the lane
## direction (world, along the surface).
func setup(rest: Vector3, forward: Vector3, normal: Vector3, metal: Material, knob: Material) -> void:
	_forward = forward.normalized()
	var y := normal.normalized()
	var z := _forward.cross(y).normalized()
	_rest = Transform3D(Basis(_forward, y, z), rest)
	sync_to_physics = false
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.bounce = 0.2
	physics_material_override.friction = 0.3
	var shape := BoxShape3D.new()
	shape.size = Vector3(0.02, 0.026, 0.03)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position = Vector3(-0.01, 0.013, 0)
	add_child(collider)
	var tip := MeshInstance3D.new()
	var tip_mesh := CylinderMesh.new()
	tip_mesh.top_radius = 0.011
	tip_mesh.bottom_radius = 0.011
	tip_mesh.height = 0.012
	tip.mesh = tip_mesh
	tip.rotation = Vector3(0, 0, PI * 0.5)
	tip.position = Vector3(-0.006, 0.013, 0)
	tip.material_override = knob
	add_child(tip)
	var rod := MeshInstance3D.new()
	var rod_mesh := CylinderMesh.new()
	rod_mesh.top_radius = 0.004
	rod_mesh.bottom_radius = 0.004
	rod_mesh.height = 0.08
	rod.mesh = rod_mesh
	rod.rotation = Vector3(0, 0, PI * 0.5)
	rod.position = Vector3(-0.05, 0.013, 0)
	rod.material_override = metal
	add_child(rod)
	global_transform = _rest


func pull(active: bool) -> void:
	if _firing:
		return
	if active:
		_pulling = true
	elif _pulling:
		release()


## Stop drawing without firing; the plunger keeps its position.
func hold() -> void:
	_pulling = false


## Back to rest at once, for a cleared table.
func reset() -> void:
	_pulling = false
	_firing = false
	compression = 0.0
	_offset = 0.0
	global_transform = _rest


## Fire with the current compression.
func release() -> void:
	_pulling = false
	_firing = true
	_fire_speed = lerpf(MIN_SPEED, MAX_SPEED, compression)


## Opening and timeout launches: draw to the automatic setting and fire.
func auto_launch() -> void:
	if _firing:
		return
	compression = maxf(compression, AUTO_COMPRESSION) if not _pulling else compression
	_offset = compression * MAX_PULL
	release()


func is_firing() -> bool:
	return _firing


func is_pulling() -> bool:
	return _pulling


func is_busy() -> bool:
	return _pulling or _firing


func _physics_process(delta: float) -> void:
	if _pulling:
		compression = minf(1.0, compression + delta / PULL_TIME)
		_offset = compression * MAX_PULL
	elif _firing:
		_offset -= _fire_speed * delta
		if _offset <= -0.006:
			_offset = 0.0
			compression = 0.0
			_firing = false
	global_transform = _rest.translated(-_forward * _offset)
