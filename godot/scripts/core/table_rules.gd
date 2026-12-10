class_name TableRules
extends RefCounted
## The rules that differ between tables, as plain data so MatchRules stays
## free of physics and every table's rules can be tested headless.
##
## Each table tells a three-beat adventure: physical owned shots made in
## order pay a jackpot and drive the table's hero toy. A beat can ask for
## the same shot several times. Score Attack's jackpot goals and timed
## hurry-up calls name the table's own hardware, and one feature lights the
## corner locks. Every shot kind must have a POINTS entry in MatchRules.

var id: StringName
var title := ""
## Beats in order: {id: StringName, name: String, shot: StringName,
## count: int, callout: String, chime: StringName}. `callout` takes the
## seat name and is shown when the beat completes; the final beat's
## callout also takes the formatted jackpot.
var stages: Array[Dictionary] = []
var jackpot_points := 3000
var jackpot_reason: StringName
## Short word for the jackpot popup, such as "Salvage".
var jackpot_label := ""
## Lobby instruction line, ending with the formatted jackpot.
var lobby_line := ""
## Score Attack: shot kind -> hits needed. Any three complete goals pay.
var jackpot_goals := {}
## Score Attack calls these shots in order (PLAN.md 0, Score Attack).
var hurry_shots: Array[StringName] = []
## Player-facing names of this table's shots.
var shot_names := {}
## The feature that lights a corner's lock (PLAN.md 2.5).
var lock_light: StringName = &"bank"


func stage_index(stage_id: StringName) -> int:
	for i in stages.size():
		if stages[i]["id"] == stage_id:
			return i
	return -1


func shot_name(kind: StringName) -> String:
	return shot_names.get(kind, String(kind).capitalize())


static func _stage(p_id: StringName, p_name: String, shot: StringName, count: int,
		callout: String, chime: StringName) -> Dictionary:
	return {"id": p_id, "name": p_name, "shot": shot, "count": count, "callout": callout, "chime": chime}


static func by_id(p_id: StringName) -> TableRules:
	match p_id:
		&"jade_jaguar":
			return jade_jaguar()
		&"iron_colossus":
			return iron_colossus()
		&"ravenhollow":
			return ravenhollow()
	return midnight_salvage()


## Spin the sonar, drop a target, then return a ramp shot to raise the bell.
static func midnight_salvage() -> TableRules:
	var r := TableRules.new()
	r.id = &"midnight_salvage"
	r.title = "Midnight Salvage"
	r.stages = [
		_stage(&"find_wreck", "Find the wreck", &"spinner", 1, "%s found the wreck   ·   Drop a target", &"sonar"),
		_stage(&"wake_deep", "Wake the deep", &"target", 1, "%s woke the kraken   ·   Shoot a ramp", &"kraken"),
		_stage(&"raise_bell", "Raise the bell", &"ramp", 1, "%s raised the bell   +%s", &""),
	]
	r.jackpot_points = 3000
	r.jackpot_reason = &"salvage_jackpot"
	r.jackpot_label = "Salvage"
	r.lobby_line = "Spin the sonar, drop a target, then shoot a ramp to raise the diving bell for +%s."
	r.jackpot_goals = {&"pop": 3, &"spinner": 3, &"target": 2, &"ramp": 1}
	r.hurry_shots = [&"pop", &"target", &"spinner", &"ramp"]
	r.shot_names = {&"pop": "Bumpers", &"spinner": "Spinner", &"target": "Targets", &"ramp": "Ramp"}
	r.lock_light = &"bank"
	return r


## Light the three glyph lanes, strike the captive idol stone, then sink a
## ball in the temple scoop.
static func jade_jaguar() -> TableRules:
	var r := TableRules.new()
	r.id = &"jade_jaguar"
	r.title = "Temple of the Jade Jaguar"
	r.stages = [
		_stage(&"read_glyphs", "Read the glyphs", &"glyphs", 1, "%s read the glyphs   ·   Strike the idol stone", &"glyph"),
		_stage(&"wake_jaguar", "Wake the jaguar", &"captive", 2, "%s woke the jaguar   ·   Sink the temple scoop", &"jaguar"),
		_stage(&"claim_idol", "Claim the idol", &"scoop", 1, "%s claimed the idol   +%s", &""),
	]
	r.jackpot_points = 3500
	r.jackpot_reason = &"idol_jackpot"
	r.jackpot_label = "Idol"
	r.lobby_line = "Light the three glyph lanes, strike the idol stone twice, then sink the temple scoop to claim the jade idol for +%s."
	r.jackpot_goals = {&"pop": 3, &"rollover": 3, &"captive": 2, &"scoop": 1}
	r.hurry_shots = [&"pop", &"rollover", &"captive", &"scoop"]
	r.shot_names = {&"pop": "Bumpers", &"rollover": "Lanes", &"glyphs": "Glyph lanes",
		&"captive": "Idol stone", &"scoop": "Scoop", &"kickback": "Kickback"}
	r.lock_light = &"glyphs"
	return r


## Stoke the furnace with flue spins, rivet the standups, then pour steel
## down the wire ramp.
static func iron_colossus() -> TableRules:
	var r := TableRules.new()
	r.id = &"iron_colossus"
	r.title = "Iron Colossus"
	r.stages = [
		_stage(&"stoke_furnace", "Stoke the furnace", &"spinner", 4, "%s stoked the furnace   ·   Rivet the frame", &"furnace"),
		_stage(&"rivet_frame", "Rivet the frame", &"rivets", 1, "%s riveted the frame   ·   Pour steel down the ramp", &"rivet"),
		_stage(&"wake_colossus", "Wake the colossus", &"ramp", 1, "%s woke the colossus   +%s", &""),
	]
	r.jackpot_points = 4000
	r.jackpot_reason = &"colossus_jackpot"
	r.jackpot_label = "Colossus"
	r.lobby_line = "Spin the flue four times, rivet all four standups, then pour steel down the wire ramp to wake the colossus for +%s."
	r.jackpot_goals = {&"pop": 3, &"spinner": 4, &"standup": 3, &"ramp": 1}
	r.hurry_shots = [&"pop", &"standup", &"spinner", &"ramp"]
	r.shot_names = {&"pop": "Bumpers", &"spinner": "Flue", &"standup": "Rivets", &"rivets": "Rivet line",
		&"ramp": "Wire ramp", &"post": "Post"}
	r.lock_light = &"rivets"
	return r


## Knock down the gravestones, rattle the shutters with the bumpers, then
## sink the opened crypt.
static func ravenhollow() -> TableRules:
	var r := TableRules.new()
	r.id = &"ravenhollow"
	r.title = "Ravenhollow Manor"
	r.stages = [
		_stage(&"open_crypt", "Open the crypt", &"bank", 1, "%s opened the crypt   ·   Rattle the shutters", &"knock"),
		_stage(&"rattle_shutters", "Rattle the shutters", &"pop", 5, "%s rattled the shutters   ·   Sink the crypt", &"rattle"),
		_stage(&"raise_ghost", "Raise the ghost", &"crypt", 1, "%s raised the ghost   +%s", &""),
	]
	r.jackpot_points = 3500
	r.jackpot_reason = &"ghost_jackpot"
	r.jackpot_label = "Ghost"
	r.lobby_line = "Knock down the gravestones, rattle the shutters with five bumper hits, then sink the crypt to raise the ghost for +%s."
	r.jackpot_goals = {&"pop": 4, &"target": 3, &"spinner": 3, &"crypt": 1}
	r.hurry_shots = [&"pop", &"target", &"spinner", &"crypt"]
	r.shot_names = {&"pop": "Bumpers", &"target": "Gravestones", &"bank": "Gravestones",
		&"spinner": "Stair spinner", &"crypt": "Crypt", &"kickback": "Kickback"}
	r.lock_light = &"bank"
	return r
