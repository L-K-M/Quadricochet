class_name ManorDesign
extends TableDesign
## Ravenhollow Manor: a Victorian ghost story. Each corner has upper
## flippers on both walls, a crypt high on the outer side whose scoop (the
## lock) is walled in behind three gravestone drop targets, a "stair"
## spinner between two posts on the inner side, three pop bumpers (the
## rattling shutters) and a kickback in the outer outlane that the
## gravestones relight. Two bumpers stand on the ridge near the rosette,
## and the manor house hangs over it.

## The crypt: an alcove open toward the flippers, closed by the gravestones.
const CRYPT_MOUTH_U := 0.79
const CRYPT_BACK_U := 0.905
const CRYPT_S := -0.16
const CRYPT_HALF := 0.052
const GRAVES := [Vector2(0.79, -0.19), Vector2(0.79, -0.16), Vector2(0.79, -0.13)]
const SPINNER := Vector2(0.72, 0.19)
const BUMPERS := [Vector2(0.60, -0.02), Vector2(0.63, 0.09), Vector2(0.72, 0.035)]
const KICKBACK := Vector2(0.13, -0.295)


func _init() -> void:
	rules = TableRules.ravenhollow()
	blurb = "A Victorian ghost story. Knock down the gravestones, rattle the shutters, raise the ghost."
	highlights = ["Gravestone drop targets", "Crypt scoops", "Twin upper flippers", "Stair spinners"]
	print_path = "res://art/ravenhollow-manor.webp"
	occlusion_path = "res://art/ravenhollow-manor-occlusion.png"
	lacquer = Color(0.06, 0.03, 0.06)
	lacquer_light = Color(0.10, 0.055, 0.10)
	stripe = Color(0.84, 0.86, 0.72)
	ink_tint = Color(0.38, 0.33, 0.38)
	rubber = Color(0.32, 0.11, 0.40)
	bumper_cream = Color(0.86, 0.85, 0.80)
	bumper_burst = Color(0.30, 0.07, 0.36)
	accent = Color(0.82, 0.88, 0.72)
	plates = ["RAVENHOLLOW MANOR", "GRAVES  •  SHUTTERS  •  CRYPT"]


func make_hero() -> HeroToy:
	const PATH := "res://scripts/render/manor_house.gd"
	return load(PATH).new() if ResourceLoader.exists(PATH) else null


func build_corner(table: Table, seat: int) -> void:
	var palette := table.palette
	# Upper flippers on both walls, each with a guide closing the gap
	# between its pivot and the wall.
	for k: float in [-1.0, 1.0]:
		var pivot := Vector2(0.50, k * (TableGeometry.ROW_HALF - 0.035))
		table.add_upper_flipper(seat, pivot, pivot + Vector2(-0.018, -k * 0.068))
		table.rail(seat, [Vector2(pivot.x + 0.06, k * (TableGeometry.ROW_HALF - 0.003)),
			Vector2(pivot.x + 0.004, pivot.y + k * 0.006)], palette.chrome, 0.006, 0.03)
	_build_crypt(table, seat)
	# The stair spinner hangs between two posts on the inner side.
	table.add_spinner(seat, SPINNER, SPINNER + Vector2(0.1, 0.0))
	for k: float in [-1.0, 1.0]:
		Walls.post(table, table.L(seat, SPINNER.x, SPINNER.y + k * 0.034), 0.007, 0.035, palette.chrome, palette.rubber)
	for p: Vector2 in BUMPERS:
		table.add_bumper(seat, p)
	# The kickback is lit at the start and relit when the gravestones fall.
	var kickback := Kickback.new()
	table.add_child(kickback)
	kickback.setup(table, seat, KICKBACK, Vector2(1.0, 0.0))
	kickback.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"kickback", seat, ball))
	table.devices.append(kickback)
	table.feature.connect(func(kind: StringName, at_seat: int, _ball: Ball) -> void:
		if kind == &"bank" and at_seat == seat:
			kickback.arm())
	table.shot_insert(&"pop", table.L(seat, 0.51, 0.0), table.L(seat, 0.60, -0.02))
	table.shot_insert(&"target", table.L(seat, 0.70, -0.16), table.L(seat, 0.79, -0.16))
	table.shot_insert(&"spinner", table.L(seat, 0.62, 0.19), table.L(seat, 0.72, 0.19))
	table.shot_insert(&"crypt", table.L(seat, 0.735, -0.105), table.L(seat, 0.80, -0.13))


## The crypt alcove and its gravestones. The stones stay down for the
## lock window they open, and never rise while a ball is inside the crypt,
## held in its lock included.
func _build_crypt(table: Table, seat: int) -> void:
	var palette := table.palette
	var lo := CRYPT_S - CRYPT_HALF
	var hi := CRYPT_S + CRYPT_HALF
	table.rail(seat, [Vector2(CRYPT_MOUTH_U - 0.004, lo), Vector2(CRYPT_BACK_U, lo),
		Vector2(CRYPT_BACK_U, hi), Vector2(CRYPT_MOUTH_U - 0.004, hi)], palette.steel, 0.006, 0.035, 0.3, palette.rubber)
	table.add_saucer(seat, Vector2(0.855, CRYPT_S), Vector2(0.30, CRYPT_S + 0.04), &"crypt")
	var graves := table.add_bank(seat, GRAVES, Vector2(-1.0, 0.0), LockCycle.WINDOW)
	table.progress[seat] = graves
	var inside := func() -> bool:
		if not table.balls_provider.is_valid():
			return false
		for ball: Ball in table.balls_provider.call():
			var l := TableGeometry.world_to_local(seat, Vector2(ball.global_position.x, ball.global_position.z))
			if l.x > CRYPT_MOUTH_U - 0.02 and l.x < CRYPT_BACK_U and absf(l.y - CRYPT_S) < CRYPT_HALF:
				return true
		return false
	graves.hold_down = inside


func build_centre(table: Table) -> void:
	# Two bumpers on the ridge close to the rosette.
	for z: float in [-0.24, 0.24]:
		var p := Vector2(0.0, z)
		table.shot_insert(&"pop", p + Vector2(0.068, 0.0), p)
		var b := PopBumper.new()
		b.setup(p, table.palette.bumper_cap(), table.palette.chrome, table.palette.rubber)
		table.add_child(b)
		table.bumpers.append(b)
		b.fired.connect(func(ball: Ball) -> void: table.feature.emit(&"pop", 0, ball))
