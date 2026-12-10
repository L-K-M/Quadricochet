class_name CaptiveBall
extends Node3D
## A captive ball: a real steel ball in a short covered lane whose mouth is
## narrower than the ball. A playfield ball strikes it at the mouth and the
## captive ball runs up the lane; reaching the switch at the far end scores
## for the ball that struck it. A weak tap rolls back without scoring.
##
## The captive ball is part of the mechanism, not a ball in play: it never
## drains, is never served and does not count toward the ball cap.

signal struck(ball: Ball)

const LENGTH := 0.115
## Clear width inside the lane: the ball plus a little play.
const INNER := 0.031
const WALL_T := 0.006
const WALL_H := 0.03
## The mouth posts leave a gap narrower than the ball (27 mm).
const POST_RADIUS := 0.0045
const MOUTH_GAP := 0.021
## The switch sits this far up the lane from the mouth.
const SWITCH_AT := 0.092
## A strike is credited if the captive ball reaches the switch this soon.
const STRIKE_WINDOW := 1.5

var body: Steel
var _rest := Vector3.ZERO
var _mouth := Vector3.ZERO
var _inward := Vector3.FORWARD
var _across := Vector3.RIGHT
var _striker: Ball = null
var _strike_age := 0.0
var _at_switch := false


## `mouth` is the seat-local centre of the mouth line, `inward` the
## seat-local direction up the lane. Walls are added to `table`.
func setup(table: Table, seat: int, mouth: Vector2, inward: Vector2, steel: Material) -> void:
	name = "Captive%d" % seat
	var dir := inward.normalized()
	var side := Vector2(-dir.y, dir.x)
	var half := INNER * 0.5 + WALL_T * 0.5
	var back := mouth + dir * LENGTH
	var palette := table.palette
	for k: float in [-1.0, 1.0]:
		table.rail(seat, [mouth + side * half * k, back + side * half * k], palette.steel, WALL_T, WALL_H, 0.3)
		Walls.post(table, table.L(seat, mouth.x + side.x * (MOUTH_GAP * 0.5 + POST_RADIUS) * k,
			mouth.y + side.y * (MOUTH_GAP * 0.5 + POST_RADIUS) * k), POST_RADIUS, WALL_H, palette.chrome, palette.rubber, 0.3)
	table.rail(seat, [back + side * (half + WALL_T * 0.5), back - side * (half + WALL_T * 0.5)], palette.steel, WALL_T, WALL_H, 0.2)
	var p_mouth := table.L(seat, mouth.x, mouth.y)
	var n := TableGeometry.surface_normal(p_mouth.x, p_mouth.y)
	var toward := table.L(seat, mouth.x + dir.x, mouth.y + dir.y) - p_mouth
	_inward = Vector3(toward.x, 0.0, toward.y)
	_inward = (_inward - n * _inward.dot(n)).normalized()
	_across = n.cross(_inward).normalized()
	_mouth = TableGeometry.surface_point(p_mouth)
	# Resting against both mouth posts, the ball's centre sits this far up
	# the lane from the post line, so a little of it shows past the mouth.
	var post_offset := MOUTH_GAP * 0.5 + POST_RADIUS
	var reach := TableGeometry.BALL_RADIUS + POST_RADIUS
	_rest = _mouth + _inward * sqrt(reach * reach - post_offset * post_offset) + n * TableGeometry.BALL_RADIUS
	_add_cover(table, n, (_mouth + TableGeometry.surface_point(table.L(seat, back.x, back.y))) * 0.5)
	_add_switch(table, n)
	body = Steel.new()
	body.device = self
	body.name = "CaptiveSteel"
	body.add_to_group(Batcher.MOVING)
	body.mass = TableGeometry.BALL_MASS
	body.continuous_cd = true
	body.physics_material_override = PhysicsMaterial.new()
	body.physics_material_override.friction = 0.2
	body.physics_material_override.bounce = 0.35
	var shape := SphereShape3D.new()
	shape.radius = TableGeometry.BALL_RADIUS
	var collider := CollisionShape3D.new()
	collider.shape = shape
	body.add_child(collider)
	var mesh := SphereMesh.new()
	mesh.radius = TableGeometry.BALL_RADIUS
	mesh.height = TableGeometry.BALL_RADIUS * 2.0
	mesh.radial_segments = 32
	mesh.rings = 16
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.material_override = steel
	body.add_child(view)
	add_child(body)
	reset()


## A clear plastic lid over the lane keeps a hard-struck ball from hopping
## a wall. It is the only part above the walls.
func _add_cover(table: Table, n: Vector3, centre: Vector3) -> void:
	var lid := StaticBody3D.new()
	var y := n
	var z := (_inward - y * _inward.dot(y)).normalized()
	lid.transform = Transform3D(Basis(y.cross(z).normalized(), y, z), centre + n * (WALL_H + 0.002))
	var box := BoxShape3D.new()
	box.size = Vector3(INNER + 2.0 * WALL_T, 0.003, LENGTH)
	var collider := CollisionShape3D.new()
	collider.shape = box
	lid.add_child(collider)
	var view := MeshInstance3D.new()
	var mesh := BoxMesh.new()
	mesh.size = box.size
	view.mesh = mesh
	view.material_override = table.palette.clear_plastic
	view.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	lid.add_child(view)
	table.add_child(lid)


func _add_switch(table: Table, n: Vector3) -> void:
	var at := _mouth + _inward * SWITCH_AT + n * TableGeometry.BALL_RADIUS
	var area := Area3D.new()
	area.transform = Transform3D(Basis(_across, n, _inward), at)
	var shape := BoxShape3D.new()
	shape.size = Vector3(INNER - 0.006, 0.02, 0.01)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	area.add_child(collider)
	area.monitorable = false
	area.body_entered.connect(func(entered: Node3D) -> void:
		if entered == body:
			_reached_switch())
	area.body_exited.connect(func(left: Node3D) -> void:
		if left == body:
			_at_switch = false)
	add_child(area)
	# The switch blade and the target plate on the back wall.
	var plate := BoxMesh.new()
	plate.size = Vector3(INNER - 0.004, 0.02, 0.003)
	var back := _mouth + _inward * (LENGTH - WALL_T * 0.5 - 0.002) + n * 0.012
	table.add_mesh(plate, Transform3D(Basis(_across, n, _inward), back), table.palette.cream_plastic)


## The captive ball's body. A playfield ball that touches it (Ball.touched,
## routed through Game like a target hit) latches as the striker.
class Steel extends RigidBody3D:
	var device: CaptiveBall

	func ball_hit(ball: Ball) -> void:
		device._striker = ball
		device._strike_age = 0.0


func _reached_switch() -> void:
	if _at_switch:
		return
	_at_switch = true
	if _striker != null and is_instance_valid(_striker) and _strike_age <= STRIKE_WINDOW:
		struck.emit(_striker)
	_striker = null


func _physics_process(delta: float) -> void:
	_strike_age += delta
	# A safety net for a solver failure: the walls, posts and lid keep the
	# ball in its lane, so it never normally leaves this box. If it does,
	# the mechanism is serviced back to rest rather than left loose.
	var local := body.global_position - _mouth
	var along := local.dot(_inward)
	if absf(local.dot(_across)) > INNER or along < -0.02 or along > LENGTH + 0.02:
		reset()


func reset() -> void:
	if body == null:
		return
	body.global_position = _rest
	body.linear_velocity = Vector3.ZERO
	body.angular_velocity = Vector3.ZERO
	_striker = null
	_at_switch = false
