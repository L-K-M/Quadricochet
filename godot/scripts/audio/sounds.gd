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
	&"drain": "res://audio/drain-drop.wav",
}
const LEVELS := {
	&"flipper": -6.0, &"launch": -8.0, &"ratchet": -14.0, &"pop": -9.0, &"sling": -8.0,
	&"target": -6.0, &"bank": -8.0, &"ramp": -10.0, &"drain": -6.0,
}

var game: Game
var table: Table
var _streams := {}
var _voices: Array[AudioStreamPlayer3D] = []
var _next := 0
var _rolling := {}
var _rolling_stream: AudioStream
var _held := {}


func setup(p_game: Game, p_table: Table) -> void:
	game = p_game
	table = p_table
	game.scored.connect(func(_seat: int, _points: int, reason: StringName, at: Vector3) -> void:
		if reason == &"jackpot":
			play(&"bank", at, 3.0, 0.85))
	for key in STREAMS:
		_streams[key] = load(STREAMS[key])
	_rolling_stream = load("res://audio/rolling-noise.wav")
	for i in VOICES:
		var p := _player()
		_voices.append(p)
	table.feature.connect(func(kind: StringName, _seat: int, ball: Ball) -> void:
		play(kind, ball.global_position))
	game.drained.connect(func(_seat: int, at: Vector3) -> void: play(&"drain", at))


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


func _process(_delta: float) -> void:
	if get_tree().paused:
		for p: AudioStreamPlayer3D in _rolling.values():
			p.volume_db = -80.0
		return
	_flipper_edges()
	_rolling_balls()


## A coil sound on each flipper's up-stroke and on each plunger release.
func _flipper_edges() -> void:
	for seat in TableGeometry.SEATS:
		var lower: Array = [table.flippers[seat]["left"], table.flippers[seat]["right"]]
		for f: Flipper in lower:
			var was: bool = _held.get(f, false)
			if f.pressed and not was:
				play(&"flipper", f.global_position, 0.0, randf_range(0.96, 1.04))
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
