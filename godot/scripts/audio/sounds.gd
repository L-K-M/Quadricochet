class_name Sounds
extends Node3D
## Mechanical sound for the table: one-shot coil and impact sounds played
## where they happen (so the stereo image follows the table from left to
## right), and a rolling loop per ball whose level follows its speed.

const VOICES := 24
const STREAMS := {
	&"flipper": "res://audio/flipper-recording.wav",
	&"launch": "res://audio/launch-click.wav",
	&"ratchet": "res://audio/ratchet.wav",
	&"pop": "res://audio/metal-clank.wav",
	&"sling": "res://audio/mech-click.wav",
	&"target": "res://audio/target-tap.wav",
	&"bank": "res://audio/bank-chime.wav",
	&"ramp": "res://audio/bank-chime.wav",
	&"kicker": "res://audio/mech-click.wav",
	&"diverter": "res://audio/target-tap.wav",
	&"drain": "res://audio/drain-drop.wav",
}
const LEVELS := {
	&"flipper": -6.0, &"launch": -8.0, &"ratchet": -14.0, &"pop": -9.0, &"sling": -8.0,
	&"target": -6.0, &"bank": -8.0, &"ramp": -10.0, &"drain": -6.0, &"kicker": -7.0,
	&"diverter": -14.0,
}
## Pitch-shifting the one shipped chime stands in for separate struck chime
## bars. Each entry is [seconds into the pattern, gain dB, pitch].
const CHIME_PATTERNS := {
	&"sonar": [[0.0, -2.0, 1.40], [0.32, -9.0, 1.40]],
	&"kraken": [[0.0, 2.0, 0.62], [0.19, 0.0, 0.78]],
	&"glyph": [[0.0, -2.0, 1.18], [0.16, -4.0, 1.32], [0.32, -6.0, 1.58]],
	&"jaguar": [[0.0, 2.0, 0.56], [0.12, 1.0, 0.56], [0.30, 0.0, 0.70]],
	&"furnace": [[0.0, 1.0, 0.50], [0.24, 0.0, 0.60]],
	&"rivet": [[0.0, -1.0, 1.10], [0.09, -1.0, 1.10], [0.18, -1.0, 1.10], [0.27, 0.0, 1.48]],
	&"knock": [[0.0, 1.0, 0.66], [0.22, 1.0, 0.66], [0.44, 1.0, 0.66]],
	&"rattle": [[0.0, -2.0, 0.94], [0.06, -2.0, 0.89], [0.12, -2.0, 0.94], [0.18, -1.0, 0.84]],
	&"adventure_jackpot": [[0.0, 0.0, 0.70], [0.21, 1.0, 0.88], [0.40, 2.0, 1.05], [0.76, 3.0, 1.40]],
	&"jackpot": [
		[0.0, 0.0, 0.82], [0.11, 1.0, 0.92], [0.22, 2.0, 1.04], [0.36, 3.0, 1.20],
	],
	&"multiball": [
		[0.0, -1.0, 0.74], [0.075, 0.0, 0.86], [0.15, 1.0, 0.98],
		[0.225, 2.0, 1.12], [0.345, 3.0, 1.30],
	],
	&"hurry_up": [
		[0.0, 0.0, 0.96], [0.07, 1.0, 1.08], [0.14, 2.0, 1.22], [0.235, 2.5, 1.38],
	],
}
## Four overlapping sequences are at most twenty pending strikes.
const MAX_CHIME_SEQUENCES := 4

var game: Game
var table: Table
var _streams := {}
var _voices: Array[AudioStreamPlayer3D] = []
var _next := 0
var _rolling := {}
var _rolling_stream: AudioStream
var _held := {}
var _chimes: Array[Dictionary] = []


func setup(p_game: Game, p_table: Table) -> void:
	process_mode = Node.PROCESS_MODE_PAUSABLE
	game = p_game
	table = p_table
	for key in STREAMS:
		_streams[key] = load(STREAMS[key])
	_rolling_stream = load("res://audio/rolling-noise.wav")
	for i in VOICES:
		var p := _player()
		_voices.append(p)
	game.state_changed.connect(_on_game_state)
	game.adventure_beat.connect(func(_seat: int, stage: StringName, final: bool, _until: float) -> void:
		var stages := game.rules.table.stages
		var index := game.rules.table.stage_index(stage)
		if not final and index >= 0 and CHIME_PATTERNS.has(stages[index]["chime"]):
			_queue_chime(stages[index]["chime"], TableGeometry.surface_point(Vector2.ZERO)))
	game.scored.connect(func(_seat: int, _points: int, reason: StringName, at: Vector3) -> void:
		if reason == game.rules.table.jackpot_reason:
			_queue_chime(&"adventure_jackpot", at)
		elif CHIME_PATTERNS.has(reason):
			_queue_chime(reason, at))
	table.feature.connect(func(kind: StringName, _seat: int, ball: Ball) -> void:
		play(kind, ball.global_position))
	game.drained.connect(func(_seat: int, at: Vector3) -> void: play(&"drain", at))
	if table.routes != null:
		table.routes.hub.kicked.connect(func(ball: Ball, _toward: Vector3) -> void:
			play(&"kicker", ball.global_position))
		for diverter: Diverter in table.routes.diverters.values():
			diverter.swung.connect(func() -> void: play(&"diverter", diverter.global_position))


func _player() -> AudioStreamPlayer3D:
	var p := AudioStreamPlayer3D.new()
	# The listener is the overhead camera; keep everything audible and let
	# position only pan.
	p.attenuation_model = AudioStreamPlayer3D.ATTENUATION_DISABLED
	p.unit_size = 10.0
	p.panning_strength = 0.8
	add_child(p)
	return p


func play(kind: StringName, at: Vector3, gain_db := 0.0, pitch := 1.0) -> void:
	if not _streams.has(kind):
		return
	var p := _voices[_next]
	_next = (_next + 1) % _voices.size()
	p.stream = _streams[kind]
	p.global_position = at
	p.volume_db = LEVELS.get(kind, -8.0) + gain_db
	p.pitch_scale = pitch
	p.play()


func _queue_chime(reason: StringName, at: Vector3) -> void:
	if _chimes.size() >= MAX_CHIME_SEQUENCES:
		_chimes.pop_front()
	var chime := {"pattern": CHIME_PATTERNS[reason], "at": at, "index": 0, "elapsed": 0.0}
	_chimes.append(chime)
	_advance_chime(chime, 0.0)


func _advance_chimes(delta: float) -> void:
	for i in range(_chimes.size() - 1, -1, -1):
		var chime := _chimes[i]
		_advance_chime(chime, delta)
		var pattern: Array = chime["pattern"]
		if chime["index"] >= pattern.size():
			_chimes.remove_at(i)


func _advance_chime(chime: Dictionary, delta: float) -> void:
	chime["elapsed"] += delta
	var pattern: Array = chime["pattern"]
	var index: int = chime["index"]
	while index < pattern.size() and chime["elapsed"] >= pattern[index][0]:
		var note: Array = pattern[index]
		play(&"bank", chime["at"], note[1], note[2])
		index += 1
	chime["index"] = index


func _on_game_state(state: int) -> void:
	# A fresh countdown is the first signal after every mode reset.
	if state in [Game.State.LOBBY, Game.State.COUNTDOWN, Game.State.RESULTS]:
		_chimes.clear()
		for voice in _voices:
			voice.stop()


func _process(delta: float) -> void:
	_advance_chimes(delta)
	_flipper_edges()
	_rolling_balls()


## A coil sound on each flipper's up-stroke and on each plunger release.
func _flipper_edges() -> void:
	for seat in TableGeometry.SEATS:
		var lower: Array = [table.flippers[seat]["left"], table.flippers[seat]["right"]]
		for f: Flipper in lower:
			var was: bool = _held.get(f, false)
			if f.pressed and not was:
				var gain := -10.0 if game.rules.mode == MatchRules.Mode.SCORE_ATTACK else 0.0
				play(&"flipper", f.global_position, gain, randf_range(0.96, 1.04))
			_held[f] = f.pressed
		var plunger: Plunger = table.plungers[seat]
		var firing := plunger.is_firing()
		if firing and not _held.get(plunger, false):
			play(&"launch", plunger.global_position)
		_held[plunger] = firing
		var pulling := plunger.is_pulling()
		if pulling and not _held.get("pull%d" % seat, false):
			play(&"ratchet", plunger.global_position)
		_held["pull%d" % seat] = pulling


func _rolling_balls() -> void:
	var live := {}
	for ball: Ball in game.balls:
		if not is_instance_valid(ball):
			continue
		live[ball] = true
		var p: AudioStreamPlayer3D = _rolling.get(ball)
		if p == null:
			p = _player()
			p.stream = _rolling_stream
			p.play()
			_rolling[ball] = p
		var speed := ball.linear_velocity.length()
		p.global_position = ball.global_position
		p.volume_db = linear_to_db(clampf(speed / 3.0, 0.0, 1.0) * 0.35 + 0.0001)
		p.pitch_scale = 0.85 + clampf(speed / 4.0, 0.0, 0.4)
		if not p.playing:
			p.play()
	for ball in _rolling.keys():
		if not live.has(ball):
			_rolling[ball].queue_free()
			_rolling.erase(ball)
