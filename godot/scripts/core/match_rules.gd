class_name MatchRules
extends RefCounted
## Scoring and match state, free of physics so it can be tested headless.
##
## Rules carried over from PLAN.md section 2: everyone plays at once for
## three minutes; features score for the seat whose flipper last struck the
## ball; a drain costs its corner 1000 and pays 2000 to the opponent whose
## flipper shot caused it; the drained ball is served again from the
## defender's own shooter.

const MATCH_SECONDS := 180.0
const POINTS := {
	&"pop": 100,
	&"sling": 25,
	&"target": 250,
	&"bank": 1000,
	&"ramp": 750,
	&"spinner": 25,
	&"saucer": 250,
	&"lock": 500,
	&"multiball": 1000,
}
## Balls allowed on the table at once, locked balls included.
const BALL_CAP := 8
const DRAIN_PENALTY := -1000
const ATTACK_BONUS := 2000

enum Mode { COMPETITIVE, PRACTICE }

var mode := Mode.COMPETITIVE
var scores := {1: 0, 2: 0, 3: 0, 4: 0}
var drains := {1: 0, 2: 0, 3: 0, 4: 0}
## A completed drop bank lights that corner's lock for one capture.
var lock_lit := {1: false, 2: false, 3: false, 4: false}
var elapsed := 0.0
var finished := false
## Every scoring entry, oldest first: {seat, points, reason}.
var ledger: Array[Dictionary] = []


func _init(p_mode := Mode.COMPETITIVE) -> void:
	mode = p_mode


func time_left() -> float:
	if mode == Mode.PRACTICE:
		return INF
	return maxf(0.0, MATCH_SECONDS - elapsed)


## Advance the clock; returns true on the step the match ends.
func tick(delta: float) -> bool:
	if finished:
		return false
	elapsed += delta
	if mode == Mode.COMPETITIVE and elapsed >= MATCH_SECONDS:
		finished = true
		return true
	return false


## A feature fired for a ball controlled by `controller` (0 = neutral).
func score_feature(kind: StringName, controller: int) -> int:
	if finished or controller == 0 or not POINTS.has(kind):
		return 0
	var points: int = POINTS[kind]
	_add(controller, points, kind)
	return points


## A ball drained at `defender`. Returns the entries it produced.
func drain(defender: int, controller: int, attack_eligible: bool) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if finished:
		return out
	drains[defender] += 1
	if mode == Mode.PRACTICE:
		return out
	out.append(_add(defender, DRAIN_PENALTY, &"drain"))
	if attack_eligible and controller != 0 and controller != defender:
		out.append(_add(controller, ATTACK_BONUS, &"attack"))
	return out


## Seats sharing the highest score (a tie is a shared win).
func winners() -> Array[int]:
	var best := -INF
	var out: Array[int] = []
	for seat in scores:
		var s: int = scores[seat]
		if s > best:
			best = s
			out = [seat]
		elif s == best:
			out.append(seat)
	return out


func _add(seat: int, points: int, reason: StringName) -> Dictionary:
	scores[seat] += points
	var entry := {"seat": seat, "points": points, "reason": reason}
	ledger.append(entry)
	return entry
