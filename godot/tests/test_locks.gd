extends TestCase
## Drop banks, lock saucers, multiball and extra balls.


func _play() -> void:
	game.rules = MatchRules.new()
	game.state = Game.State.PLAYING
	game._opening_next = game.opening_order.size()


## Ledger entries of one kind for a seat; released balls keep scoring
## other features, so tests check entries rather than totals.
func _entries(seat: int, reason: StringName) -> int:
	return game.rules.ledger.filter(func(e: Dictionary) -> bool:
		return e["seat"] == seat and e["reason"] == reason).size()


func _into_saucer(seat: int) -> Ball:
	var saucer: Saucer = table.saucers[seat]
	var ball := spawn_ball(saucer.global_position + Vector3(0, TableGeometry.BALL_RADIUS + 0.001, 0))
	ball.controller = seat
	return ball


func test_completed_bank_lights_the_lock() -> void:
	build_world()
	_play()
	var ball := spawn_ball(TableGeometry.local_point(1, 0.5, 0.0, 0.02))
	ball.controller = 1
	var bank: DropTargetBank = table.banks[1]
	for i in 3:
		bank.target_hit(i, ball)
	check(game.rules.lock_lit[1], "seat 1 lock lit after its bank")
	check(not game.rules.lock_lit[2], "other seats unaffected")
	check(game.rules.scores[1] == 3 * 250 + 1000, "targets and bank scored (%d)" % game.rules.scores[1])


func test_unlit_saucer_kicks_the_ball_out() -> void:
	build_world()
	_play()
	var ball := _into_saucer(2)
	await step(1.2)
	var saucer: Saucer = table.saucers[2]
	check(saucer.locked_count() == 0, "nothing locked")
	check(ball.global_position.distance_to(saucer.global_position) > 0.05, "ball kicked out of the cup")
	check(_entries(2, &"saucer") == 1, "saucer scored once")


func test_two_locks_start_multiball_with_retiring_extras() -> void:
	build_world()
	_play()
	var seat := 3
	var saucer: Saucer = table.saucers[seat]
	game.rules.lock_lit[seat] = true
	var first := _into_saucer(seat)
	await step(0.9)
	check(saucer.locked_count() == 1, "first ball locked")
	var extras := game.balls.filter(func(b: Ball) -> bool: return b.extra)
	check(extras.size() == 1, "an extra ball was served (%d)" % extras.size())
	if extras.size() == 1:
		check(game._in_lane(seat, extras[0]), "extra ball waits in seat %d's lane" % seat)
	# Second lock: move the extra into the saucer as if shot there.
	game.rules.lock_lit[seat] = true
	var second: Ball = extras[0] if extras.size() == 1 else _into_saucer(seat)
	second.global_position = saucer.global_position + Vector3(0, TableGeometry.BALL_RADIUS + 0.001, 0)
	second.linear_velocity = Vector3.ZERO
	await step(1.5)
	check(saucer.locked_count() == 0, "multiball released the locks")
	check(not first.freeze and not second.freeze, "both balls back in play")
	check(_entries(seat, &"lock") == 2, "two locks scored")
	check(_entries(seat, &"multiball") == 1, "multiball scored once")
	# The extra ball retires when it drains.
	var before := game._returning.size()
	second.global_position = TableGeometry.local_point(seat, 0.13, 0.0, TableGeometry.BALL_RADIUS + 0.002)
	var down := TableGeometry.inward(seat) * -0.4
	second.linear_velocity = Vector3(down.x, 0, down.y)
	await step(1.5)
	check(not is_instance_valid(second), "extra ball drained")
	check(game._returning.size() == before, "an extra ball is not served again")
