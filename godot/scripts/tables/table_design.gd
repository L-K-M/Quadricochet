class_name TableDesign
extends RefCounted
## One playfield for the shared cabinet. Every table keeps the cabinet
## standard that the match rules rely on: the ridge and pitch, four lower
## playfields with two flippers, slingshots, inlanes, outlanes, a shooter
## lane and an apron, the centre dome and rosette, and a lock saucer in
## every corner. A design adds its own corner hardware and centre pieces,
## its printed artwork and finishes, its hero toy and its TableRules.
##
## Corner hardware is authored for seat 1 in pocket-local (u, s) and the
## table reflects it, as for the shared hardware (TableGeometry). Keep the
## middle of each row above u = 0.8 open, so shots still cross the ridge
## into the other corners (PLAN.md 1.1 and 2.5).

enum Layout { STRAIGHT, CENTRE }
var layout := Layout.STRAIGHT
var rules: TableRules
## The table's setting in one sentence, for the table selector; the
## selector states the goal from TableRules.lobby_line.
var blurb := ""
var print_path := ""
var occlusion_path := ""
## Lacquer under the print, the printed pinstripes, and how strongly each
## ink channel shows through the varnish.
var lacquer := Color(0.055, 0.085, 0.165)
var lacquer_light := Color(0.085, 0.12, 0.22)
var stripe := Color(0.90, 0.83, 0.66)
var ink_tint := Color(0.31, 0.36, 0.40)
var rubber := Color(0.62, 0.07, 0.06)
var bumper_cream := Color(0.93, 0.88, 0.76)
var bumper_burst := Color(0.55, 0.055, 0.035)
## Selector accent and cabinet plate lettering.
var accent := Color(0.89, 0.79, 0.59)
## Enamel legends on the top and bottom of the steel surround.
var plates: Array[String] = []


func id() -> StringName:
	return rules.id


func title() -> String:
	return rules.title


## Add this table's hardware to one corner after the shared corner parts.
func build_corner(_table: Table, _seat: int) -> void:
	pass


## Add this table's centre pieces after the dome and rosette.
func build_centre(_table: Table) -> void:
	pass


## How far short of its point the plastic over each lane guide stops, to
## clear anything the design stands there (Table._build_lane_guide).
func lane_guide_cap_inset() -> float:
	return 0.0


func make_hero() -> HeroToy:
	return null


## Materials of this table's own static parts that may be merged into the
## table's batches.
func static_materials() -> Array:
	return []
