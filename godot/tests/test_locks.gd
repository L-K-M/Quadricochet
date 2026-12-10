extends TestCase
## Drop banks, lock saucers, multiball and extra balls (PLAN.md 2.5, 2.6).


func _play() -> void:
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()


## Ledger entries of one kind for a seat; released balls keep scoring
## other features, so tests check entries rather than totals.
func _entries(seat: int, reason: StringName) -> int:
	return game.rules.ledger.filter(func(e: Dictionary) -> bool:
		return e["seat"] == seat and e["reason"] == reason).size()


## Entries a lock or saucer could have produced; kicked-out and released
## balls go on to score ordinary features.
func _lock_scores() -> Array:
	return game.rules.ledger.filter(func(e: Dictionary) -> bool:
		return e["reason"] in [&"saucer", &"lock", &"multiball"])


func _into_saucer(seat: int, controller: int) -> Ball:
	var saucer: Saucer = table.saucers[seat]
	var ball := spawn_ball(saucer.global_position + Vector3(0, TableGeometry.BALL_RADIUS + 0.001, 0))
	ball.controller = controller
	return ball


## Two balls resting in seat 4's open field, so a lock leaves enough
## balls rolling to be admitted.
func _free_balls() -> Array[Ball]:
	var out: Array[Ball] = []
	for s: float in [-0.08, 0.08]:
		var ball := spawn_ball(TableGeometry.local_point(4, 0.3, s, TableGeometry.BALL_RADIUS + 0.001))
		ball.freeze = true
		out.append(ball)
	return out


func _extras() -> Array:
	return game.balls.filter(func(b: Ball) -> bool: return b.extra)


# --- the lock cycle on its own ---------------------------------------------


func test_a_lit_lock_closes_after_its_window() -> void:
	var lock := LockCycle.new()
	check(lock.light(), "a dark lock lights")
	check(lock.is_open(), "a lit lock admits")
	lock.advance(LockCycle.WINDOW - 0.1)
	check(lock.is_open(), "still open just before the window ends")
	lock.advance(0.2)
	check(lock.state == LockCycle.State.DARK and not lock.is_open(), "the window closed and the lock went dark")


func test_a_second_bank_does_not_extend_a_lit_lock() -> void:
	var lock := LockCycle.new()
	lock.light()
	lock.advance(15.0)
	check(not lock.light(), "a lit lock is not lit again")
	lock.advance(5.1)
	check(not lock.is_open(), "the original window still applies")


func test_a_held_first_ball_is_ejected_at_the_first_ball_deadline() -> void:
	var lock := LockCycle.new()
	lock.light()
	lock.advance(1.0)
	check(not lock.capture(), "the first capture does not start multiball")
	check(not lock.advance(LockCycle.FIRST_BALL_TIME - 0.1), "no ejection before the first-ball deadline")
	check(lock.advance(0.2), "the first-ball deadline ejects the ball")
	check(not lock.is_open(), "the lock no longer admits")
	lock.released()
	check(lock.state == LockCycle.State.COOLDOWN, "the lock cools down")
	lock.advance(LockCycle.COOLDOWN_TIME + 0.1)
	check(lock.state == LockCycle.State.DARK, "then goes dark")
	check(lock.light(), "and can be lit again")


func test_the_admission_window_ejects_a_first_ball_before_its_own_deadline() -> void:
	var lock := LockCycle.new()
	lock.light()
	lock.advance(LockCycle.WINDOW - 2.0)
	lock.capture()
	check(lock.advance(2.1), "the earlier admission deadline ejects the held ball")


func test_a_second_capture_starts_multiball_and_cools_down() -> void:
	var lock := LockCycle.new()
	lock.light()
	lock.capture()
	check(lock.capture(), "the second capture starts multiball")
	check(not lock.is_open() and not lock.light(), "a releasing lock neither admits nor relights")
	lock.released()
	lock.advance(LockCycle.COOLDOWN_TIME - 0.1)
	check(not lock.light(), "no relight during cooldown")


# --- on the table ----------------------------------------------------------


func test_completed_bank_lights_the_lock() -> void:
	build_world()
	_play()
	var ball := spawn_ball(TableGeometry.local_point(1, 0.5, 0.0, 0.02))
	ball.controller = 1
	var bank: DropTargetBank = table.banks[1]
	for i in 3:
		bank.target_hit(i, ball)
	await step(DropTargetBank.FALL_DELAY + 0.01)
	check(game.locks[1].is_open(), "seat 1 lock lit after its bank")
	check(not game.locks[2].is_open(), "other seats unaffected")
	check(game.rules.scores[1] == 3 * 250 + 1000, "targets and bank scored (%d)" % game.rules.scores[1])


func test_unlit_saucer_kicks_the_ball_out_without_scoring() -> void:
	build_world()
	_play()
	var ball := _into_saucer(2, 2)
	await step(1.2)
	var saucer: Saucer = table.saucers[2]
	check(saucer.locked_count() == 0, "nothing locked")
	check(ball.global_position.distance_to(saucer.global_position) > 0.05, "ball kicked out of the cup")
	check(_lock_scores().is_empty(), "a saucer kick-out has no score (%s)" % [_lock_scores()])


func test_a_first_lock_holds_the_ball_without_a_replacement() -> void:
	build_world()
	_play()
	_free_balls()
	var seat := 3
	game.locks[seat].light()
	_into_saucer(seat, seat)
	await step(1.0)
	check(table.saucers[seat].locked_count() == 1, "first ball locked")
	check(_extras().is_empty() and game._returning.is_empty(), "no ball replaces a single lock")
	check(game.rules.ledger.is_empty(), "a lock capture has no standalone score (%s)" % [game.rules.ledger])


func test_an_opponents_ball_can_lock_a_lit_corner() -> void:
	build_world()
	_play()
	_free_balls()
	game.locks[2].light()
	_into_saucer(2, 4)
	await step(1.0)
	check(table.saucers[2].locked_count() == 1, "seat 4's ball locked in seat 2's lit saucer")


func test_a_lock_leaves_two_balls_rolling() -> void:
	build_world()
	_play()
	game.locks[1].light()
	var ball := _into_saucer(1, 1)
	await step(1.2)
	check(table.saucers[1].locked_count() == 0, "the only rolling ball is not locked")
	check(is_instance_valid(ball) and not ball.freeze, "it was kicked back into play")
	check(game.locks[1].is_open(), "the lock stays lit")


func test_two_locks_start_multiball_for_the_second_balls_controller() -> void:
	build_world()
	_play()
	_free_balls()
	var seat := 3
	var saucer: Saucer = table.saucers[seat]
	game.locks[seat].light()
	var first := _into_saucer(seat, 3)
	await step(1.0)
	var second := _into_saucer(seat, 2)
	await step(0.6)
	check(_entries(2, &"multiball") == 1, "the second ball's controller scored the multiball start")
	check(_entries(3, &"multiball") == 0, "the first ball's controller did not")
	check(first.controller == 3 and second.controller == 2, "stored balls keep their controllers")
	await step(1.0)
	check(saucer.locked_count() == 0, "multiball released the locks")
	# Released balls roll to the flippers; with nobody flipping, one may
	# already have drained.
	for stored: Variant in [first, second]:
		check(not is_instance_valid(stored) or not (stored as Ball).freeze, "both stored balls back in play")
	var extras := _extras()
	var waiting: int = extras.size() + game._returning.filter(func(r: Dictionary) -> bool: return r.get("extra", false)).size()
	check(waiting == 2, "two new balls for multiball (%d)" % waiting)
	for b: Ball in extras:
		check(b.controller == 2 and not b.attack_eligible, "a new multiball ball belongs to the trigger, not yet an attack")
		check(game._in_lane(seat, b), "new balls come up seat %d's shooter" % seat)
	check(game.locks[seat].state == LockCycle.State.COOLDOWN, "the lock cools down after the release")


func test_an_extra_ball_retires_when_it_drains() -> void:
	build_world()
	_play()
	var seat := 2
	game._spawn_in_lane(seat, {"extra": true})
	var extra: Ball = game.balls[0]
	extra.global_position = TableGeometry.local_point(seat, 0.13, 0.0, TableGeometry.BALL_RADIUS + 0.002)
	var down := TableGeometry.inward(seat) * -0.4
	extra.linear_velocity = Vector3(down.x, 0, down.y)
	await step(1.5)
	check(not is_instance_valid(extra), "extra ball drained")
	check(game._returning.is_empty(), "an extra ball is not served again")


func test_multiball_is_refused_when_the_table_is_full() -> void:
	build_world()
	_play()
	_free_balls()
	var seat := 1
	var saucer: Saucer = table.saucers[seat]
	game.locks[seat].light()
	_into_saucer(seat, 1)
	await step(1.0)
	# Four balls on the table (two free, one locked, one coming); three
	# more waiting to be served would put multiball over the cap of eight.
	for i in 3:
		game._returning.append({"seat": 4, "timer": 60.0})
	var second := _into_saucer(seat, 1)
	await step(1.2)
	check(saucer.locked_count() == 1, "the first ball stays locked")
	check(not second.freeze and is_instance_valid(second), "the second ball bypassed the lock")
	check(_entries(1, &"multiball") == 0, "no multiball start")


func test_a_held_first_ball_is_released_at_its_deadline_on_the_table() -> void:
	build_world()
	_play()
	_free_balls()
	var seat := 4
	game.locks[seat].light()
	var ball := _into_saucer(seat, 4)
	await step(1.0)
	check(table.saucers[seat].locked_count() == 1, "first ball locked")
	game.locks[seat].advance(LockCycle.FIRST_BALL_TIME)
	await step(0.5)
	check(table.saucers[seat].locked_count() == 0 and not ball.freeze, "the held ball was ejected")
	check(_lock_scores().is_empty(), "no score for a timed-out lock")
	check(game.locks[seat].state == LockCycle.State.COOLDOWN, "the lock cools down")


func test_a_lock_timer_freezes_while_paused() -> void:
	build_world()
	_play()
	game.locks[1].light()
	game.pause()
	await step(LockCycle.WINDOW + 1.0)
	check(game.locks[1].is_open(), "the lit lock waited through the pause")
