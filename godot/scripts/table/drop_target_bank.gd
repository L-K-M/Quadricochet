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
## A struck target falls once the ball has rebounded from it, or after this
## long at the latest. A touch is reported just before the solver resolves
## the impact; dropping the target at once let the ball roll straight on.
const FALL_DELAY := 0.04
## A gravestone's straight sides rise to this share of HEIGHT; a segmental
## arch rounds off the rest, so a dropped stone sinks out of sight.
const SHOULDER := 0.62

## The outline of each target. Set before setup().
enum Face { PLAIN, GRAVESTONE }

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
var face := Face.PLAIN
## Struck targets waiting to fall: index -> {"ball": Ball, "age": float}.
var _struck := {}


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
		# The collider stays the body's first child; target_hit disables it.
		var collider := CollisionShape3D.new()
		var view := MeshInstance3D.new()
		if face == Face.GRAVESTONE:
			collider.shape = _gravestone_shape()
			view.mesh = _gravestone_mesh()
		else:
			var shape := BoxShape3D.new()
			shape.size = Vector3(WIDTH, HEIGHT, THICK)
			collider.shape = shape
			collider.position.y = HEIGHT * 0.5
			var mesh := BoxMesh.new()
			mesh.size = shape.size
			view.mesh = mesh
			view.position.y = HEIGHT * 0.5
		body.add_child(collider)
		view.material_override = face_material
		body.add_child(view)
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


## A round-topped stone in the target's x (width) and y (height) plane,
## given as (x, -y) so MeshKit can extrude it through the thickness.
static func _gravestone_outline() -> PackedVector2Array:
	var half := WIDTH * 0.5
	var shoulder := HEIGHT * SHOULDER
	var rise := HEIGHT - shoulder
	var radius := (half * half + rise * rise) / (2.0 * rise)
	var centre := HEIGHT - radius
	var start := atan2(shoulder - centre, half)
	var out := PackedVector2Array([Vector2(-half, 0.0), Vector2(half, 0.0)])
	for i in 9:
		var a := lerpf(start, PI - start, float(i) / 8.0)
		out.append(Vector2(cos(a) * radius, -(sin(a) * radius + centre)))
	return out


## Turns MeshKit's extrusion (outline in x-z, thickness along y) upright:
## the outline's -z becomes height and the thickness runs along z.
const _UPRIGHT := Basis(Vector3(1, 0, 0), Vector3(0, 0, 1), Vector3(0, -1, 0))


static func _gravestone_shape() -> ConvexPolygonShape3D:
	var points := PackedVector3Array()
	for p in MeshKit.extrude_points(_gravestone_outline(), THICK * 0.5, -THICK * 0.5):
		points.append(_UPRIGHT * p)
	var shape := ConvexPolygonShape3D.new()
	shape.points = points
	return shape


## MeshKit caps only one end of an extrusion; a second copy turned half
## round about the stone's vertical axis supplies the other face.
static func _gravestone_mesh() -> ArrayMesh:
	var slab := MeshKit.extrude(_gravestone_outline(), THICK * 0.5, -THICK * 0.5)
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.append_from(slab, 0, Transform3D(_UPRIGHT, Vector3.ZERO))
	st.append_from(slab, 0, Transform3D(Basis(Vector3.UP, PI) * _UPRIGHT, Vector3.ZERO))
	return st.commit()


func target_hit(index: int, ball: Ball) -> void:
	if _down[index] or _struck.has(index):
		return
	_struck[index] = {"ball": ball, "age": 0.0}


func _fall(index: int, ball: Ball) -> void:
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
	for index: int in _struck.keys():
		var hit: Dictionary = _struck[index]
		hit["age"] += delta
		var ball: Variant = hit["ball"]
		# A ball taken off the table before its hit resolved (by service
		# recovery) leaves the target standing.
		if not is_instance_valid(ball):
			_struck.erase(index)
			continue
		# The target faces along its body's z axis.
		var approaching := (ball as Ball).linear_velocity.dot(_targets[index].global_transform.basis.z) < 0.0
		if approaching and hit["age"] < FALL_DELAY:
			continue
		_struck.erase(index)
		_fall(index, ball)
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
	_struck.clear()
	for i in _targets.size():
		if not _down[i]:
			continue
		_down[i] = false
		_targets[i].position = _rest_positions[i]
		_targets[i].get_child(0).set_deferred("disabled", false)
	_reset_timer = -1.0
