class_name Game
extends Node3D
## Match flow: lobby, countdown, play, pause and results.
##
## Physics and rules run in `_physics_process` at the fixed physics rate;
## presentation reads the state in `_process`.

signal state_changed(state: State)
signal scored(seat: int, points: int, reason: StringName, at: Vector3)
## A ball that stopped making progress was taken off the table and queued
## at `seat`'s shooter.
signal recovered(seat: int, at: Vector3)
signal drained(seat: int, at: Vector3)
## A seat left without a ball was served one up its shooter.
signal served(seat: int)
signal multiball(seat: int)
## Forwarded from MatchRules when a physical owned shot completes one of
## the table's adventure beats. `final` marks the jackpot beat.
signal adventure_beat(seat: int, stage: StringName, final: bool, expires_at: float)

enum State { LOBBY, COUNTDOWN, PLAYING, PAUSED, RESUMING, RESULTS }

const COUNTDOWN := 3.0
## Opening launches are staggered by 29 ticks of 240 Hz (PLAN.md 2.1).
const OPENING_STAGGER := 29.0 / 240.0
## A served ball waiting in its lane launches itself after this long.
const SERVE_TIMEOUT := 3.0
## In a match, a seat with no ball in its corner or lane and none on its way
## back for this long is served an extra ball (docs/design/plan.md 1.2).
const SERVICE_WAIT := 4.0
## Time a drained ball spends travelling back to its shooter (PLAN.md 2.6).
const RETURN_DELAY := 2.0
const SCORE_ATTACK_RETURN_DELAY := 0.75
const SCORE_ATTACK_SERVE_TIMEOUT := 1.25
## A live ball that travels less than STUCK_PATH metres in STUCK_TIME
## seconds without ever reaching STUCK_SPEED is stuck (PLAN.md 2.6). The
## port has no search coils yet, so a stuck ball goes straight to the
## service recovery: its body is retired and its token requeued at a
## shooter with its attribution, instead of being pushed by an invisible
## force.
const STUCK_TIME := 5.0
const STUCK_PATH := 0.02
const STUCK_SPEED := 0.03
## A cradle (PLAN.md 2.3): resting on a raised, held flipper below
## CRADLE_SPEED with less than CRADLE_TRAVEL of path length for CRADLE_TIME.
const CRADLE_SPEED := 0.10
const CRADLE_TRAVEL := 0.005
const CRADLE_TIME := 0.5
## A lock needs this many other balls rolling free (PLAN.md 2.6).
const MIN_FREE_BALLS := 2
## New balls fed for multiball, and how long after the start they come up
## the shooter (the stored balls leave the saucer first).
const MULTIBALL_EXTRAS := 2
const MULTIBALL_FEED_DELAY := 0.5

var palette: Palette
var table: Table
var seat_input := SeatInput.new()
var rules := MatchRules.new()
var state := State.LOBBY
var computers := {}
var balls: Array[Ball] = []
## Active player in a solo mode; 0 for competitive play.
var solo_seat := 0
var score_attack_best := 0
var new_score_attack_best := false
var countdown_left := 0.0
## The frozen countdown after a pause; separate from `countdown_left`, which
## a pause during the opening countdown must keep.
var resume_left := 0.0
var opening_order: Array[int] = [1, 2, 3, 4]
var rematches := 0

var _serial := 0
var _lane_wait := {}
## Balls travelling under an apron back to a shooter: [{ball_seat, timer}].
var _returning: Array[Dictionary] = []
var _queued := {1: 0, 2: 0, 3: 0, 4: 0}
## Seconds each seat has been without a ball, for the ball service.
var _empty := {1: 0.0, 2: 0.0, 3: 0.0, 4: 0.0}
var _opening_timer := 0.0
var _opening_next := 0
var _stuck := {}
## ball -> {"at": Vector3, "path": float, "time": float} while it rests on
## a held flipper.
var _cradle := {}
## Each corner's lock (PLAN.md 2.5), by seat.
var locks := {}
var _paused_from := State.PLAYING
## Start timing on the first launch in any mode (PLAN.md 2.1).
var _clock_running := false
var _score_attack_path := ""


func setup(p_palette: Palette, p_table: Table, score_attack_path := "") -> void:
	# The game keeps running its own clock while the tree is paused, so it
	# can count a resume down; the table and balls stay pausable.
	process_mode = Node.PROCESS_MODE_ALWAYS
	palette = p_palette
	table = p_table
	_score_attack_path = score_attack_path
	if not _score_attack_path.is_empty():
		var record := ConfigFile.new()
		if record.load(_score_attack_path) == OK:
			var saved: Variant = record.get_value("score_attack", _best_key(), 0)
			if saved is int:
				score_attack_best = maxi(0, saved)
	_replace_rules(_new_rules(MatchRules.Mode.COMPETITIVE))
	table.balls_provider = func() -> Array: return balls
	table.feature.connect(_on_feature)
	table.spun.connect(_on_spun)
	for seat in TableGeometry.SEATS:
		table.saucers[seat].captured.connect(_on_saucer_captured.bind(seat))
		locks[seat] = LockCycle.new()
	Input.joy_connection_changed.connect(_on_joy_connection_changed)


# --- lobby -----------------------------------------------------------------

## Rules objects are replaced for each match; keep their adventure signal
## forwarded through this stable Game node so presentation connects once.
func _replace_rules(next: MatchRules) -> void:
	if rules != null and rules.adventure_beat.is_connected(_on_rules_adventure_beat):
		rules.adventure_beat.disconnect(_on_rules_adventure_beat)
	rules = next
	rules.adventure_beat.connect(_on_rules_adventure_beat)


func _new_rules(mode: MatchRules.Mode) -> MatchRules:
	return MatchRules.new(mode, table.design.rules)


## Each table keeps its own Score Attack record. Midnight Salvage keeps the
## key it was first saved under.
func _best_key() -> String:
	var id := table.design.id()
	return "best" if id == &"midnight_salvage" else "best_%s" % id


func _on_rules_adventure_beat(seat: int, stage: StringName, final: bool, expires_at: float) -> void:
	adventure_beat.emit(seat, stage, final, expires_at)


## Start a four-seat match; empty seats get computer players.
func start_match() -> void:
	if seat_input.humans() == 0:
		return
	solo_seat = 0
	_replace_rules(_new_rules(MatchRules.Mode.COMPETITIVE))
	_fill_computers()
	opening_order = _rotated_order()
	_reset_table()
	for seat in TableGeometry.SEATS:
		_spawn_in_lane(seat)
	_begin_countdown()


## Four computer players, for attract mode and screenshots.
func start_demo() -> void:
	solo_seat = 0
	_replace_rules(_new_rules(MatchRules.Mode.COMPETITIVE))
	for seat in TableGeometry.SEATS:
		seat_input.assign(seat, SeatInput.Kind.COMPUTER)
	_fill_computers()
	opening_order = _rotated_order()
	_reset_table()
	for seat in TableGeometry.SEATS:
		_spawn_in_lane(seat)
	_begin_countdown()


## Untimed practice for one seat with one ball. The player launches it;
## the competitive opening sequence does not apply (PLAN.md 2.1).
func start_practice(seat: int) -> void:
	_start_solo(seat, MatchRules.Mode.PRACTICE)


## Two balls share one physical shooter. The first auto-launches at the
## buzzer, and the second waits in the trough until the channel clears.
func start_score_attack(seat: int) -> void:
	if seat not in TableGeometry.SEATS or seat_input.kind(seat) not in [SeatInput.Kind.KEYS, SeatInput.Kind.PAD]:
		return
	_start_solo(seat, MatchRules.Mode.SCORE_ATTACK)


func _start_solo(seat: int, mode: MatchRules.Mode) -> void:
	solo_seat = seat
	_replace_rules(_new_rules(mode))
	computers.clear()
	new_score_attack_best = false
	_reset_table()
	_spawn_in_lane(seat)
	opening_order = []
	if mode == MatchRules.Mode.SCORE_ATTACK:
		opening_order.append(seat)
		_returning.append({"seat": seat, "timer": SCORE_ATTACK_RETURN_DELAY})
	_begin_countdown()


func back_to_lobby() -> void:
	get_tree().paused = false
	_reset_table()
	solo_seat = 0
	_replace_rules(_new_rules(MatchRules.Mode.COMPETITIVE))
	# Computers only ever fill seats nobody took, so free them for joining,
	# along with seats whose controller was lost during the match.
	computers.clear()
	var missing := seat_input.missing_seats()
	for seat in TableGeometry.SEATS:
		if seat_input.kind(seat) == SeatInput.Kind.COMPUTER or missing.has(seat):
			seat_input.clear(seat)
	_set_state(State.LOBBY)


func rematch() -> void:
	if rules.mode == MatchRules.Mode.SCORE_ATTACK:
		start_score_attack(solo_seat)
		return
	rematches += 1
	start_match()


## Rotate who launches first between rematches.
func _rotated_order() -> Array[int]:
	var order: Array[int] = [1, 2, 3, 4]
	for i in rematches % 4:
		order.push_back(order.pop_front())
	return order


func _fill_computers() -> void:
	computers.clear()
	for seat in TableGeometry.SEATS:
		if seat_input.kind(seat) == SeatInput.Kind.NONE or seat_input.kind(seat) == SeatInput.Kind.COMPUTER:
			seat_input.assign(seat, SeatInput.Kind.COMPUTER)
			computers[seat] = ComputerPlayer.new(seat, ComputerPlayer.Level.NORMAL, table.lower_frame)


func _begin_countdown() -> void:
	countdown_left = COUNTDOWN
	_opening_next = 0
	_opening_timer = 0.0
	_clock_running = false
	_set_state(State.COUNTDOWN)


func _reset_table() -> void:
	for ball in balls:
		ball.queue_free()
	balls.clear()
	_returning.clear()
	_lane_wait.clear()
	_stuck.clear()
	_cradle.clear()
	_queued = {1: 0, 2: 0, 3: 0, 4: 0}
	_empty = {1: 0.0, 2: 0.0, 3: 0.0, 4: 0.0}
	if table.routes != null:
		table.routes.reset()
	for device in table.devices:
		device.reset()
	for seat in TableGeometry.SEATS:
		locks[seat] = LockCycle.new()
		for f: Flipper in table.flippers[seat].values():
			f.pressed = false
		table.plungers[seat].reset()


# --- simulation ------------------------------------------------------------

func _physics_process(delta: float) -> void:
	if get_tree().paused:
		if state == State.RESUMING:
			resume_left -= delta
			if resume_left <= 0.0:
				get_tree().paused = false
				_set_state(_paused_from)
		return
	match state:
		State.COUNTDOWN:
			countdown_left -= delta
			_drive_seats(delta, false)
			if countdown_left <= 0.0:
				_set_state(State.PLAYING)
		State.PLAYING:
			_opening_launches(delta)
			_drive_seats(delta, true)
			_watch_lanes(delta)
			_watch_drains()
			_watch_returns(delta)
			_watch_service(delta)
			_watch_stuck(delta)
			_watch_locks(delta)
			if not _clock_running:
				_clock_running = solo_seat == 0 or table.plungers[solo_seat].is_firing()
			if _clock_running and rules.tick(delta):
				_finish()
		State.RESULTS:
			_watch_drains()


func _opening_launches(delta: float) -> void:
	if _opening_next >= opening_order.size():
		return
	_opening_timer -= delta
	while _opening_timer <= 0.0 and _opening_next < opening_order.size():
		var seat := opening_order[_opening_next]
		# Opening launches are automatic at fixed, staggered times; a seat
		# cannot fire or hold its opening ball (PLAN.md 2.1).
		table.plungers[seat].auto_launch()
		_lane_wait.erase(seat)
		_opening_next += 1
		_opening_timer += OPENING_STAGGER


func _drive_seats(delta: float, launch_allowed: bool) -> void:
	# Both Score Attack balls can cross the ridge. A single pair of buttons
	# drives the player's left and right bats at every corner. Only the
	# home shooter serves or launches. Read the source actions once, so
	# reaction and plunger timers advance once per physics tick.
	var solo_actions := {}
	if rules.mode == MatchRules.Mode.SCORE_ATTACK:
		solo_actions = _seat_actions(solo_seat, delta)
	for seat in TableGeometry.SEATS:
		var acts: Dictionary
		if not solo_actions.is_empty():
			acts = solo_actions
		elif solo_seat != 0 and seat != solo_seat:
			acts = {"left": false, "right": false, "launch": false}
		else:
			acts = _seat_actions(seat, delta)
		var pair: Dictionary = table.flippers[seat]
		pair["left"].pressed = acts["left"]
		pair["right"].pressed = acts["right"]
		if pair.has("upper_left"):
			pair["upper_left"].pressed = acts["left"]
		if pair.has("upper_right"):
			pair["upper_right"].pressed = acts["right"]
		if launch_allowed and (solo_seat == 0 or solo_seat == seat) and not _awaiting_opening(seat):
			table.plungers[seat].pull(acts["launch"])


func _seat_actions(seat: int, delta: float) -> Dictionary:
	if not computers.has(seat):
		return seat_input.actions(seat)
	var cpu: ComputerPlayer = computers[seat]
	var acts := cpu.actions(balls, delta)
	acts["launch"] = cpu.launch(_ball_waiting(seat), delta)
	return acts


## True until this seat's automatic opening launch has happened.
func _awaiting_opening(seat: int) -> bool:
	return opening_order.slice(_opening_next).has(seat)


func _ball_waiting(seat: int) -> bool:
	for ball in balls:
		if _in_lane(seat, ball):
			return true
	return false


## True while any ball is in the shooter channel, up to the top of its rail;
## only one ball may occupy it at a time (PLAN.md 2.6).
func _channel_occupied(seat: int) -> bool:
	for ball in balls:
		var l := TableGeometry.world_to_local(seat, Vector2(ball.global_position.x, ball.global_position.z))
		if l.y > TableGeometry.ROW_HALF and l.y < TableGeometry.ROW_HALF + TableGeometry.LANE_WIDTH \
				and l.x > -0.05 and l.x < table.lane_top:
			return true
	return false


func _in_lane(seat: int, ball: Ball) -> bool:
	var l := TableGeometry.world_to_local(seat, Vector2(ball.global_position.x, ball.global_position.z))
	return l.y > TableGeometry.ROW_HALF and l.y < TableGeometry.ROW_HALF + TableGeometry.LANE_WIDTH \
		and l.x < 0.2 and l.x > -0.05


## Serve timeout: a ball left resting in its lane launches itself.
func _watch_lanes(delta: float) -> void:
	var timeout := SCORE_ATTACK_SERVE_TIMEOUT if rules.mode == MatchRules.Mode.SCORE_ATTACK else SERVE_TIMEOUT
	for seat in TableGeometry.SEATS:
		if _awaiting_opening(seat):
			continue
		# The clock keeps running while the player charges, so holding the
		# launch button cannot withhold the ball; the timeout then fires the
		# spring at its current compression.
		var waiting := _ball_waiting(seat)
		if not waiting or table.plungers[seat].is_firing():
			_lane_wait.erase(seat)
			continue
		_lane_wait[seat] = _lane_wait.get(seat, 0.0) + delta
		if _lane_wait[seat] >= timeout:
			table.plungers[seat].auto_launch()
			_lane_wait.erase(seat)


func _watch_drains() -> void:
	for ball: Ball in balls.duplicate():
		var seat := Table.is_drained(ball)
		if seat == 0:
			continue
		drained.emit(seat, ball.global_position)
		var entries := rules.drain(seat, ball.controller, ball.attack_eligible)
		for e in entries:
			scored.emit(e["seat"], e["points"], e["reason"], ball.global_position)
		balls.erase(ball)
		_stuck.erase(ball)
		_cradle.erase(ball)
		ball.queue_free()
		# Extra balls from locks retire; base balls are served again.
		if state != State.PLAYING or ball.extra:
			continue
		# Solo play returns every base ball to the active seat.
		var serve_seat := solo_seat if solo_seat != 0 else seat
		_returning.append({"seat": serve_seat, "timer": _return_delay()})


func _return_delay() -> float:
	return SCORE_ATTACK_RETURN_DELAY if rules.mode == MatchRules.Mode.SCORE_ATTACK else RETURN_DELAY


func _watch_returns(delta: float) -> void:
	for r in _returning.duplicate():
		r["timer"] -= delta
		if r["timer"] > 0.0:
			continue
		var seat: int = r["seat"]
		# One ball in a lane at a time; the rest wait in the trough. A held
		# launch button does not block the serve (the ball rolls back onto
		# the drawn plunger), or holding it could withhold the ball forever.
		if _channel_occupied(seat) or table.plungers[seat].is_firing():
			r["timer"] = 0.2
			continue
		_returning.erase(r)
		_spawn_in_lane(seat, r)
		# Say "New ball" when the ball is there, not when it was queued.
		if r.get("service", false):
			served.emit(seat)


## Balls wander into other corners and can stay there, and a locked ball
## leaves its corner empty, so a match serves an extra ball to any seat that
## has gone SERVICE_WAIT seconds with none. The ball is the seat's own, as a
## drained ball's serve is, and retires when it drains, as multiball extras
## do, so the base balls stay four. Solo modes get no service balls.
func _watch_service(delta: float) -> void:
	if solo_seat != 0 or rules.mode != MatchRules.Mode.COMPETITIVE:
		return
	var holding := {}
	for ball in balls:
		if not ball.freeze:
			var p := ball.global_position
			holding[TableGeometry.seat_at(p.x, p.z)] = true
	for r in _returning:
		holding[r["seat"]] = true
	for seat in TableGeometry.SEATS:
		if holding.has(seat) or _awaiting_opening(seat):
			_empty[seat] = 0.0
			continue
		_empty[seat] += delta
		# At the ball cap the seat keeps waiting and is served once a ball
		# drains.
		if _empty[seat] < SERVICE_WAIT or balls.size() + _returning.size() >= MatchRules.BALL_CAP:
			continue
		_empty[seat] = 0.0
		_returning.append({"seat": seat, "timer": 0.0, "extra": true, "service": true})


func _watch_stuck(delta: float) -> void:
	for ball: Ball in balls.duplicate():
		if ball.freeze:
			continue
		var p := ball.global_position
		var info: Dictionary = _stuck.get(ball, {"at": p, "path": 0.0, "time": 0.0})
		info["path"] += p.distance_to(info["at"])
		info["at"] = p
		info["time"] += delta
		var cradled := _cradled(ball, delta)
		if info["path"] >= STUCK_PATH or ball.linear_velocity.length() >= STUCK_SPEED \
				or _in_lane(TableGeometry.seat_at(p.x, p.z), ball) or cradled:
			info = {"at": p, "path": 0.0, "time": 0.0}
		elif info["time"] >= STUCK_TIME:
			_recover(ball)
			continue
		_stuck[ball] = info


## Service recovery (PLAN.md 2.6): retire the stuck body and queue the same
## token at the shooter of the half it stopped in, keeping its attribution
## and scoring nothing.
func _recover(ball: Ball) -> void:
	var p := ball.global_position
	var seat := solo_seat if solo_seat != 0 else TableGeometry.seat_at(p.x, p.z)
	balls.erase(ball)
	_stuck.erase(ball)
	_cradle.erase(ball)
	ball.queue_free()
	_returning.append({"seat": seat, "timer": _return_delay(),
		"controller": ball.controller, "attack_eligible": ball.attack_eligible, "extra": ball.extra})
	recovered.emit(seat, p)


## A ball resting on a raised, held flipper is being cradled on purpose,
## not stuck. A ball merely near a held flipper is not (PLAN.md 2.3).
func _cradled(ball: Ball, delta: float) -> bool:
	var f := ball.flipper_contact
	var held := f != null and f.pressed and f.progress > 0.9 \
		and ball.linear_velocity.length() < CRADLE_SPEED and _on_bat(f, ball)
	var p := ball.global_position
	var info: Dictionary = _cradle.get(ball, {"at": p, "path": 0.0, "time": 0.0})
	info["path"] += p.distance_to(info["at"])
	info["at"] = p
	info["time"] += delta
	if not held or info["path"] >= CRADLE_TRAVEL:
		info = {"at": p, "path": 0.0, "time": 0.0}
	_cradle[ball] = info
	return held and info["time"] >= CRADLE_TIME


## True when the ball sits along the bat, not against the pivot.
func _on_bat(f: Flipper, ball: Ball) -> bool:
	var along := (f.global_transform.affine_inverse() * ball.global_position).x
	return along > 0.0 and along < f.length


## `serve` may carry "extra" for a multiball ball, and a recovered token's
## "controller" and "attack_eligible".
func _spawn_in_lane(seat: int, serve := {}) -> void:
	_serial += 1
	var ball := Ball.new(_serial, palette.ball_steel)
	ball.extra = serve.get("extra", false)
	add_child(ball)
	ball.process_mode = Node.PROCESS_MODE_PAUSABLE
	ball.global_position = table.lane_rest[seat]
	# A served ball belongs to its server and is not yet an attack; a
	# recovered one keeps what it had.
	ball.controller = serve.get("controller", seat)
	ball.attack_eligible = serve.get("attack_eligible", false)
	_watch_ball(ball)
	balls.append(ball)


func _watch_ball(ball: Ball) -> void:
	ball.touched.connect(_on_ball_contact.bind(ball))
	ball.flipper_struck.connect(_on_flipper_struck.bind(ball))


func _on_ball_contact(body: Node, ball: Ball) -> void:
	if body.has_method("ball_hit"):
		body.call("ball_hit", ball)


## A qualifying flipper contact takes attribution (PLAN.md 2.3).
func _on_flipper_struck(flipper: Flipper, ball: Ball) -> void:
	ball.controller = solo_seat if rules.mode == MatchRules.Mode.SCORE_ATTACK else flipper.seat
	ball.attack_eligible = true


func _on_feature(kind: StringName, seat: int, ball: Ball) -> void:
	_score_feature(kind, ball.controller, ball.global_position)
	if kind == rules.table.lock_light and seat != 0 and not rules.finished:
		locks[seat].light()


func _on_spun(_seat: int, driver: int, at: Vector3) -> void:
	_score_feature(&"spinner", driver, at)


func _score_feature(kind: StringName, controller: int, at: Vector3) -> void:
	var first_entry := rules.ledger.size()
	rules.score_feature(kind, controller, state == State.PLAYING)
	for i in range(first_entry, rules.ledger.size()):
		var e := rules.ledger[i]
		scored.emit(e["seat"], e["points"], e["reason"], at)


## A ball settled in a corner's saucer. Any player's ball can use a lit
## lock (PLAN.md 2.5): the first capture is held with no replacement, the
## second starts multiball for that ball's controller. A ball the lock
## cannot take is kicked straight back out, without score.
func _on_saucer_captured(ball: Ball, seat: int) -> void:
	var saucer: Saucer = table.saucers[seat]
	var lock: LockCycle = locks[seat]
	if not _lock_admits(lock, saucer, ball):
		saucer.eject(ball)
		return
	saucer.lock(ball)
	if not lock.capture():
		return
	# The bonus and the new balls go to the second captured ball's
	# controller; the stored balls keep theirs.
	var trigger := ball.controller
	_emit_points(trigger, rules.score_feature(&"multiball", trigger), &"multiball", saucer.global_position)
	saucer.release_all()
	multiball.emit(seat)
	# The two new balls come up this corner's shooter after the stored
	# balls are out; the occupied-channel queue spaces them.
	for i in MULTIBALL_EXTRAS:
		_returning.append({"seat": seat, "timer": MULTIBALL_FEED_DELAY, "extra": true,
			"controller": trigger, "attack_eligible": false})


## PLAN.md 2.6: a lock admits only while lit, and only if at least two
## other balls stay free to roll; a multiball start must also keep the
## table within the ball cap.
func _lock_admits(lock: LockCycle, saucer: Saucer, ball: Ball) -> bool:
	if state != State.PLAYING or rules.finished or not lock.is_open():
		return false
	if _free_balls(ball) < MIN_FREE_BALLS:
		return false
	var starts_multiball := saucer.locked_count() > 0
	return not starts_multiball or balls.size() + _returning.size() + MULTIBALL_EXTRAS <= MatchRules.BALL_CAP


## Balls rolling free on the table, other than `except`: not held by a
## saucer and not waiting in a shooter lane.
func _free_balls(except: Ball) -> int:
	var count := 0
	for b in balls:
		if b == except or _in_any_lane(b):
			continue
		var held := false
		for seat in TableGeometry.SEATS:
			held = held or table.saucers[seat].holds(b)
		if not held:
			count += 1
	return count


func _in_any_lane(ball: Ball) -> bool:
	for seat in TableGeometry.SEATS:
		if _in_lane(seat, ball):
			return true
	return false


## Advance the lock timers, release balls a deadline orders out, and start
## cooldown once a release has finished.
func _watch_locks(delta: float) -> void:
	for seat in TableGeometry.SEATS:
		var lock: LockCycle = locks[seat]
		var saucer: Saucer = table.saucers[seat]
		lock.advance(delta)
		if lock.state != LockCycle.State.RELEASING:
			continue
		if saucer.locked_count() > 0:
			saucer.release_all()
		elif not saucer.is_releasing():
			lock.released()


func _emit_points(seat: int, points: int, reason: StringName, at: Vector3) -> void:
	if points != 0:
		scored.emit(seat, points, reason, at)


func _finish() -> void:
	# Results allow no new launches (PLAN.md 2.1): a drawn plunger stays
	# drawn instead of firing on release.
	for seat in TableGeometry.SEATS:
		table.plungers[seat].hold()
	if rules.mode == MatchRules.Mode.SCORE_ATTACK:
		var score: int = rules.scores[solo_seat]
		if score > score_attack_best:
			score_attack_best = score
			new_score_attack_best = true
			if not _score_attack_path.is_empty():
				var record := ConfigFile.new()
				record.load(_score_attack_path)
				record.set_value("score_attack", _best_key(), score)
				if record.save(_score_attack_path) != OK:
					push_warning("Could not save the Score Attack record.")
	_set_state(State.RESULTS)


# --- pause and devices ----------------------------------------------------

func pause() -> void:
	if state not in [State.PLAYING, State.COUNTDOWN]:
		return
	_paused_from = state
	get_tree().paused = true
	_set_state(State.PAUSED)


## Resume through a countdown with physics still frozen, so nobody is
## surprised by a ball already moving (PLAN.md 5).
func resume() -> void:
	if state != State.PAUSED or not missing_players().is_empty():
		return
	resume_left = COUNTDOWN
	_set_state(State.RESUMING)


func missing_players() -> Array[int]:
	var missing := seat_input.missing_seats()
	if solo_seat != 0:
		return missing.filter(func(seat: int) -> bool: return seat == solo_seat)
	return missing


## A lost controller pauses a match until another controller takes its
## seat. Outside a match its seat is freed, so the next match fills it with
## a computer or another player instead of leaving it dead.
func _on_joy_connection_changed(device: int, connected: bool) -> void:
	var seat := seat_input.seat_of_pad(device)
	if connected or seat == 0:
		return
	if solo_seat != 0 and seat != solo_seat:
		seat_input.clear(seat)
		return
	match state:
		State.LOBBY, State.RESULTS:
			seat_input.clear(seat)
			return
	# Device ids are connection handles that the system may hand to a
	# different controller, so the seat forgets this one. Whoever comes
	# back presses A to take it, even on the same controller.
	seat_input.assign(seat, SeatInput.Kind.PAD, -1)
	match state:
		State.PLAYING, State.COUNTDOWN:
			pause()
		State.PAUSED, State.RESUMING:
			# Rebuild the pause card so it asks for a controller.
			_set_state(State.PAUSED)


func _set_state(s: State) -> void:
	state = s
	state_changed.emit(s)
