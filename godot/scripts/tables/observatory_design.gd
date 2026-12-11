class_name ObservatoryDesign
extends TableDesign
## Star lanes feed a crescent of bumpers. A shot straight through the
## rotating dial continues toward the brass orrery over the rosette.

const LANES := Vector2(0.88, -0.14)
const DIAL := Vector2(0.76, 0.244)
const SCOOP := Vector2(0.86, 0.074)


func _init() -> void:
	layout = Layout.CENTRE
	rules = TableRules.solar_observatory()
	blurb = "Aim through the dial toward the sun."
	print_path = "res://art/solar-observatory.webp"
	occlusion_path = "res://art/solar-observatory-occlusion.png"
	lacquer = Color("101631")
	lacquer_light = Color("202954")
	stripe = Color("ffd185")
	ink_tint = Color(0.38, 0.37, 0.46)
	rubber = Color("189590")
	bumper_cream = Color("ffe7af")
	bumper_burst = Color("21549b")
	accent = stripe
	plates = ["SOLAR OBSERVATORY", "STARS  •  DIAL  •  ECLIPSE"]


func make_hero() -> HeroToy:
	return Orrery.new()


func build_corner(table: Table, seat: int) -> void:
	table.add_spinner(seat, DIAL, DIAL + table.lower_frame.x)
	table.add_saucer(seat, SCOOP, Vector2(0.25, 0.12), &"scoop")
	for p: Vector2 in [Vector2(0.55, -0.13), Vector2(0.625, -0.02), Vector2(0.75, 0.016)]:
		table.add_bumper(seat, p)
	table.add_rollovers(seat, LANES, Color("80e1ff"))
	table.shot_insert(&"rollover", table.L(seat, 0.80, -0.14), table.L(seat, LANES.x, LANES.y))
	table.shot_insert(&"pop", table.L(seat, 0.55, -0.005), table.L(seat, 0.625, -0.02))
	table.shot_insert(&"spinner", table.L(seat, 0.68, 0.214), table.L(seat, DIAL.x, DIAL.y))
	table.shot_insert(&"scoop", table.L(seat, 0.79, 0.085), table.L(seat, SCOOP.x, SCOOP.y))
