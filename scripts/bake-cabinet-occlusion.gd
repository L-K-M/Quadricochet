extends SceneTree
## Run from the repo root with
## godot --headless --path godot --script ../scripts/bake-cabinet-occlusion.gd [-- --table=<id>]
## Bake diffuse room visibility on the printed plywood using each table's
## real fixed hardware, into that design's occlusion_path. Without --table
## every table is baked. Moving bodies and clear plastics receive live
## lighting instead.

const SIZE := Vector2i(768, 432)
const RAYS := 48
const REACH := 0.19

func _initialize() -> void:
	_bake_all.call_deferred()


func _bake_all() -> void:
	var only := ""
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--table="):
			only = arg.get_slice("=", 1)
	var ok := true
	for design: TableDesign in Designs.all():
		if only.is_empty() or String(design.id()) == only:
			ok = _bake(design) and ok
	quit(0 if ok else 1)


func _bake(design: TableDesign) -> bool:
	var table := Table.new()
	root.add_child(table)
	var palette := Palette.new(design)
	table.build(palette, design)
	var faces := PackedVector3Array()
	for part: MeshInstance3D in Batcher._static_instances(table):
		if (table.hero != null and table.hero.is_ancestor_of(part)) or part.gi_mode == GeometryInstance3D.GI_MODE_DYNAMIC:
			continue
		var material := part.material_override
		if part.mesh == null or material == palette.playfield or material == palette.ink or material == palette.glass:
			continue
		if material is BaseMaterial3D and material.transparency != BaseMaterial3D.TRANSPARENCY_DISABLED:
			continue
		faces.append_array(part.global_transform * part.mesh.get_faces())
	var bvh := TriangleMesh.new()
	if not bvh.create_from_faces(faces):
		push_error("Could not build the cabinet triangle hierarchy")
		table.free()
		return false
	# A cosine-weighted golden-angle hemisphere estimates diffuse visibility.
	var directions := PackedVector3Array()
	for i in RAYS:
		var r := sqrt((i + 0.5) / RAYS)
		var a := i * PI * (3.0 - sqrt(5.0))
		directions.append(Vector3(cos(a) * r, sqrt(1.0 - r * r), sin(a) * r))
	var out := Image.create_empty(SIZE.x, SIZE.y, false, Image.FORMAT_L8)
	for row in SIZE.y:
		for col in SIZE.x:
			var p := (Vector2(col + 0.5, row + 0.5) / Vector2(SIZE) * 2.0 - Vector2.ONE) * Vector2(TableGeometry.HALF_WIDTH, TableGeometry.HALF_DEPTH)
			var base := TableGeometry.surface_point(p, 0.0016)
			# Rotate the sampling pattern per texel to avoid repeated shadow lobes.
			var turn := fposmod(col * 0.754877666 + row * 0.569840296, 1.0) * TAU
			var basis := Walls.upright(TableGeometry.surface_normal(p.x, p.y)) * Basis(Vector3.UP, turn)
			var occluded := 0.0
			for dir in directions:
				var hit := bvh.intersect_segment(base, base + basis * dir * REACH)
				if not hit.is_empty():
					occluded += 1.0 - smoothstep(0.0, REACH, base.distance_to(hit.position))
			var visibility := 1.0 - occluded / RAYS
			out.set_pixel(col, row, Color(visibility, visibility, visibility))
	var error := out.save_png(design.occlusion_path)
	if error != OK:
		push_error("Could not save %s (%s)" % [design.occlusion_path, error_string(error)])
	print("%s: traced %d rays against %d triangles" % [design.id(), SIZE.x * SIZE.y * RAYS, faces.size() / 3])
	table.free()
	return error == OK
