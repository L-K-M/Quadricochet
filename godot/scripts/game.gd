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
signal multiball(seat: int)

enum State { LOBBY, COUNTDOWN, PLAYING, PAUSED, RESUMING, RESULTS }

const COUNTDOWN := 3.0
## Opening launches are staggered by 29 ticks of 240 Hz (PLAN.md 2.1).
const OPENING_STAGGER := 29.0 / 240.0
## A served ball waiting in its lane launches itself after this long.
const SERVE_TIMEOUT := 3.0
## Time a drained ball spends travelling back to its shooter (PLAN.md 2.6).
const RETURN_DELAY := 2.0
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

var palette: Palette
var table: Table
var seat_input := SeatInput.new()
var rules := MatchRules.new()
var state := State.LOBBY
var computers := {}
var balls: Array[Ball] = []
## Seat whose ball is in practice; 0 in competitive play.
var practice_seat := 0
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
var _opening_timer := 0.0
var _opening_next := 0
var _stuck := {}
## ball -> {"at": Vector3, "path": float, "time": float} while it rests on
## a held flipper.
var _cradle := {}
var _paused_from := State.PLAYING
## Competitive clocks run from the first opening launch; practice waits for
## the player's first launch (PLAN.md 2.1).
var _clock_running := false


func setup(p_palette: Palette, p_table: Table) -> void:
	# The game keeps running its own clock while the tree is paused, so it
	# can count a resume down; the table and balls stay pausable.
	process_mode = Node.PROCESS_MODE_ALWAYS
	palette = p_palette
	table = p_table
	table.balls_provider = func() -> Array: return balls
	table.feature.connect(_on_feature)
	for seat in TableGeometry.SEATS:
		table.saucers[seat].captured.connect(_on_saucer_captured.bind(seat))
	Input.joy_connection_changed.connect(_on_joy_connection_changed)


# --- lobby -----------------------------------------------------------------

## Start a four-seat match; empty seats get computer players.
func start_match() -> void:
	if seat_input.humans() == 0:
		return
	practice_seat = 0
	rules = MatchRules.new(MatchRules.Mode.COMPETITIVE)
	_fill_computers()
	opening_order = _rotated_order()
	_reset_table()
	for seat in TableGeometry.SEATS:
		_spawn_in_lane(seat)
	_begin_countdown()


## Four computer players, for attract mode and screenshots.
func start_demo() -> void:
	practice_seat = 0
	rules = MatchRules.new(MatchRules.Mode.COMPETITIVE)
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
	practice_seat = seat
	rules = MatchRules.new(MatchRules.Mode.PRACTICE)
	computers.clear()
	_reset_table()
	_spawn_in_lane(seat)
	opening_order = []
	_begin_countdown()


func back_to_lobby() -> void:
	get_tree().paused = false
	_reset_table()
	# Computers only ever fill seats nobody took, so free them for joining,
	# along with seats whose controller was lost during the match.
	computers.clear()
	var missing := seat_input.missing_seats()
	for seat in TableGeometry.SEATS:
		if seat_input.kind(seat) == SeatInput.Kind.COMPUTER or missing.has(seat):
			seat_input.clear(seat)
	_set_state(State.LOBBY)


func rematch() -> void:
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
			computers[seat] = ComputerPlayer.new(seat)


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
	for seat in TableGeometry.SEATS:
		table.saucers[seat].reset()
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
			_watch_stuck(delta)
			if not _clock_running:
				_clock_running = practice_seat == 0 or table.plungers[practice_seat].is_firing()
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
	for seat in TableGeometry.SEATS:
		var acts: Dictionary
		if computers.has(seat):
			var cpu: ComputerPlayer = computers[seat]
			acts = cpu.actions(balls, delta)
			acts["launch"] = cpu.launch(_ball_waiting(seat), delta)
		elif practice_seat != 0 and seat != practice_seat:
			acts = {"left": false, "right": false, "launch": false}
		else:
			acts = seat_input.actions(seat)
		var pair: Dictionary = table.flippers[seat]
		pair["left"].pressed = acts["left"]
		pair["right"].pressed = acts["right"]
		if pair.has("upper_left"):
			pair["upper_left"].pressed = acts["left"]
		if pair.has("upper_right"):
			pair["upper_right"].pressed = acts["right"]
		if launch_allowed and not _awaiting_opening(seat):
			table.plungers[seat].pull(acts["launch"])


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
				and l.x > -0.05 and l.x < Table.LANE_TOP_U:
			return true
	return false


func _in_lane(seat: int, ball: Ball) -> bool:
	var l := TableGeometry.world_to_local(seat, Vector2(ball.global_position.x, ball.global_position.z))
	return l.y > TableGeometry.ROW_HALF and l.y < TableGeometry.ROW_HALF + TableGeometry.LANE_WIDTH \
		and l.x < 0.2 and l.x > -0.05


## Serve timeout: a ball left resting in its lane launches itself.
func _watch_lanes(delta: float) -> void:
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
		if _lane_wait[seat] >= SERVE_TIMEOUT:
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
		# Practice returns every ball to the practising seat.
		var serve_seat := practice_seat if practice_seat != 0 else seat
		_returning.append({"seat": serve_seat, "timer": RETURN_DELAY})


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
	var seat := practice_seat if practice_seat != 0 else TableGeometry.seat_at(p.x, p.z)
	balls.erase(ball)
	_stuck.erase(ball)
	_cradle.erase(ball)
	ball.queue_free()
	_returning.append({"seat": seat, "timer": RETURN_DELAY,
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
	ball.body_entered.connect(_on_ball_contact.bind(ball))
	ball.flipper_struck.connect(_on_flipper_struck.bind(ball))


func _on_ball_contact(body: Node, ball: Ball) -> void:
	if body.has_method("ball_hit"):
		body.call("ball_hit", ball)


## A qualifying flipper contact takes attribution (PLAN.md 2.3).
func _on_flipper_struck(flipper: Flipper, ball: Ball) -> void:
	ball.controller = flipper.seat
	ball.attack_eligible = true


func _on_feature(kind: StringName, seat: int, ball: Ball) -> void:
	var points := rules.score_feature(kind, ball.controller)
	if points != 0:
		scored.emit(ball.controller, points, kind, ball.global_position)
	if kind == &"bank" and seat != 0 and not rules.finished:
		rules.lock_lit[seat] = true


## A ball settled in a corner's saucer. If that corner's lock is lit and
## the corner's own player sent the ball there, lock it and serve them an
## extra ball; the second lock starts multiball. Otherwise kick it out.
func _on_saucer_captured(ball: Ball, seat: int) -> void:
	var saucer: Saucer = table.saucers[seat]
	var on_table := balls.size() + _returning.size()
	if rules.lock_lit[seat] and ball.controller == seat and not rules.finished \
			and state == State.PLAYING and on_table < MatchRules.BALL_CAP:
		rules.lock_lit[seat] = false
		saucer.lock(ball)
		_emit_points(seat, rules.score_feature(&"lock", seat), &"lock", saucer.global_position)
		if saucer.locked_count() >= 2:
			_emit_points(seat, rules.score_feature(&"multiball", seat), &"multiball", saucer.global_position)
			saucer.release_all()
			multiball.emit(seat)
		else:
			_returning.append({"seat": seat, "timer": 0.3, "extra": true})
		return
	_emit_points(ball.controller, rules.score_feature(&"saucer", ball.controller), &"saucer", saucer.global_position)
	saucer.eject(ball)


func _emit_points(seat: int, points: int, reason: StringName, at: Vector3) -> void:
	if points != 0:
		scored.emit(seat, points, reason, at)


func _finish() -> void:
	# Results allow no new launches (PLAN.md 2.1): a drawn plunger stays
	# drawn instead of firing on release.
	for seat in TableGeometry.SEATS:
		table.plungers[seat].hold()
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
	if state != State.PAUSED or not seat_input.missing_seats().is_empty():
		return
	resume_left = COUNTDOWN
	_set_state(State.RESUMING)


## A lost controller pauses a match until another controller takes its
## seat. Outside a match its seat is freed, so the next match fills it with
## a computer or another player instead of leaving it dead.
func _on_joy_connection_changed(device: int, connected: bool) -> void:
	var seat := seat_input.seat_of_pad(device)
	if connected or seat == 0:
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
