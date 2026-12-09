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
const SCORE_ATTACK_SECONDS := 90.0
const JACKPOT_GOALS := {&"pop": 3, &"spinner": 3, &"target": 2, &"ramp": 1}
const GOALS_PER_JACKPOT := 3
const JACKPOT_POINTS := 2000
## Score Attack calls one hardware shot at 10, 30, 50 and 70 seconds.
const HURRY_SHOTS := [&"pop", &"target", &"spinner", &"ramp"]
const HURRY_FIRST := 10.0
const HURRY_INTERVAL := 20.0
const HURRY_WINDOW := 15.0
const HURRY_POINTS_PER_SECOND := 100
const POINTS := {
	&"pop": 100,
	&"sling": 25,
	&"target": 250,
	&"bank": 1000,
	&"ramp": 750,
	&"spinner": 100,
	&"multiball": 1000,
}
## Balls allowed on the table at once, locked balls included.
const BALL_CAP := 8
const DRAIN_PENALTY := -1000
const ATTACK_BONUS := 2000

enum Mode { COMPETITIVE, PRACTICE, SCORE_ATTACK }

var mode := Mode.COMPETITIVE
var scores := {1: 0, 2: 0, 3: 0, 4: 0}
var drains := {1: 0, 2: 0, 3: 0, 4: 0}
var elapsed := 0.0
var finished := false
var jackpot_progress := {}
var jackpots := 0
var hurry_collections := 0
var _last_collected_hurry := -1
## Every scoring entry, oldest first: {seat, points, reason}.
var ledger: Array[Dictionary] = []


func _init(p_mode := Mode.COMPETITIVE) -> void:
	mode = p_mode


func duration() -> float:
	match mode:
		Mode.PRACTICE:
			return INF
		Mode.SCORE_ATTACK:
			return SCORE_ATTACK_SECONDS
		_:
			return MATCH_SECONDS


func time_left() -> float:
	return maxf(0.0, duration() - elapsed)


## Advance the clock; returns true on the step the match ends.
func tick(delta: float) -> bool:
	if finished:
		return false
	elapsed += delta
	if elapsed >= duration():
		elapsed = duration()
		finished = true
		return true
	return false


## A feature fired for a ball controlled by `controller` (0 = neutral).
func score_feature(kind: StringName, controller: int) -> int:
	if finished or controller == 0 or not POINTS.has(kind):
		return 0
	var points: int = POINTS[kind]
	_add(controller, points, kind)
	if mode == Mode.SCORE_ATTACK:
		_advance_jackpot(kind, controller)
		if kind == hurry_shot():
			var award := hurry_value()
			_last_collected_hurry = _hurry_index()
			hurry_collections += 1
			_add(controller, award, &"hurry_up")
	return points


func _hurry_index() -> int:
	return floori((elapsed - HURRY_FIRST) / HURRY_INTERVAL)


func hurry_shot() -> StringName:
	if mode != Mode.SCORE_ATTACK or finished:
		return &""
	var index := _hurry_index()
	if index < 0 or index >= HURRY_SHOTS.size() or index == _last_collected_hurry:
		return &""
	if elapsed >= HURRY_FIRST + index * HURRY_INTERVAL + HURRY_WINDOW:
		return &""
	return HURRY_SHOTS[index]


## Each whole second costs one step. An unlit shot has no value.
func hurry_value() -> int:
	if hurry_shot() == &"":
		return 0
	var end := HURRY_FIRST + _hurry_index() * HURRY_INTERVAL + HURRY_WINDOW
	return ceili(end - elapsed) * HURRY_POINTS_PER_SECOND


## A ball drained at `defender`. Returns the entries it produced.
func drain(defender: int, controller: int, attack_eligible: bool) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if finished:
		return out
	drains[defender] += 1
	if mode != Mode.COMPETITIVE:
		return out
	out.append(_add(defender, DRAIN_PENALTY, &"drain"))
	if attack_eligible and controller != 0 and controller != defender:
		out.append(_add(controller, ATTACK_BONUS, &"attack"))
	return out


func _advance_jackpot(kind: StringName, seat: int) -> void:
	if not JACKPOT_GOALS.has(kind) or jackpot_progress.get(kind, 0) == JACKPOT_GOALS[kind]:
		return
	jackpot_progress[kind] = jackpot_progress.get(kind, 0) + 1
	var complete := 0
	for goal in JACKPOT_GOALS:
		if jackpot_progress.get(goal, 0) == JACKPOT_GOALS[goal]:
			complete += 1
	if complete == GOALS_PER_JACKPOT:
		jackpots += 1
		jackpot_progress.clear()
		_add(seat, JACKPOT_POINTS, &"jackpot")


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
