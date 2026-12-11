class_name RampRoutes
extends Node
## The ramp routes of all four corners (PLAN.md 2.5): each ramp climbs to a
## fork where a diverter flap either turns the ball round the RETURN bend
## to its own inlane or lets it run on along a crossfire track over the
## centre and down the diagonally opposite corner's ramp (1 <-> 3,
## 2 <-> 4). Both tracks fall to the `CrossfireHub` cup over the centre
## dome, whose kicker sends each ball on toward the corner opposite the one
## it came from.
##
## The requested route starts at RETURN and flips each time the corner's
## spinner flicks it. The flap follows the request only while nothing is in
## its way. A spinner request waits for balls on the stem. The flap can
## close CROSSFIRE early when two balls approach it from the same stem.
##
## The crossfire tracks carry one ball at a time. Only one corner's flap is
## open for a crossfire at once, the one that has waited longest (a corner
## rejoins the back of the queue after each crossing); the others wait
## at RETURN, since a flap cannot close under a ball already climbing to
## it. A ball that starts up a ramp whose flap is set to CROSSFIRE reserves
## the tracks, and every other flap stays at RETURN until that ball has
## left the ramps.
##
## A ball arriving on a corner's half of a track opens that corner's flap
## once it is within APPROACH segments of the fork, and only while nothing
## is on that corner's stem: opened earlier, the flap would send the
## corner's own ball climbing the ramp head-on into the arrival, and the
## two would jam in the trough. A ball that meets the closed flap rolls
## back to the hub and is sent again.
##
## A shot is made when the ball passes the crest switch at the top of a
## ramp and then the RETURN exit switch of the same ramp, or the arrival
## switch on the opposite corner's half of the track.

signal made(seat: int, ball: Ball, route: Diverter.Route)

const OPPOSITE := {1: 3, 3: 1, 2: 4, 4: 2}
const RETURN_WINDOW := 3.0
## Long enough for the climb, the hub's hold and the run down the far side.
const CROSSFIRE_WINDOW := 8.0
## Track segments next to a fork (about 2 cm each) in which an arriving
## ball opens the flap: time enough for the 0.1 s swing.
const APPROACH := 6

var requested := {1: Diverter.Route.RETURN, 2: Diverter.Route.RETURN,
	3: Diverter.Route.RETURN, 4: Diverter.Route.RETURN}
var diverters := {}
var hub: CrossfireHub
## exits[seat]: direction along the floor from the hub toward that corner.
var exits := {}
var balls_provider: Callable
## The ball holding the crossfire tracks, and the corner it started from.
var holder: Ball = null
var holder_seat := 0

## Per seat: the ramp (stem, bend and return leg) and the index of its fork.
var _ramps := {}
var _fork := {}
## Per seat: the crossfire track and the index range of that seat's half.
var _tracks := {}
var _halves := {}
## Per seat: the index range of its half next to its fork.
var _approaches := {}
var _crest := {}
## When each corner asking for CROSSFIRE asked, on the physics clock.
var _asked := {}
## The corner whose stem each ball was last on: where a crossfire came from.
var _origin := {}
var _clock := 0.0


## Register one corner. `ramp` holds the stem, U-bend and return leg with
## the fork at `fork_index`; the stem is everything before it.
func add_corner(seat: int, ramp: Ramp, fork_index: int, diverter: Diverter) -> void:
	_ramps[seat] = ramp
	_fork[seat] = fork_index
	diverters[seat] = diverter
	ramp.sensor(fork_index - 1).body_entered.connect(func(body: Node3D) -> void:
		if body is Ball:
			_crested(seat, body))
	ramp.sensor(ramp.centreline.size() - 2).body_entered.connect(func(body: Node3D) -> void:
		if body is Ball:
			_arrived(seat, body, Diverter.Route.RETURN))


## Register a crossfire track whose first `half_points` points belong to
## `seat` and the rest to its opposite corner. The arrival switch for each
## corner sits on its own half, a little above its fork.
func add_track(seat: int, track: Ramp, half_points: int) -> void:
	var other: int = OPPOSITE[seat]
	var n := track.centreline.size()
	_tracks[seat] = track
	_tracks[other] = track
	_halves[seat] = Vector2i(0, half_points - 1)
	_halves[other] = Vector2i(n - half_points, n - 1)
	_approaches[seat] = Vector2i(0, APPROACH)
	_approaches[other] = Vector2i(n - 1 - APPROACH, n - 1)
	for s: int in [seat, other]:
		var index := 3 if s == seat else n - 4
		track.sensor(index).body_entered.connect(func(body: Node3D) -> void:
			if body is Ball:
				_arrived(s, body, Diverter.Route.CROSSFIRE))


## A spinner flick: flip the corner's requested route.
func toggle(seat: int) -> void:
	request(seat, Diverter.Route.CROSSFIRE if requested[seat] == Diverter.Route.RETURN \
		else Diverter.Route.RETURN)


## Ask for `route` at `seat`, keeping its place in the queue for the
## crossfire if it was already asking.
func request(seat: int, route: Diverter.Route) -> void:
	requested[seat] = route
	if route == Diverter.Route.RETURN:
		_asked.erase(seat)
	elif not _asked.has(seat):
		_asked[seat] = _clock


## Back to RETURN everywhere, flaps snapped home (between matches).
func reset() -> void:
	for seat: int in requested:
		requested[seat] = Diverter.Route.RETURN
		diverters[seat].snap(Diverter.Route.RETURN)
	holder = null
	holder_seat = 0
	_crest.clear()
	_asked.clear()
	_origin.clear()
	hub.reset()


## Where the hub kicks `ball`: on toward the corner opposite the one it
## came up from. A ball that reached the tracks some other way goes to the
## corner opposite the half it is nearest. While another ball is on that
## half, the kick goes back up the clear half instead: fired head-on into a
## ball coming down, the two roll back into the cup together and the next
## kick meets the other ball again.
func exit_for(ball: Ball) -> Vector3:
	var from: int = _origin.get(ball, 0)
	if from == 0:
		var p := Vector2(ball.global_position.x, ball.global_position.z)
		from = TableGeometry.seat_at(p.x, p.y)
	var to: int = OPPOSITE[from]
	if _half_taken(to, ball) and not _half_taken(from, ball):
		to = from
	return exits[to]


## True when a ball other than `ball` is on `seat`'s half of its track,
## the part in the cup included: a ball rolling in on that side is in the
## kick's path too.
func _half_taken(seat: int, ball: Ball) -> bool:
	if not balls_provider.is_valid():
		return false
	var half: Vector2i = _halves[seat]
	for other: Ball in balls_provider.call():
		if other != ball and _tracks[seat].carries(other, half.x, half.y):
			return true
	return false


## True for a ball on `seat`'s stem, climbing to or falling from its fork.
func on_stem(seat: int, ball: Ball) -> bool:
	return _ramps[seat].carries(ball, 0, _fork[seat])


## True for a ball on `seat`'s half of a crossfire track. A ball in the
## hub's cup is on no corner's half: both tracks pass through the cup, and
## counting it would open every flap while it is held.
func on_track_half(seat: int, ball: Ball) -> bool:
	if in_hub(ball):
		return false
	var half: Vector2i = _halves[seat]
	return _tracks[seat].carries(ball, half.x, half.y)


## True for a ball on the stretch of `seat`'s half next to its fork.
func _approaching(seat: int, ball: Ball) -> bool:
	var near: Vector2i = _approaches[seat]
	return _tracks[seat].carries(ball, near.x, near.y)


## True for a ball on the hub's level cup floor, held or not.
func in_hub(ball: Ball) -> bool:
	var p := ball.global_position
	return Vector2(p.x, p.z).length() < CrossfireHub.RADIUS


func _physics_process(delta: float) -> void:
	_clock += delta
	if not balls_provider.is_valid():
		return
	var balls: Array = balls_provider.call()
	for ball: Variant in _origin.keys():
		if not is_instance_valid(ball):
			_origin.erase(ball)
	for ball: Ball in balls:
		for seat: int in diverters:
			if on_stem(seat, ball):
				_origin[ball] = seat
	_update_holder(balls)
	for seat: int in diverters:
		var diverter: Diverter = diverters[seat]
		var goal := _goal(seat, balls)
		if goal != diverter.route and not diverter.is_moving():
			# An admission closure may start with balls on the stem.
			# The motor still checks the volume of each step.
			var closing_crossfire := holder_seat == seat and goal == Diverter.Route.RETURN
			if closing_crossfire or _flap_clear(seat, balls):
				diverter.move_to(goal)
		diverter.advance(delta, balls)


func _update_holder(balls: Array) -> void:
	if holder and (not is_instance_valid(holder) or not _in_routes(holder)):
		# A corner that has had its crossfire goes to the back of the queue
		# if it is still asking, so a standing request cannot hold the tracks
		# from the others.
		if _asked.has(holder_seat):
			_asked[holder_seat] = _clock
		holder = null
		holder_seat = 0
	if holder:
		return
	for seat: int in [1, 2, 3, 4]:
		if diverters[seat].route != Diverter.Route.CROSSFIRE:
			continue
		for ball: Ball in balls:
			if on_stem(seat, ball):
				holder = ball
				holder_seat = seat
				return


func _in_routes(ball: Ball) -> bool:
	if hub.holding() == ball:
		return true
	if in_hub(ball) and (_tracks[1].carries(ball) or _tracks[2].carries(ball)):
		return true
	for seat: int in diverters:
		if on_stem(seat, ball) or on_track_half(seat, ball):
			return true
	return false


func _goal(seat: int, balls: Array) -> Diverter.Route:
	for ball: Ball in balls:
		if _approaching(seat, ball) and ball.linear_velocity.dot(exits[seat]) > 0.0:
			return Diverter.Route.CROSSFIRE
	if holder:
		if holder_seat != seat:
			return Diverter.Route.RETURN
		# Close behind the holder at the fork. If two balls are still
		# approaching from the stem before the holder reaches the flap's
		# sweep, close early so both take RETURN.
		if not on_stem(seat, holder):
			return Diverter.Route.RETURN
		var flap: Diverter = diverters[seat]
		if flap.route == Diverter.Route.CROSSFIRE and not flap.sweep_blocked(holder.global_position):
			for ball: Ball in balls:
				if ball != holder and on_stem(seat, ball):
					return Diverter.Route.RETURN
		return flap.route
	if requested[seat] == Diverter.Route.CROSSFIRE and _first_asker() == seat:
		return Diverter.Route.CROSSFIRE
	return Diverter.Route.RETURN


## The corner that has waited longest for its CROSSFIRE request.
func _first_asker() -> int:
	var first := 0
	for seat: int in _asked:
		if first == 0 or float(_asked[seat]) < float(_asked[first]):
			first = seat
	return first


## Check the swept volume and preserve an approaching ball's route
## during ordinary route changes.
func _flap_clear(seat: int, balls: Array) -> bool:
	var diverter: Diverter = diverters[seat]
	for ball: Ball in balls:
		if on_stem(seat, ball) or diverter.sweep_blocked(ball.global_position):
			return false
	return true


func _crested(seat: int, ball: Ball) -> void:
	# Forget balls that rolled back or drained since their crest.
	for seen: Variant in _crest.keys():
		if not is_instance_valid(seen) or _clock - float(_crest[seen][1]) >= CROSSFIRE_WINDOW:
			_crest.erase(seen)
	_crest[ball] = [seat, _clock]


## `seat` is the corner whose switch the ball reached.
func _arrived(seat: int, ball: Ball, route: Diverter.Route) -> void:
	if not _crest.has(ball):
		return
	var from: int = _crest[ball][0]
	var age: float = _clock - float(_crest[ball][1])
	if route == Diverter.Route.RETURN:
		if from != seat or age >= RETURN_WINDOW:
			return
	elif from != OPPOSITE[seat] or age >= CROSSFIRE_WINDOW:
		return
	_crest.erase(ball)
	made.emit(from, ball, route)
