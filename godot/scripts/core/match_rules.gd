class_name MatchRules
extends RefCounted
## Scoring and match state, free of physics so it can be tested headless.
##
## Rules carried over from PLAN.md section 2: everyone plays at once for
## three minutes; features score for the seat whose flipper last struck the
## ball; a drain costs its corner 1000 and pays 2000 to the opponent whose
## flipper shot caused it; the drained ball is served again from the
## defender's own shooter.
##
## The table's own rules (its adventure, Score Attack goals and hurry-up
## shots) come from a TableRules record; the default is Midnight Salvage.

const MATCH_SECONDS := 180.0
const SCORE_ATTACK_SECONDS := 90.0
const GOALS_PER_JACKPOT := 3
const JACKPOT_POINTS := 2000
## Score Attack calls one of the table's shots at 10, 30, 50 and 70 seconds.
const HURRY_FIRST := 10.0
const HURRY_INTERVAL := 20.0
const HURRY_WINDOW := 15.0
const HURRY_POINTS_PER_SECOND := 100
## How long a hero-toy beat remains active after its physical switch.
const HERO_SHOW_SECONDS := 4.0
## Every table's scoring features. Shared hardware scores the same on every
## table (PLAN.md 2.4); the newer devices follow the same scale.
const POINTS := {
	&"pop": 100,
	&"sling": 25,
	&"target": 250,
	&"bank": 1000,
	&"ramp": 750,
	&"spinner": 100,
	&"multiball": 1000,
	&"rollover": 100,
	&"glyphs": 1000,
	&"captive": 500,
	&"scoop": 750,
	&"kickback": 50,
	&"standup": 200,
	&"rivets": 1000,
	&"crypt": 750,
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
## The table being played.
var table: TableRules
## Next uncompleted adventure beat index for each seat.
var adventure_steps := {1: 0, 2: 0, 3: 0, 4: 0}
## Hits made toward the current beat when it needs more than one.
var adventure_hits := {1: 0, 2: 0, 3: 0, 4: 0}
## Completed adventure jackpots by seat.
var adventure_jackpots := {1: 0, 2: 0, 3: 0, 4: 0}
var adventure_jackpot_total := 0
var _hero_show := {}

## A seat physically completed one adventure beat. `stage` is the beat
## completed, not the next objective; `final` is true for the jackpot beat.
signal adventure_beat(seat: int, stage: StringName, final: bool, expires_at: float)


func _init(p_mode := Mode.COMPETITIVE, p_table: TableRules = null) -> void:
	mode = p_mode
	table = p_table if p_table != null else TableRules.midnight_salvage()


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
func score_feature(kind: StringName, controller: int, adventure_enabled := true) -> int:
	if finished or controller == 0 or not POINTS.has(kind):
		return 0
	var points: int = POINTS[kind]
	_add(controller, points, kind)
	if adventure_enabled:
		_advance_adventure(kind, controller)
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
	if index < 0 or index >= table.hurry_shots.size() or index == _last_collected_hurry:
		return &""
	if elapsed >= HURRY_FIRST + index * HURRY_INTERVAL + HURRY_WINDOW:
		return &""
	return table.hurry_shots[index]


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


## The next beat this seat must complete.
func adventure_next_stage(seat: int) -> StringName:
	return table.stages[adventure_steps.get(seat, 0)]["id"]


## Per-seat progress in a form a HUD can render without knowing the rules:
## stage/stage_name is the current objective, shot its hardware feature,
## hits/count the progress within a beat that needs repeated hits, and step
## how many beats of the three are already complete.
func adventure_progress(seat: int) -> Dictionary:
	var step: int = adventure_steps.get(seat, 0)
	var stage: Dictionary = table.stages[step]
	return {
		"title": table.title,
		"seat": seat,
		"step": step,
		"steps_total": table.stages.size(),
		"stage": stage["id"],
		"stage_name": stage["name"],
		"shot": stage["shot"],
		"shot_name": table.shot_name(stage["shot"]),
		"hits": adventure_hits.get(seat, 0),
		"count": stage["count"],
		"jackpots": adventure_jackpots.get(seat, 0),
	}


## The active hero-toy show: the last completed beat and seat, while its
## expiry is still in the future on this rules clock. Returns {} after expiry.
func hero_show() -> Dictionary:
	if _hero_show.is_empty() or elapsed >= float(_hero_show["expires_at"]):
		return {}
	var out: Dictionary = _hero_show.duplicate()
	out["remaining"] = float(_hero_show["expires_at"]) - elapsed
	return out


func _advance_adventure(kind: StringName, seat: int) -> void:
	if not adventure_steps.has(seat):
		return
	var step: int = adventure_steps[seat]
	var stage: Dictionary = table.stages[step]
	if stage["shot"] != kind:
		return
	adventure_hits[seat] += 1
	if adventure_hits[seat] < int(stage["count"]):
		return
	adventure_hits[seat] = 0
	var final := step == table.stages.size() - 1
	if final:
		adventure_steps[seat] = 0
		adventure_jackpots[seat] += 1
		adventure_jackpot_total += 1
		_add(seat, table.jackpot_points, table.jackpot_reason)
	else:
		adventure_steps[seat] = step + 1
	var expires := elapsed + HERO_SHOW_SECONDS
	# A second player's ordinary beat cannot interrupt the jackpot reveal.
	if final or not _hero_show.get("final", false) or elapsed >= float(_hero_show.expires_at):
		_hero_show = {
			"seat": seat, "stage": stage["id"], "step": step,
			"final": final, "expires_at": expires,
		}
	adventure_beat.emit(seat, stage["id"], final, expires)


func _advance_jackpot(kind: StringName, seat: int) -> void:
	var goals := table.jackpot_goals
	if not goals.has(kind) or jackpot_progress.get(kind, 0) == goals[kind]:
		return
	jackpot_progress[kind] = jackpot_progress.get(kind, 0) + 1
	var complete := 0
	for goal in goals:
		if jackpot_progress.get(goal, 0) == goals[goal]:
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
