class_name Flipper
extends AnimatableBody3D
## A kinematic flipper bat hinged on its pocket collar.
##
## The bat is moved by setting its transform every physics tick; Jolt derives
## the kinematic velocity from that motion, so the ball is struck by a real
## contact with the moving rubber rather than an applied impulse.

const BASE_RADIUS := 0.0135
const TIP_RADIUS := 0.0085
const HEIGHT := 0.022
## Full stroke in 45 ms up, a slower return under the spring.
const STROKE := deg_to_rad(55.0)
const UP_TIME := 0.045
const DOWN_TIME := 0.07

var seat := 1
var length := 0.085
var pressed := false
## 0 at rest, 1 fully raised.
var progress := 0.0

var _pivot := Vector3.ZERO
var _axis := Vector3.UP
var _rest_basis := Basis.IDENTITY
var _stroke_sign := 1.0


## `pivot` and `rest_tip` are world points on the surface; `inward` is the
## pocket's uphill direction, used to pick the stroke direction.
func setup(p_seat: int, pivot: Vector3, rest_tip: Vector3, axis: Vector3, inward: Vector3,
		body_material: Material, rubber_material: Material) -> void:
	seat = p_seat
	_pivot = pivot
	_axis = axis.normalized()
	var along := (rest_tip - pivot)
	along -= _axis * along.dot(_axis)
	length = along.length()
	along = along.normalized()
	var side := _axis.cross(along).normalized()
	# Local x runs along the bat, y along the hinge axis.
	_rest_basis = Basis(along, _axis, -side)
	# Raise the tip toward the table: pick the rotation that increases the
	# tip's inward component.
	var test := along.rotated(_axis, 0.3)
	_stroke_sign = 1.0 if test.dot(inward) > along.dot(inward) else -1.0
	sync_to_physics = false
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.friction = 0.6
	physics_material_override.bounce = 0.5
	var outline := MeshKit.tapered_stadium(length, BASE_RADIUS, TIP_RADIUS)
	var shape := ConvexPolygonShape3D.new()
	shape.points = MeshKit.extrude_points(outline, HEIGHT)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	add_child(collider)
	# Cream plastic bat with a red rubber band around it, as in the concept.
	var bat := MeshInstance3D.new()
	bat.mesh = MeshKit.extrude(MeshKit.tapered_stadium(length, BASE_RADIUS - 0.003, TIP_RADIUS - 0.0025), HEIGHT + 0.001, 0.0)
	bat.material_override = body_material
	add_child(bat)
	var rubber := MeshInstance3D.new()
	rubber.mesh = MeshKit.extrude(outline, HEIGHT * 0.86, HEIGHT * 0.18)
	rubber.material_override = rubber_material
	add_child(rubber)
	var cap := MeshInstance3D.new()
	var cap_mesh := CylinderMesh.new()
	cap_mesh.top_radius = 0.0045
	cap_mesh.bottom_radius = 0.0075
	cap_mesh.height = 0.004
	cap.mesh = cap_mesh
	cap.position = Vector3(0, HEIGHT + 0.003, 0)
	cap.material_override = MeshKit.material(Color(0.8, 0.8, 0.82), 1.0, 0.2)
	add_child(cap)
	_apply(0.0)


func _physics_process(delta: float) -> void:
	var target := 1.0 if pressed else 0.0
	if progress < target:
		progress = minf(target, progress + delta / UP_TIME)
	elif progress > target:
		progress = maxf(target, progress - delta / DOWN_TIME)
	_apply(progress)


func _apply(p: float) -> void:
	var angle := _stroke_sign * STROKE * p
	global_transform = Transform3D(_rest_basis.rotated(_axis, angle), _pivot)


## World position of the tip centre at the current angle.
func tip_position() -> Vector3:
	return global_transform * Vector3(length, HEIGHT * 0.5, 0.0)
