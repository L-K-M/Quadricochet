class_name Saucer
extends Node3D
## A lock saucer: a shallow cup a slow ball drops into. The game decides
## what happens to a captured ball: kick it straight back out, or lock it.
## Locked balls are moved into the lock mechanism under the playfield
## (frozen, without collision) until multiball releases them one at a time.

signal captured(ball: Ball)

const CAPTURE_RADIUS := 0.02
const CAPTURE_SPEED := 1.1
const SETTLE_TIME := 0.35
const KICK_SPEED := 1.7
const RELEASE_GAP := 0.25

var balls_provider: Callable
var lamp: OmniLight3D
var _point := Vector3.ZERO
var _normal := Vector3.UP
var _kick_dir := Vector3.ZERO
## The ball sitting in the cup, waiting for the game's decision.
var _settling: Ball = null
var _settle_timer := 0.0
var _locked: Array[Ball] = []
var _release_queue: Array[Ball] = []
var _release_timer := 0.0
var _ignore := {}


## `kick_toward` is the world xz direction the eject kicker fires.
func setup(p: Vector2, kick_toward: Vector2, metal: Material, hole: Material) -> void:
	_point = TableGeometry.surface_point(p)
	_normal = TableGeometry.surface_normal(p.x, p.y)
	var dir := Vector3(kick_toward.x, 0.0, kick_toward.y).normalized()
	_kick_dir = (dir - _normal * dir.dot(_normal)).normalized()
	transform = Transform3D(Walls.upright(_normal), _point)
	var rim := MeshInstance3D.new()
	var torus := TorusMesh.new()
	torus.inner_radius = 0.017
	torus.outer_radius = 0.024
	rim.mesh = torus
	rim.scale = Vector3(1, 0.35, 1)
	rim.position.y = 0.0015
	rim.material_override = metal
	add_child(rim)
	var cup := MeshInstance3D.new()
	var disc := CylinderMesh.new()
	disc.top_radius = 0.017
	disc.bottom_radius = 0.017
	disc.height = 0.001
	cup.mesh = disc
	cup.position.y = 0.0006
	cup.material_override = hole
	add_child(cup)
	lamp = OmniLight3D.new()
	lamp.light_energy = 0.0
	lamp.omni_range = 0.1
	lamp.position.y = 0.02
	add_child(lamp)


func locked_count() -> int:
	return _locked.size()


func locked_balls() -> Array[Ball]:
	return _locked


func is_busy() -> bool:
	return _settling != null or not _release_queue.is_empty()


## True while locked balls are still waiting to be kicked out.
func is_releasing() -> bool:
	return not _release_queue.is_empty()


## True for a ball in the cup, locked, or waiting to be released.
func holds(ball: Ball) -> bool:
	return ball == _settling or _locked.has(ball) or _release_queue.has(ball)


## Kick the waiting ball back into play.
func eject(ball: Ball) -> void:
	if ball == _settling:
		_settling = null
	_kick(ball)


## Keep the waiting ball in the lock mechanism.
func lock(ball: Ball) -> void:
	if ball == _settling:
		_settling = null
	ball.freeze = true
	ball.collision_layer = 0
	ball.collision_mask = 0
	ball.visible = false
	ball.global_position = _point - _normal * (0.06 + 0.03 * float(_locked.size()))
	_locked.append(ball)


## Forget every ball (between matches; the game frees the balls).
func reset() -> void:
	_settling = null
	_locked.clear()
	_release_queue.clear()
	_ignore.clear()


## Release every locked ball, one at a time.
func release_all() -> void:
	_release_queue.append_array(_locked)
	_locked.clear()
	_release_timer = 0.0


func _kick(ball: Ball) -> void:
	ball.freeze = false
	ball.collision_layer = 1
	ball.collision_mask = 1
	ball.visible = true
	ball.global_position = _point + _normal * TableGeometry.BALL_RADIUS + _kick_dir * 0.025
	ball.linear_velocity = _kick_dir * KICK_SPEED
	ball.angular_velocity = Vector3.ZERO
	# Do not recapture the ball while it climbs out of the cup.
	_ignore[ball] = 0.4


func _physics_process(delta: float) -> void:
	for ball in _ignore.keys():
		_ignore[ball] -= delta
		if _ignore[ball] <= 0.0:
			_ignore.erase(ball)
	if not _release_queue.is_empty():
		_release_timer -= delta
		if _release_timer <= 0.0:
			_kick(_release_queue.pop_front())
			_release_timer = RELEASE_GAP
	if _settling:
		if not is_instance_valid(_settling):
			_settling = null
			return
		_settling.linear_velocity = Vector3.ZERO
		_settling.angular_velocity = Vector3.ZERO
		_settling.global_position = _point + _normal * TableGeometry.BALL_RADIUS * 0.6
		_settle_timer -= delta
		if _settle_timer <= 0.0:
			captured.emit(_settling)
		return
	if not balls_provider.is_valid():
		return
	for ball: Ball in balls_provider.call():
		if _ignore.has(ball) or ball.freeze:
			continue
		var offset := ball.global_position - _point
		offset -= _normal * offset.dot(_normal)
		if offset.length() < CAPTURE_RADIUS and ball.linear_velocity.length() < CAPTURE_SPEED:
			_settling = ball
			_settle_timer = SETTLE_TIME
			return
