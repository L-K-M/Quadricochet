class_name Kickback
extends Node3D
## An outlane kickback: a coil-driven plunger at the foot of the outer
## outlane. While lit, a ball dropping onto its switch is fired straight
## back up the outlane into play, and the kickback goes dark until the
## table relights it. Unlit, the ball rolls over the flush plunger and
## drains as usual.

signal fired(ball: Ball)

const KICK_SPEED := 2.1
## A ball already climbing the lane faster than this is left alone.
const CLIMBING := 0.25
const STROKE_TIME := 0.12

var armed := true
var _up := Vector3.FORWARD
var _normal := Vector3.UP
var _tip: MeshInstance3D
var _lamp: StandardMaterial3D
var _stroke := 0.0


## `at` is the seat-local switch point in the outlane and `up_lane` the
## seat-local direction back up it.
func setup(table: Table, seat: int, at: Vector2, up_lane: Vector2) -> void:
	name = "Kickback%d" % seat
	var p := table.L(seat, at.x, at.y)
	_normal = TableGeometry.surface_normal(p.x, p.y)
	var toward := table.L(seat, at.x + up_lane.x, at.y + up_lane.y) - p
	_up = Vector3(toward.x, 0.0, toward.y)
	_up = (_up - _normal * _up.dot(_normal)).normalized()
	var across := _normal.cross(_up).normalized()
	var frame := Transform3D(Basis(across, _normal, _up), TableGeometry.surface_point(p))
	transform = frame
	var area := Area3D.new()
	area.position = Vector3(0.0, TableGeometry.BALL_RADIUS, 0.0)
	var shape := SphereShape3D.new()
	shape.radius = 0.014
	var collider := CollisionShape3D.new()
	collider.shape = shape
	area.add_child(collider)
	area.monitorable = false
	area.body_entered.connect(func(body: Node3D) -> void:
		if body is Ball:
			_try_fire(body))
	add_child(area)
	# A slotted steel plate flush with the board, and the rubber-capped
	# plunger tip that rises out of it when the coil fires.
	var plate := BoxMesh.new()
	plate.size = Vector3(0.016, 0.0012, 0.034)
	table.add_mesh(plate, frame.translated_local(Vector3(0.0, 0.0006, -0.006)), table.palette.steel)
	_tip = MeshInstance3D.new()
	var tip := BoxMesh.new()
	tip.size = Vector3(0.012, 0.008, 0.006)
	_tip.mesh = tip
	_tip.material_override = table.palette.rubber
	_tip.add_to_group(Batcher.MOVING)
	add_child(_tip)
	# An arrow insert up the lane shows when the kickback is lit.
	_lamp = table.palette.insert(Color(1.0, 0.55, 0.12))
	var arrow := PackedVector2Array([Vector2(0.0, 0.016), Vector2(0.008, 0.0), Vector2(-0.008, 0.0)])
	var lamp_view := MeshInstance3D.new()
	lamp_view.mesh = MeshKit.extrude(arrow, 0.0011)
	lamp_view.transform = Transform3D(Basis(Vector3.RIGHT, Vector3.UP, Vector3.BACK), Vector3(0.0, 0.0004, 0.045))
	lamp_view.material_override = _lamp
	add_child(lamp_view)
	_pose()


func _try_fire(ball: Ball) -> void:
	if not armed or ball.linear_velocity.dot(_up) > CLIMBING:
		return
	armed = false
	_stroke = STROKE_TIME
	var along := ball.linear_velocity.dot(_up)
	ball.apply_central_impulse(_up * ball.mass * (KICK_SPEED - along))
	fired.emit(ball)
	_pose()


func arm() -> void:
	armed = true
	_pose()


func reset() -> void:
	armed = true
	_stroke = 0.0
	_pose()


func _physics_process(delta: float) -> void:
	if _stroke > 0.0:
		_stroke = maxf(0.0, _stroke - delta)
		_pose()


func _pose() -> void:
	var rise := sin(_stroke / STROKE_TIME * PI) if _stroke > 0.0 else 0.0
	_tip.position = Vector3(0.0, -0.003 + 0.009 * rise, -0.012 + 0.010 * rise)
	_lamp.emission_energy_multiplier = 3.0 if armed else 0.1
