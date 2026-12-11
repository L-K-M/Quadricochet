class_name ComputerPlayer
extends RefCounted
## A computer seat. It only presses its own seat's three actions, like a
## person: it watches balls entering its flipper zone and flips the side the
## ball is on, and plunges after a short, varying hold.

enum Level { EASY, NORMAL, HARD }

## Reaction delay and the zone it watches, per level.
const REACTION := {Level.EASY: 0.09, Level.NORMAL: 0.045, Level.HARD: 0.02}
const ZONE_U := {Level.EASY: 0.17, Level.NORMAL: 0.2, Level.HARD: 0.23}
const HOLD := 0.16

var seat := 1
var level := Level.NORMAL
var _to_bats := Transform2D.IDENTITY
## A stroke includes time for the spring to return the bat before the bot
## aims again. A ball that stays in range cannot keep the bat raised forever.
var _stroke_left := {"left": 0.0, "right": 0.0}
var _seen := {"left": -1.0, "right": -1.0}
var _launch_hold := 0.0
var _launch_target := 0.6
var _launch_count := 0


func _init(p_seat: int, p_level := Level.NORMAL, lower_frame := Transform2D.IDENTITY) -> void:
	_to_bats = lower_frame.inverse()
	seat = p_seat
	level = p_level


func actions(balls: Array, delta: float) -> Dictionary:
	var want := {"left": false, "right": false}
	var zone: float = ZONE_U[level]
	for ball: Ball in balls:
		var p := Vector2(ball.global_position.x, ball.global_position.z)
		if TableGeometry.seat_at(p.x, p.y) != seat:
			continue
		var l := _to_bats * TableGeometry.world_to_local(seat, p)
		if l.x < 0.02 or l.x > zone or absf(l.y) > 0.2:
			continue
		var velocity := TableGeometry.reflect(seat, Vector2(ball.linear_velocity.x, ball.linear_velocity.z))
		var v := _to_bats.basis_xform(velocity)
		# Flip at balls coming down, or slow ones sitting on a flipper.
		if v.x > 0.15 and v.length() > 0.3:
			continue
		var local_side := "pos" if l.y > 0.0 else "neg"
		want[_player_side(local_side)] = true
	var out := {"left": false, "right": false, "launch": false}
	for side in ["left", "right"]:
		var remaining := maxf(0.0, _stroke_left[side] - delta)
		_stroke_left[side] = remaining
		if remaining > 0.0:
			out[side] = remaining > Flipper.DOWN_TIME
			continue
		if not want[side]:
			_seen[side] = -1.0
			continue
		_seen[side] = maxf(0.0, _seen[side]) + delta
		if _seen[side] >= REACTION[level]:
			_seen[side] = -1.0
			_stroke_left[side] = HOLD + Flipper.DOWN_TIME
			out[side] = true
	return out


## Hold launch while a ball waits in this seat's lane, then release.
func launch(ball_waiting: bool, delta: float) -> bool:
	if not ball_waiting:
		_launch_hold = 0.0
		return false
	_launch_hold += delta
	if _launch_hold >= _launch_target:
		_launch_hold = 0.0
		_launch_count += 1
		# Vary the plunge strength deterministically from shot to shot.
		_launch_target = 0.45 + 0.35 * fmod(float(_launch_count * 7 + seat * 3) * 0.37, 1.0)
		return false
	return true


func _player_side(local_side: String) -> String:
	var positive_is_right := not TableGeometry.is_mirrored(seat)
	if local_side == "pos":
		return "right" if positive_is_right else "left"
	return "left" if positive_is_right else "right"
