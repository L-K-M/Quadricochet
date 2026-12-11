extends TestCase
## Every table's hero toy stays visual dressing: inside its envelope over
## the centre, without colliders, deterministic for a stage and time, and
## cheap to draw.

const HEROES := [
	"res://scripts/render/diving_bell.gd",
	"res://scripts/render/jaguar_temple.gd",
	"res://scripts/render/colossus.gd",
	"res://scripts/render/manor_house.gd",
	"res://scripts/render/orrery.gd",
	"res://scripts/render/mountain_express.gd",
]
const POSES := [[0, 0.0], [1, 0.3], [1, 2.0], [2, 0.6], [2, 3.0], [3, 0.4], [3, 1.5], [3, 4.0]]
## Separate draw calls a toy may cost (each mesh surface or MultiMesh).
const DRAW_BUDGET := 40
## The diving bell predates the envelope. Its helmet rim and reveal iris
## rise up to 31 mm through the glass pane; unseen from the overhead camera,
## so it is allowed this much until the bell is reworked.
const GLASS_OVERSHOOT := {"diving_bell": 0.032}


func _heroes() -> Array[HeroToy]:
	var out: Array[HeroToy] = []
	for path: String in HEROES:
		if not ResourceLoader.exists(path):
			continue
		var script: GDScript = load(path)
		var hero: HeroToy = script.new()
		hero.name = path.get_file().get_basename()
		out.append(hero)
	return out


func _host() -> Node3D:
	world = Node3D.new()
	tree.root.add_child(world)
	return world


## Every vertex of every drawn surface, in table coordinates. MultiMesh
## instance data lives in the rendering server, which is a stub when the
## suite runs headless; run the suite with a window to check those parts.
func _vertices(hero: HeroToy) -> PackedVector3Array:
	var headless := DisplayServer.get_name() == "headless"
	var out := PackedVector3Array()
	for node in _descendants(hero):
		if not node.is_visible_in_tree():
			continue
		if node is MeshInstance3D and (node as MeshInstance3D).mesh != null:
			var mi: MeshInstance3D = node
			out.append_array(_mesh_points(mi.mesh, mi.global_transform))
		elif not headless and node is MultiMeshInstance3D and (node as MultiMeshInstance3D).multimesh != null:
			var mmi: MultiMeshInstance3D = node
			var mm := mmi.multimesh
			var count := mm.instance_count if mm.visible_instance_count < 0 else mm.visible_instance_count
			for i in count:
				out.append_array(_mesh_points(mm.mesh, mmi.global_transform * mm.get_instance_transform(i)))
	return out


func _mesh_points(mesh: Mesh, xf: Transform3D) -> PackedVector3Array:
	var out := PackedVector3Array()
	for surface in mesh.get_surface_count():
		var arrays := mesh.surface_get_arrays(surface)
		for v: Vector3 in arrays[Mesh.ARRAY_VERTEX]:
			out.append(xf * v)
	return out


func _descendants(node: Node) -> Array[Node]:
	var out: Array[Node] = []
	for child in node.get_children():
		out.append(child)
		out.append_array(_descendants(child))
	return out


func test_hero_toys_stay_inside_their_envelope() -> void:
	var host := _host()
	var heroes := _heroes()
	check(heroes.size() >= 1, "at least one hero toy exists")
	for hero in heroes:
		host.add_child(hero)
		hero.build()
		for pose: Array in POSES:
			hero.set_progress(pose[0], pose[1])
			var worst := ""
			var lift: float = GLASS_OVERSHOOT.get(String(hero.name), 0.0)
			for v in _vertices(hero):
				var inside := HeroToy.allows(v) or (v.y > HeroToy.GLASS_PANE and v.y <= HeroToy.GLASS_PANE + lift
					and HeroToy.allows(Vector3(v.x, HeroToy.GLASS_PANE, v.z)))
				if not inside:
					worst = "(%.3f, %.3f, %.3f) r %.3f" % [v.x, v.y, v.z, Vector2(v.x, v.z).length()]
					break
			check(worst.is_empty(), "%s at stage %d, %.1f s leaves its envelope at %s" % [hero.name, pose[0], pose[1], worst])


func test_hero_toys_have_no_colliders_and_fit_the_draw_budget() -> void:
	var host := _host()
	for hero in _heroes():
		host.add_child(hero)
		hero.build()
		hero.set_progress(3, 1.0)
		var draws := 0
		for node in _descendants(hero):
			check(not node is CollisionObject3D and not node is CollisionShape3D,
				"%s has no physics node (%s)" % [hero.name, node.name])
			if node is MeshInstance3D and (node as MeshInstance3D).mesh != null:
				draws += (node as MeshInstance3D).mesh.get_surface_count()
			elif node is MultiMeshInstance3D:
				draws += 1
		check(draws <= DRAW_BUDGET, "%s costs %d draw calls (budget %d)" % [hero.name, draws, DRAW_BUDGET])


func test_hero_toy_poses_depend_only_on_stage_and_time() -> void:
	var host := _host()
	for hero in _heroes():
		host.add_child(hero)
		hero.build()
		hero.set_progress(3, 2.7)
		hero.set_progress(2, 1.1)
		var after_reveal := _pose(hero)
		hero.set_progress(0, 0.0)
		hero.set_progress(2, 1.1)
		var after_reset := _pose(hero)
		var differs := 0
		for key in after_reveal:
			if not after_reset.has(key) or not (after_reset[key] as Transform3D).is_equal_approx(after_reveal[key]):
				differs += 1
		check(differs == 0, "%s: %d parts depend on the previous stage" % [hero.name, differs])


func _pose(hero: HeroToy) -> Dictionary:
	var out := {}
	for node in _descendants(hero):
		if node is Node3D:
			out[hero.get_path_to(node)] = (node as Node3D).global_transform
	return out


func test_hanging_toys_clear_the_crossfire_tracks() -> void:
	# Both tracks descend from the same fork height. Even the lowest
	# moving part must clear a ball at that height above the crossing.
	for design in [SalvageDesign.new(), ColossusDesign.new()]:
		build_world(design)
		var ramp: Ramp = table.ramps[1]
		var fork := TableGeometry.surface_point(ramp.centreline[Table.RAMP_FORK], ramp.heights[Table.RAMP_FORK])
		var minimum := fork.y + 2.0 * TableGeometry.BALL_RADIUS + HeroToy.BALL_CLEARANCE
		for pose: Array in POSES:
			table.hero.set_progress(pose[0], pose[1])
			var lowest := INF
			for v in _vertices(table.hero):
				lowest = minf(lowest, v.y)
			check(lowest >= minimum, "%s stage %d clears the track (%.3f vs %.3f)" % [design.id(), pose[0], lowest, minimum])
		cleanup()
		await tree.process_frame
