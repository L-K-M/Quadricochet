class_name RolloverLanes
extends Node3D
## A row of rollover lanes along the fall line, like a machine's top lanes:
## short guide blades with rubber-tipped posts, a wire rollover switch in
## each lane and a lamp below it. A ball passing a switch lights its lane;
## lighting every lane completes the set, which flashes and goes dark.
##
## The seat's lower flipper buttons shift the lit lamps toward the player's
## left or right (a lane change), so a player can steer an unlit lane under
## a ball that is coming down.

signal lit(ball: Ball, index: int)
signal completed(ball: Ball)

const LANE_WIDTH := 0.034
const GUIDE_T := 0.005
const LENGTH := 0.07
const FLASH := 0.9
const LAMP_OFF := 0.1
const LAMP_ON := 3.0

var _lit: Array[bool] = []
var _lamps: Array[StandardMaterial3D] = []
var _flash := 0.0
var _left: Flipper
var _right: Flipper
var _was_left := false
var _was_right := false
## Lane index step toward the player's right: lanes are numbered along +s.
var _right_step := 1


## `bottom` is the seat-local (u, s) centre of the lanes' lower ends.
func setup(table: Table, seat: int, bottom: Vector2, count: int, lamp_color: Color) -> void:
	name = "Lanes%d" % seat
	_right_step = -1 if TableGeometry.is_mirrored(seat) else 1
	_left = table.flippers[seat]["left"]
	_right = table.flippers[seat]["right"]
	var pitch := LANE_WIDTH + GUIDE_T
	var first := bottom.y - pitch * float(count) * 0.5
	for i in count + 1:
		var s := first + pitch * float(i)
		table.rail(seat, [Vector2(bottom.x, s), Vector2(bottom.x + LENGTH, s)], table.palette.steel, GUIDE_T, 0.028, 0.4)
		# Rubber-tipped posts round off both ends of each blade, so balls
		# from the ridge and from the flippers glance into a lane.
		for u: float in [bottom.x, bottom.x + LENGTH]:
			Walls.post(table, table.L(seat, u, s), 0.0045, 0.03, table.palette.chrome, table.palette.rubber)
	for i in count:
		var s := first + pitch * (float(i) + 0.5)
		_add_switch(table, seat, Vector2(bottom.x + LENGTH * 0.5, s))
		var lamp := table.palette.insert(lamp_color)
		var at := table.L(seat, bottom.x - 0.024, s)
		var disc := CylinderMesh.new()
		disc.top_radius = 0.0085
		disc.bottom_radius = 0.0085
		disc.height = 0.0012
		table.add_mesh(disc, table.on_surface(at, 0.0004), lamp)
		table.halo(at, disc.top_radius)
		_lamps.append(lamp)
		_lit.append(false)
	_show()


func _add_switch(table: Table, seat: int, at: Vector2) -> void:
	var p := table.L(seat, at.x, at.y)
	var n := TableGeometry.surface_normal(p.x, p.y)
	var up_lane := table.L(seat, at.x + 0.1, at.y) - p
	var z := Vector3(up_lane.x, 0.0, up_lane.y)
	z = (z - n * z.dot(n)).normalized()
	var area := Area3D.new()
	area.transform = Transform3D(Basis(n.cross(z).normalized(), n, z), TableGeometry.surface_point(p, 0.012))
	var shape := BoxShape3D.new()
	shape.size = Vector3(LANE_WIDTH - 0.008, 0.02, 0.012)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	area.add_child(collider)
	area.monitorable = false
	var index := _lit.size()
	area.body_entered.connect(func(body: Node3D) -> void:
		if body is Ball:
			_roll(index, body))
	add_child(area)
	# The wire actuator, drawn as a thin steel loop across the lane.
	var wire := TorusMesh.new()
	wire.inner_radius = 0.0055
	wire.outer_radius = 0.0068
	wire.rings = 16
	wire.ring_segments = 4
	var at3 := table.on_surface(p, 0.0006)
	at3.basis = at3.basis.scaled(Vector3(1.0, 0.25, 1.6))
	table.add_mesh(wire, at3, table.palette.steel)


func _roll(index: int, ball: Ball) -> void:
	if _flash > 0.0 or _lit[index]:
		return
	_lit[index] = true
	lit.emit(ball, index)
	if not _lit.has(false):
		_flash = FLASH
		completed.emit(ball)
	_show()


func lit_count() -> int:
	return _lit.count(true)


func reset() -> void:
	for i in _lit.size():
		_lit[i] = false
	_flash = 0.0
	_was_left = false
	_was_right = false
	_show()


func _physics_process(delta: float) -> void:
	if _flash > 0.0:
		_flash = maxf(0.0, _flash - delta)
		if _flash == 0.0:
			for i in _lit.size():
				_lit[i] = false
	elif _left != null:
		if _left.pressed and not _was_left:
			_shift(-_right_step)
		if _right.pressed and not _was_right:
			_shift(_right_step)
	if _left != null:
		_was_left = _left.pressed
		_was_right = _right.pressed


## Rotate the lit pattern one lane along `step`.
func _shift(step: int) -> void:
	var n := _lit.size()
	var moved: Array[bool] = []
	moved.resize(n)
	for i in n:
		moved[posmod(i + step, n)] = _lit[i]
	_lit = moved


func _process(_delta: float) -> void:
	_show()


func _show() -> void:
	var blink := _flash > 0.0 and int(_flash * 10.0) % 2 == 0
	for i in _lamps.size():
		var on := _lit[i] if _flash == 0.0 else blink
		_lamps[i].emission_energy_multiplier = LAMP_ON if on else LAMP_OFF
