class_name Lamps
extends Node
## Drives the lamp inserts from game state, the way a machine's lamp matrix
## does: nothing blinks without a reason.
##
## - The twelve rosette lamps count down timed games.
## - Each seat's four arrow inserts show its drop-target bank: one lamp per
##   target down, and all four flash when the bank completes.
## - A seat's saucer glows in its colour while its lock is lit.
## - In the lobby the rosette chases slowly as an attract pattern.

const OFF := 0.1
const ON := 3.2

var table: Table
var game: Game
var _time := 0.0
var _bank_flash := {1: 0.0, 2: 0.0, 3: 0.0, 4: 0.0}


func setup(p_table: Table, p_game: Game) -> void:
	table = p_table
	game = p_game
	process_mode = Node.PROCESS_MODE_ALWAYS
	table.feature.connect(func(kind: StringName, seat: int, _ball: Ball) -> void:
		if kind == &"bank":
			_bank_flash[seat] = 1.2)


func _process(delta: float) -> void:
	_time += delta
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
				_light(ring[i], 1.0 if i < lit else 0.0)
	for seat in TableGeometry.SEATS:
		var arrows: Array = table.inserts[seat]
		_bank_flash[seat] = maxf(0.0, _bank_flash[seat] - delta)
		var down: int = table.banks[seat].down_count()
		for i in arrows.size():
			var on := i < down
			if _bank_flash[seat] > 0.0:
				on = int(_bank_flash[seat] * 8.0) % 2 == 0
			_light(arrows[i], 1.0 if on else 0.0)
		# The saucer glows in the seat's colour while its lock is lit.
		var saucer: Saucer = table.saucers[seat]
		var lit: bool = game.state != Game.State.LOBBY and game.locks[seat].is_open()
		saucer.lamp.light_energy = 1.4 if lit else 0.0


static func _light(m: StandardMaterial3D, level: float) -> void:
	m.emission_energy_multiplier = lerpf(OFF, ON, level)
