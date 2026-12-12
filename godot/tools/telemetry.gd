extends SceneTree
## Match telemetry: plays whole matches with four computer players, headless,
## and reports the measures docs/design/plan.md sets targets for.
##
##   scripts/godot.sh telemetry [--tables=a,b] [--matches=3] [--json]
##
## Each match runs on a fresh table in the same physics space, in order, so a
## run is repeatable on one machine but results shift when earlier matches
## change (see the tests' note on the shared physics space). Compare runs of
## the same table list and match count.

## Reasons that score without aiming: bumpers, slings and kickbacks.
const PASSIVE := [&"pop", &"sling", &"kickback"]
## Reasons that come from beating or taking from another player. Only
## "attack" exists today; the others are the reasons docs/design/plan.md
## names for its steals, revenge, bounty and lock rules, and must keep these
## names when those rules land.
const INTERACTION := [&"attack", &"steal", &"stolen_bonus", &"revenge", &"bounty", &"lock_toll", &"lock_steal"]
## How often ball positions are sampled.
const SAMPLE := 0.1
## A gap between a player's scoring events longer than this is a drought.
const DROUGHT := 30.0

var _json := false


func _initialize() -> void:
	_run.call_deferred()


func _run() -> void:
	await process_frame
	var ids: Array[StringName] = []
	var matches := 3
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--tables="):
			for id in arg.get_slice("=", 1).split(",", false):
				ids.append(StringName(id))
			if ids.is_empty():
				push_error("--tables= names no table")
				quit(2)
				return
		elif arg.begins_with("--matches="):
			matches = maxi(1, int(arg.get_slice("=", 1)))
		elif arg == "--json":
			_json = true
	var known: Array[StringName] = []
	for design in Designs.all():
		known.append(design.id())
	if ids.is_empty():
		ids = known
	for id in ids:
		if not known.has(id):
			push_error("unknown table %s; tables: %s" % [id, ", ".join(known)])
			quit(2)
			return
	var all: Array[Dictionary] = []
	for id in ids:
		var runs: Array[Dictionary] = []
		for i in matches:
			var result := await _play(id, i)
			runs.append(result)
			if _json:
				print("TELEMETRY " + JSON.stringify(result))
		_report(String(id), runs)
		all.append_array(runs)
	if ids.size() > 1:
		_report("all tables", all)
	quit(0)


## One four-computer match on a fresh table.
func _play(id: StringName, rematch: int) -> Dictionary:
	var design := Designs.by_id(id)
	var world := Node3D.new()
	root.add_child(world)
	var palette := Palette.new(design)
	var table := Table.new()
	world.add_child(table)
	table.build(palette, design)
	var game := Game.new()
	world.add_child(game)
	game.setup(palette, table)
	game.rematches = rematch
	var events: Array = []
	var recoveries := [0]
	var multiballs := [0]
	var jackpots := [0]
	game.scored.connect(func(seat: int, points: int, reason: StringName, _at: Vector3) -> void:
		events.append([game.rules.elapsed, seat, points, reason]))
	game.recovered.connect(func(_seat: int, _at: Vector3) -> void: recoveries[0] += 1)
	game.multiball.connect(func(_seat: int) -> void: multiballs[0] += 1)
	game.adventure_beat.connect(func(_seat: int, _stage: StringName, final: bool, _until: float) -> void:
		if final:
			jackpots[0] += 1)
	game.start_demo()
	var empty := {1: 0.0, 2: 0.0, 3: 0.0, 4: 0.0}
	var sampled := 0.0
	var clock := 0.0
	var region := {}
	var crossings := 0
	var leader := 0
	var lead_changes := 0
	var dt := 1.0 / Engine.physics_ticks_per_second
	var limit := Game.COUNTDOWN + MatchRules.MATCH_SECONDS + 1.0
	var t := 0.0
	while t < limit and game.state != Game.State.RESULTS:
		await physics_frame
		t += dt
		if game.state != Game.State.PLAYING:
			continue
		clock += dt
		if clock < SAMPLE:
			continue
		clock = 0.0
		sampled += SAMPLE
		var occupied := {}
		for ball: Ball in game.balls:
			if not is_instance_valid(ball) or ball.is_queued_for_deletion() or ball.freeze:
				continue
			var p := ball.global_position
			var seat := TableGeometry.seat_at(p.x, p.z)
			occupied[seat] = true
			if region.get(ball.serial, seat) != seat:
				crossings += 1
			region[ball.serial] = seat
		for seat in TableGeometry.SEATS:
			if not occupied.has(seat) and not _ball_in_lane(game, seat):
				empty[seat] += SAMPLE
		var winners := game.rules.winners()
		if winners.size() == 1 and winners[0] != leader:
			if leader != 0:
				lead_changes += 1
			leader = winners[0]
	var result := _summarise(game, events, empty, sampled)
	result["table"] = String(id)
	result["recoveries"] = recoveries[0]
	result["multiballs"] = multiballs[0]
	result["adventures"] = jackpots[0]
	result["crossings"] = crossings
	result["lead_changes"] = lead_changes
	world.queue_free()
	await process_frame
	await process_frame
	return result


func _ball_in_lane(game: Game, seat: int) -> bool:
	for ball: Ball in game.balls:
		if is_instance_valid(ball) and game._in_lane(seat, ball):
			return true
	return false


func _summarise(game: Game, events: Array, empty: Dictionary, sampled: float) -> Dictionary:
	var positive := 0
	var passive := 0
	var interaction := 0
	var droughts := 0
	var empty_share := {}
	for seat in TableGeometry.SEATS:
		empty_share[seat] = empty[seat] / maxf(sampled, 0.001)
		var last := 0.0
		var longest := 0.0
		for e in events:
			if e[1] == seat and int(e[2]) > 0:
				longest = maxf(longest, float(e[0]) - last)
				last = float(e[0])
		longest = maxf(longest, game.rules.elapsed - last)
		if longest > DROUGHT:
			droughts += 1
	for e in events:
		var points := int(e[2])
		if points <= 0:
			continue
		positive += points
		if PASSIVE.has(e[3]):
			passive += points
		if INTERACTION.has(e[3]):
			interaction += points
	var attacks := 0
	for e in events:
		if e[3] == &"attack":
			attacks += 1
	var negative := 0
	for seat in TableGeometry.SEATS:
		if int(game.rules.scores[seat]) < 0:
			negative += 1
	var drains := 0
	for seat in TableGeometry.SEATS:
		drains += int(game.rules.drains[seat])
	return {
		"scores": game.rules.scores.duplicate(),
		"empty_share": empty_share,
		"points": positive,
		"passive_points": passive,
		"interaction_points": interaction,
		"droughts": droughts,
		"negative_scores": negative,
		"drains": drains,
		"attacks": attacks,
	}


func _report(label: String, runs: Array[Dictionary]) -> void:
	var n := float(runs.size())
	var empties: Array[float] = []
	var over_half := 0
	var points := 0
	var passive := 0
	var interaction := 0
	var droughts := 0
	var negative := 0
	var sums := {"recoveries": 0, "multiballs": 0, "adventures": 0, "drains": 0, "attacks": 0,
		"crossings": 0, "lead_changes": 0}
	for r in runs:
		for seat in r["empty_share"]:
			var share: float = r["empty_share"][seat]
			empties.append(share)
			if share > 0.5:
				over_half += 1
		points += int(r["points"])
		passive += int(r["passive_points"])
		interaction += int(r["interaction_points"])
		droughts += int(r["droughts"])
		negative += int(r["negative_scores"])
		for key in sums:
			sums[key] += int(r[key])
	empties.sort()
	var seats := float(empties.size())
	print("== %s (%d matches)" % [label, runs.size()])
	print("  recoveries per match         %.1f" % (sums["recoveries"] / n))
	print("  median empty-corner share    %d%%" % roundi(100.0 * empties[empties.size() / 2]))
	print("  corners empty over half      %d%%" % roundi(100.0 * over_half / seats))
	print("  multiballs per match         %.1f" % (sums["multiballs"] / n))
	print("  adventures per match         %.1f" % (sums["adventures"] / n))
	print("  passive share of points      %d%%" % roundi(100.0 * passive / maxf(points, 1.0)))
	print("  interaction share of points  %d%%" % roundi(100.0 * interaction / maxf(points, 1.0)))
	print("  attack drains / all drains   %d / %d" % [sums["attacks"], sums["drains"]])
	print("  negative final scores        %d of %d" % [negative, int(seats)])
	print("  30 s scoring droughts        %d%%" % roundi(100.0 * droughts / seats))
	print("  crossings per match          %.1f" % (sums["crossings"] / n))
	print("  lead changes per match       %.1f" % (sums["lead_changes"] / n))
