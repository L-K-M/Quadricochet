class_name CrossfireHub
extends Node3D
## The crossover at the centre of the table, where the two crossfire tracks
## cross (PLAN.md 3.2). Both tracks fall gently from their corners' forks to
## this point, the lowest of the routes, so a ball never stalls on a track;
## their floors and walls form the cup. A slow ball reaching it is held a
## moment and then fired by the kicker down the track toward the corner
## `exit_for` names, which also sets the speed it arrives with.

signal kicked(ball: Ball, toward: Vector3)

## Extent of the cup's level floor, inside which a ball belongs to no
## corner's track. Both tracks overlap within about 4 cm of the centre; the
## level floor reaches past the track point beyond that, so the whole
## overlap is level on both.
const RADIUS := 0.053
## A ball rolling through the kicker ring is caught and set on the kicker.
const CAPTURE_RADIUS := 0.0245
const CAPTURE_SPEED := 1.5
## A ball stopped anywhere else on the level floor is caught where it is:
## nothing else would move it.
const REST_SPEED := 0.05
const HOLD_TIME := 0.3
const KICK_SPEED := 1.0
## How high above the cup floor a ball's centre may be to be caught.
const CATCH_HEIGHT := 0.03
## How far out along the exit a kick from off the kicker is aimed, so the
## ball runs down the middle of the track rather than along a wall.
const AIM := 0.15

var balls_provider: Callable
## exit_for(ball) -> Vector3: the direction, along the floor, to kick it.
var exit_for: Callable
var _floor := Vector3.ZERO
var _held: Ball = null
## Where the held ball is kept until the kick: where it was caught.
var _spot := Vector3.ZERO
var _hold := 0.0
var _ignore := {}


## `cup` is the centre of the cup floor.
func setup(cup: Vector3, metal: Material) -> void:
	_floor = cup
	# The kicker: a chrome ring set in the floor where the tracks cross.
	var ring := TorusMesh.new()
	ring.inner_radius = CAPTURE_RADIUS - 0.004
	ring.outer_radius = CAPTURE_RADIUS
	var view := MeshInstance3D.new()
	view.mesh = ring
	view.transform = Transform3D(Basis.IDENTITY.scaled(Vector3(1, 0.3, 1)), cup + Vector3(0, 0.0008, 0))
	view.material_override = metal
	add_child(view)


func holding() -> Ball:
	return _held


## Forget the held ball (between matches; the game frees the balls).
func reset() -> void:
	_held = null
	_ignore.clear()


func _physics_process(delta: float) -> void:
	for ball: Variant in _ignore.keys():
		_ignore[ball] -= delta
		if _ignore[ball] <= 0.0 or not is_instance_valid(ball):
			_ignore.erase(ball)
	if _held:
		if not is_instance_valid(_held):
			_held = null
			return
		_held.linear_velocity = Vector3.ZERO
		_held.angular_velocity = Vector3.ZERO
		_held.global_position = _spot
		_hold -= delta
		if _hold <= 0.0:
			_kick(_held)
		return
	if not balls_provider.is_valid():
		return
	var balls: Array = balls_provider.call()
	for ball: Ball in balls:
		if _ignore.has(ball) or ball.freeze:
			continue
		var offset := ball.global_position - _floor
		# Only a ball riding the cup floor, not one on the playfield below.
		if offset.y < 0.0 or offset.y > CATCH_HEIGHT:
			continue
		var r := Vector2(offset.x, offset.z).length()
		var speed := ball.linear_velocity.length()
		if r < CAPTURE_RADIUS and speed < CAPTURE_SPEED:
			_hold_ball(ball, _floor + Vector3(0, TableGeometry.BALL_RADIUS, 0), balls)
			return
		if r < RADIUS and speed < REST_SPEED:
			_hold_ball(ball, ball.global_position, balls)
			return


## Hold `ball` at `spot`, or where it is if another ball is in the way:
## moving it into another ball would force the two apart, one through the
## thin floor.
func _hold_ball(ball: Ball, spot: Vector3, balls: Array) -> void:
	_held = ball
	_spot = spot
	_hold = HOLD_TIME
	for other: Ball in balls:
		if other != ball and other.global_position.distance_to(spot) < TableGeometry.BALL_RADIUS * 2.0 + 0.002:
			_spot = ball.global_position
			return


func _kick(ball: Ball) -> void:
	_held = null
	var dir: Vector3 = exit_for.call(ball)
	var aim := _floor + dir * AIM - ball.global_position
	aim.y = 0.0
	dir = aim.normalized()
	ball.linear_velocity = dir * KICK_SPEED
	ball.angular_velocity = Vector3.ZERO
	_ignore[ball] = 0.5
	kicked.emit(ball, dir)
