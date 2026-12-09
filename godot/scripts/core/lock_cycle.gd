class_name LockCycle
extends RefCounted
## One corner's lock, after PLAN.md 2.5 and 2.6 and the web build's
## src/core/lock.ts: Dark -> Lit -> OneHeld -> Releasing -> Cooldown -> Dark.
##
## A completed drop bank opens admission for WINDOW seconds. The first
## capture holds its ball for at most FIRST_BALL_TIME (and never past the
## admission window); the second starts multiball. Either way the lock
## releases its balls and cools down before it can be lit again. Timers
## count seconds of play: the game advances them only while the match
## runs, so pause freezes them.
##
## Simplification: the Godot table decides admission when a ball settles
## in the saucer, so there are no pending reservations or metering pocket.

enum State { DARK, LIT, ONE_HELD, RELEASING, COOLDOWN }

const WINDOW := 20.0
const FIRST_BALL_TIME := 12.0
const COOLDOWN_TIME := 15.0

var state := State.DARK
var _window := 0.0
var _first := 0.0
var _cooldown := 0.0


## A completed bank lights a dark lock. Returns false when the lock is
## already busy: a later bank does not extend or rearm it.
func light() -> bool:
	if state != State.DARK:
		return false
	state = State.LIT
	_window = WINDOW
	return true


## True while the lock admits a ball.
func is_open() -> bool:
	return state == State.LIT or state == State.ONE_HELD


## Remaining time to sink a ball before admission closes.
func seconds_open() -> float:
	if state == State.ONE_HELD:
		return minf(_window, _first)
	return _window if state == State.LIT else 0.0


## Record an admitted capture. Returns true when it starts multiball.
func capture() -> bool:
	assert(is_open(), "capture into a closed lock")
	if state == State.LIT:
		state = State.ONE_HELD
		_first = FIRST_BALL_TIME
		return false
	state = State.RELEASING
	return true


## The lock mechanism has released every ball it held.
func released() -> void:
	assert(state == State.RELEASING, "release outside a release")
	state = State.COOLDOWN
	_cooldown = COOLDOWN_TIME


## Advance the timers. Returns true on the step a deadline orders the held
## first ball out (no multiball bonus).
func advance(delta: float) -> bool:
	match state:
		State.LIT:
			_window -= delta
			if _window <= 0.0:
				state = State.DARK
		State.ONE_HELD:
			_window -= delta
			_first -= delta
			if minf(_window, _first) <= 0.0:
				state = State.RELEASING
				return true
		State.COOLDOWN:
			_cooldown -= delta
			if _cooldown <= 0.0:
				state = State.DARK
	return false
