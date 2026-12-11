class_name Diverter
extends AnimatableBody3D
## The motorised flap at a ramp fork (PLAN.md 2.5). It hinges at the cusp
## between the two branches and closes one of them: across the CROSSFIRE
## mouth it turns a ball into the RETURN U-bend, across the RETURN mouth it
## lets the ball run on to the crossfire track. It is moved by its motor
## only; `RampRoutes` never asks it to swing through a ball.

signal swung

enum Route { RETURN, CROSSFIRE }

const OPEN_TIME := 0.1
## Close the admission path between closely spaced shots.
const CLOSE_TIME := 0.035
const HEIGHT := 0.026
const THICKNESS := 0.003
const BARREL_RADIUS := 0.0035
const FLOOR_CLEARANCE := 0.001

## The branch the flap leaves open, or is swinging to open.
var route := Route.RETURN
var _hinge := Vector3.ZERO
var _normal := Vector3.UP
var _length := 0.0
## Tip directions for each route, in the plane of the ramp floor.
var _tips := {}
## 0 = RETURN position, 1 = CROSSFIRE position.
var _pos := 0.0


## `tip_return` is where the tip rests to send balls round the RETURN bend,
## `tip_crossfire` where it rests to send them on to the crossfire track.
func setup(hinge: Vector3, tip_return: Vector3, tip_crossfire: Vector3, normal: Vector3,
		metal: Material) -> void:
	_hinge = hinge
	_normal = normal.normalized()
	var a := tip_return - hinge
	var b := tip_crossfire - hinge
	a -= _normal * a.dot(_normal)
	b -= _normal * b.dot(_normal)
	_length = (a.length() + b.length()) * 0.5
	_tips = {Route.RETURN: a.normalized(), Route.CROSSFIRE: b.normalized()}
	sync_to_physics = false
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.friction = 0.1
	physics_material_override.bounce = 0.2
	var box := BoxShape3D.new()
	box.size = Vector3(_length, HEIGHT, THICKNESS)
	var collider := CollisionShape3D.new()
	collider.shape = box
	collider.position = Vector3(_length * 0.5, HEIGHT * 0.5 + FLOOR_CLEARANCE, 0.0)
	add_child(collider)
	var mesh := BoxMesh.new()
	mesh.size = box.size
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.position = collider.position
	view.material_override = metal
	add_child(view)
	# The hinge barrel rounds off the cusp, where the two branches' outer
	# walls end, so a ball arriving there glances off instead of catching.
	var barrel := CylinderShape3D.new()
	barrel.radius = BARREL_RADIUS
	barrel.height = HEIGHT
	var barrel_collider := CollisionShape3D.new()
	barrel_collider.shape = barrel
	barrel_collider.position.y = HEIGHT * 0.5 + FLOOR_CLEARANCE
	add_child(barrel_collider)
	var barrel_mesh := CylinderMesh.new()
	barrel_mesh.top_radius = BARREL_RADIUS
	barrel_mesh.bottom_radius = BARREL_RADIUS
	barrel_mesh.height = HEIGHT
	barrel_mesh.radial_segments = 12
	var barrel_view := MeshInstance3D.new()
	barrel_view.mesh = barrel_mesh
	barrel_view.position = barrel_collider.position
	barrel_view.material_override = metal
	add_child(barrel_view)
	_apply()


func is_moving() -> bool:
	return not is_equal_approx(_pos, _target())


## Command the motor toward `r`. Each step checks its sweep before moving.
func move_to(r: Route) -> void:
	route = r
	swung.emit()


## Put the flap straight into position (between matches).
func snap(r: Route) -> void:
	route = r
	_pos = _target()
	_apply()


## True when a ball centred at `p` is close enough to the swept sector that
## moving the flap could strike it.
func sweep_blocked(p: Vector3) -> bool:
	var d := p - _hinge
	if not _overlaps_height(d):
		return false
	d -= _normal * d.dot(_normal)
	if d.length() > _length + TableGeometry.BALL_RADIUS + 0.004:
		return false
	var a: Vector3 = _tips[Route.RETURN]
	var b: Vector3 = _tips[Route.CROSSFIRE]
	var span := absf(a.signed_angle_to(b, _normal))
	var from_a := absf(a.signed_angle_to(d, _normal))
	var from_b := absf(b.signed_angle_to(d, _normal))
	if from_a <= span and from_b <= span:
		return true
	# Near either rest line counts too: the flap's own thickness and the
	# ball's radius overlap it there.
	for tip: Vector3 in [a, b]:
		var along := clampf(d.dot(tip), 0.0, _length)
		if d.distance_to(tip * along) < TableGeometry.BALL_RADIUS + 0.003:
			return true
	return false


func tip_position() -> Vector3:
	return global_transform * Vector3(_length, HEIGHT * 0.5, 0.0)


func _target() -> float:
	return 1.0 if route == Route.CROSSFIRE else 0.0


## Advance one motor step only when the flap's next swept volume is clear.
func advance(delta: float, balls: Array) -> void:
	var goal := _target()
	if is_equal_approx(_pos, goal):
		return
	var duration := CLOSE_TIME if route == Route.RETURN else OPEN_TIME
	var next := move_toward(_pos, goal, delta / duration)
	var tip := _direction(next)
	var travel := _length * tip.distance_to(_direction(_pos))
	var clearance := TableGeometry.BALL_RADIUS + THICKNESS * 0.5 + travel
	for ball: Ball in balls:
		var d := ball.global_position - _hinge
		if not _overlaps_height(d):
			continue
		d -= _normal * d.dot(_normal)
		var along := clampf(d.dot(tip), 0.0, _length)
		if d.distance_squared_to(tip * along) <= clearance * clearance:
			return
	_pos = next
	_apply()


func _overlaps_height(offset: Vector3) -> bool:
	var height := offset.dot(_normal)
	var radius := TableGeometry.BALL_RADIUS
	return height + radius >= FLOOR_CLEARANCE and height - radius <= FLOOR_CLEARANCE + HEIGHT


func _direction(progress: float) -> Vector3:
	var a: Vector3 = _tips[Route.RETURN]
	var b: Vector3 = _tips[Route.CROSSFIRE]
	return a.rotated(_normal, a.signed_angle_to(b, _normal) * progress)


func _apply() -> void:
	var x := _direction(_pos)
	var z := x.cross(_normal).normalized()
	global_transform = Transform3D(Basis(x, _normal, z), _hinge)
