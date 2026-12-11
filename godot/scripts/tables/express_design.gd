class_name ExpressDesign
extends TableDesign
## A long outside run up to the wheel, a diagonal row of semaphore
## targets and a station above the pass between the bumpers.

const SIGNALS := [Vector2(0.66, -0.16), Vector2(0.68, -0.13), Vector2(0.70, -0.10)]
const WHEEL := Vector2(0.72, -0.26)
const STATION := Vector2(0.93, -0.04)


func _init() -> void:
	layout = Layout.CENTRE
	rules = TableRules.switchback_express()
	blurb = "Shoot across the pass to the mountain railway."
	print_path = "res://art/switchback-express.webp"
	occlusion_path = "res://art/switchback-express-occlusion.png"
	lacquer = Color("0c2b30")
	lacquer_light = Color("15505a")
	stripe = Color("fff0c4")
	ink_tint = Color(0.40, 0.38, 0.35)
	rubber = Color("a82e1c")
	bumper_cream = stripe
	bumper_burst = Color("c43a16")
	accent = Color("ff874e")
	plates = ["SWITCHBACK EXPRESS", "SIGNALS  •  STEAM  •  SUMMIT"]


func make_hero() -> HeroToy:
	return MountainExpress.new()


func build_corner(table: Table, seat: int) -> void:
	table.add_spinner(seat, WHEEL, WHEEL + Vector2.RIGHT)
	table.add_saucer(seat, STATION, Vector2(0.30, -0.03), &"scoop")
	table.progress[seat] = table.add_bank(seat, SIGNALS, Vector2(-0.03, 0.02).normalized())
	for p: Vector2 in [Vector2(0.53, 0.04), Vector2(0.68, 0.105), Vector2(0.82, 0.045)]:
		table.add_bumper(seat, p)
	table.shot_insert(&"target", table.L(seat, 0.60, -0.08), table.L(seat, 0.68, -0.13))
	table.shot_insert(&"pop", table.L(seat, 0.45, 0.04), table.L(seat, 0.53, 0.04))
	table.shot_insert(&"spinner", table.L(seat, 0.61, -0.26), table.L(seat, WHEEL.x, WHEEL.y))
	table.shot_insert(&"scoop", table.L(seat, 0.85, -0.04), table.L(seat, STATION.x, STATION.y))
