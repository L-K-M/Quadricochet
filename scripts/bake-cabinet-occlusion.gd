extends SceneTree
## Run from the repo root with
## godot --headless --path godot --script ../scripts/bake-cabinet-occlusion.gd
## Bake diffuse room visibility on the printed plywood using the real fixed
## hardware. Moving bodies and clear plastics receive live lighting instead.

const SIZE := Vector2i(768, 432)
const RAYS := 48
const REACH := 0.19
const OUTPUT := "res://art/cabinet-occlusion.png"

func _initialize() -> void:
	_bake.call_deferred()


func _bake() -> void:
	var table := Table.new()
	root.add_child(table)
	var palette := Palette.new()
	table.build(palette)
	var faces := PackedVector3Array()
	for part: MeshInstance3D in Batcher._static_instances(table):
		if table.diving_bell.is_ancestor_of(part) or part.gi_mode == GeometryInstance3D.GI_MODE_DYNAMIC:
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
		quit(1)
		return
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
	var error := out.save_png(OUTPUT)
	if error != OK:
		push_error("Could not save %s (%s)" % [OUTPUT, error_string(error)])
	print("Traced %d rays against %d triangles" % [SIZE.x * SIZE.y * RAYS, faces.size() / 3])
	table.free()
	quit(0 if error == OK else 1)
