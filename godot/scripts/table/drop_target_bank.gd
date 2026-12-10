class_name DropTargetBank
extends Node3D
## A row of drop targets (three on most tables). A hit drops a target below the playfield;
## when all three are down the bank scores and resets once no ball is
## standing where a target would rise.

signal target_down(ball: Ball, index: int)
signal bank_complete(ball: Ball)

const WIDTH := 0.03
const THICK := 0.008
const HEIGHT := 0.03
const RESET_DELAY := 0.75

var _targets: Array[StaticBody3D] = []
var _down: Array[bool] = []
var _reset_timer := -1.0
var _rest_positions: Array[Vector3] = []
var balls_provider: Callable
## Seconds a completed bank stays down before it rises. A table can hold a
## bank down to keep what stands behind it open.
var reset_delay := RESET_DELAY
## Optional check that keeps a completed bank down while it returns true,
## for a bank that closes off a pocket a ball could still be inside.
var hold_down: Callable


## `points` are world xz centres; `facing` is the world xz direction the
## target faces (toward the shooter).
func setup(points: Array, facing: Vector2, face_material: Material, metal: Material) -> void:
	for i in points.size():
		var p: Vector2 = points[i]
		var n := TableGeometry.surface_normal(p.x, p.y)
		var z := Vector3(facing.x, 0.0, facing.y)
		z = (z - n * z.dot(n)).normalized()
		var x := n.cross(z).normalized()
		var body := TargetFace.new()
		body.physics_material_override = PhysicsMaterial.new()
		body.physics_material_override.bounce = 0.3
		body.transform = Transform3D(Basis(x, n, z), TableGeometry.surface_point(p))
		var shape := BoxShape3D.new()
		shape.size = Vector3(WIDTH, HEIGHT, THICK)
		var collider := CollisionShape3D.new()
		collider.shape = shape
		collider.position.y = HEIGHT * 0.5
		body.add_child(collider)
		var face := MeshInstance3D.new()
		var mesh := BoxMesh.new()
		mesh.size = shape.size
		face.mesh = mesh
		face.position.y = HEIGHT * 0.5
		face.material_override = face_material
		body.add_child(face)
		body.set_meta("bank", self)
		body.set_meta("index", i)
		add_child(body)
		_targets.append(body)
		_down.append(false)
		_rest_positions.append(body.position)
		# Slot frame left visible when the target is down.
		var slot := MeshInstance3D.new()
		var slot_mesh := BoxMesh.new()
		slot_mesh.size = Vector3(WIDTH + 0.006, 0.002, THICK + 0.006)
		slot.mesh = slot_mesh
		slot.transform = body.transform.translated_local(Vector3(0, 0.001, 0))
		slot.material_override = metal
		add_child(slot)


func target_hit(index: int, ball: Ball) -> void:
	if _down[index]:
		return
	_down[index] = true
	var body := _targets[index]
	body.get_child(0).set_deferred("disabled", true)
	body.position = _rest_positions[index] - body.transform.basis.y * (HEIGHT + 0.002)
	target_down.emit(ball, index)
	if not _down.has(false):
		bank_complete.emit(ball)
		_reset_timer = reset_delay


func down_count() -> int:
	return _down.count(true)


## Lamps show a bank's progress through this.
func lit_count() -> int:
	return down_count()


func all_down() -> bool:
	return not _down.has(false)


func _physics_process(delta: float) -> void:
	if _reset_timer < 0.0:
		return
	_reset_timer -= delta
	if _reset_timer > 0.0:
		return
	if hold_down.is_valid() and hold_down.call():
		_reset_timer = 0.25
		return
	# Do not raise a target into a ball.
	if balls_provider.is_valid():
		for ball in balls_provider.call():
			for body in _targets:
				if ball.global_position.distance_to(to_global(_rest_positions[_targets.find(body)])) < 0.03:
					_reset_timer = 0.25
					return
	reset()


## Raise the bank after a game or once the playfield above it is clear.
func reset() -> void:
	for i in _targets.size():
		if not _down[i]:
			continue
		_down[i] = false
		_targets[i].position = _rest_positions[i]
		_targets[i].get_child(0).set_deferred("disabled", false)
	_reset_timer = -1.0
