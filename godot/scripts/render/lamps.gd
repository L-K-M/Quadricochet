class_name Lamps
extends Node
## Drives the lamp inserts from game state, the way a machine's lamp matrix
## does: nothing blinks without a reason.
##
## - The twelve rosette lamps count down timed games.
## - Each seat's four arrow inserts show its corner's progress device (on
##   Midnight Salvage the drop-target bank): one lamp per lit step, and all
##   four flash when the table's lock-lighting feature completes.
## - A seat's saucer glows in its colour while its lock is lit.
## - The lamp below each ramp, in the colour of the corner a crossfire
##   reaches, is lit while the ramp is set to CROSSFIRE and blinks while
##   the flap has yet to follow a change.
## - In the lobby the rosette chases slowly as an attract pattern.

const OFF := 0.1
const ON := 3.2

var table: Table
var game: Game
var _time := 0.0
var _hero_stage := 0
var _bank_flash := {1: 0.0, 2: 0.0, 3: 0.0, 4: 0.0}


func setup(p_table: Table, p_game: Game) -> void:
	table = p_table
	game = p_game
	process_mode = Node.PROCESS_MODE_ALWAYS
	table.feature.connect(func(kind: StringName, seat: int, _ball: Ball) -> void:
		if kind == game.rules.table.lock_light and seat != 0:
			_bank_flash[seat] = 1.2)


func _process(delta: float) -> void:
	_time += delta
	var age := game.rules.elapsed
	var next_stage := 0
	if game.state == Game.State.PLAYING:
		var show := game.rules.hero_show()
		if not show.is_empty():
			next_stage = int(show.step) + 1
			age = MatchRules.HERO_SHOW_SECONDS - float(show.remaining)
		else:
			next_stage = game.rules.adventure_steps.values().max()
	if game.state not in [Game.State.PAUSED, Game.State.RESUMING] and table.hero != null:
		if next_stage != 0 or _hero_stage != 0:
			table.hero.set_progress(next_stage, age)
		_hero_stage = next_stage
	var called := game.rules.hurry_shot()
	for kind in table.shot_lamps:
		_light(table.shot_lamps[kind], 1.0 if called == kind else 0.0)
	var ring: Array = table.inserts[0]
	match game.state:
		Game.State.LOBBY:
			var head := int(_time * 6.0) % ring.size()
			for i in ring.size():
				var d := posmod(head - i, ring.size())
				_light(ring[i], 1.0 if d == 0 else (0.35 if d == 1 else 0.0))
		_:
			var lit := ring.size()
			if game.rules.mode != MatchRules.Mode.PRACTICE:
				lit = int(ceilf(game.rules.time_left() / game.rules.duration() * ring.size()))
			for i in ring.size():
				var level := 1.0 if i < lit else 0.0
				if _hero_stage == 3:
					var wave := 0.5 + 0.5 * cos(float(i) * TAU / ring.size() - age * 4.0)
					level = 0.15 + 0.85 * wave * wave
				_light(ring[i], level)
	for seat in TableGeometry.SEATS:
		var arrows: Array = table.inserts[seat]
		_bank_flash[seat] = maxf(0.0, _bank_flash[seat] - delta)
		var down: int = table.progress[seat].lit_count() if table.progress.has(seat) else 0
		for i in arrows.size():
			var on := i < down
			if _bank_flash[seat] > 0.0:
				on = int(_bank_flash[seat] * 8.0) % 2 == 0
			_light(arrows[i], 1.0 if on else 0.0)
		# The saucer glows in the seat's colour while its lock is lit.
		var saucer: Saucer = table.saucers[seat]
		var lit: bool = game.state != Game.State.LOBBY and game.locks[seat].is_open()
		saucer.lamp.light_energy = 1.4 if lit else 0.0
		if table.routes == null:
			continue
		var routes: RampRoutes = table.routes
		var want_cross: bool = routes.requested[seat] == Diverter.Route.CROSSFIRE
		var flap: Diverter = routes.diverters[seat]
		var pending: bool = flap.is_moving() or routes.requested[seat] != flap.route
		var route_on := want_cross
		if pending:
			route_on = int(_time * 6.0) % 2 == 0
		_light(table.route_lamps[seat], 1.0 if route_on and game.state != Game.State.LOBBY else 0.0)


static func _light(m: StandardMaterial3D, level: float) -> void:
	m.emission_energy_multiplier = lerpf(OFF, ON, level)
