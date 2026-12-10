extends SceneTree
## Render a table's hero toy for review. Run from the repo root (not headless):
##
##   godot --path godot --script ../scripts/render-hero.gd -- --out=/abs/shot.png \
##       [--design=<table id>] [--hero=res://scripts/render/<toy>.gd] \
##       [--stage=0..3] [--time=<seconds into the stage>] [--view=top|angle|table|corner]
##
## --design builds that table (default Midnight Salvage); --hero replaces the
## table's toy with another HeroToy script. `top` frames the centre as the
## game camera sees it, `angle` is a three-quarter close-up, `table` the
## whole cabinet, and `corner` looks up seat 1's field from behind its
## flippers.

var _out := ""
var _view := "angle"
var _frames := 45


func _initialize() -> void:
	_render.call_deferred()


func _render() -> void:
	var design_id := "midnight_salvage"
	var hero_path := ""
	var stage := 0
	var time := 1.0
	for arg in OS.get_cmdline_user_args():
		var value := arg.get_slice("=", 1)
		if arg.begins_with("--out="):
			_out = value
		elif arg.begins_with("--design="):
			design_id = value
		elif arg.begins_with("--hero="):
			hero_path = value
		elif arg.begins_with("--stage="):
			stage = int(value)
		elif arg.begins_with("--time="):
			time = float(value)
		elif arg.begins_with("--view="):
			_view = value
	if _out.is_empty():
		push_error("--out=<png path> is required")
		quit(2)
		return
	DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
	DisplayServer.window_set_size(Vector2i(1280, 800))
	var stage_node := Stage.new()
	root.add_child(stage_node)
	stage_node.build()
	var design := Designs.by_id(StringName(design_id))
	var palette := Palette.new(design)
	var table := Table.new()
	root.add_child(table)
	table.build(palette, design)
	if not hero_path.is_empty():
		if table.hero != null:
			table.hero.free()
		var script: GDScript = load(hero_path)
		table.hero = script.new()
		table.add_child(table.hero)
		table.hero.build()
	if table.hero != null:
		table.hero.set_progress(stage, time)
	var cam := stage_node.camera
	match _view:
		"top":
			cam.fov = 9.0
		"angle":
			cam.fov = 30.0
			cam.global_transform = Transform3D(Basis.IDENTITY, Vector3(0.42, 0.62, 0.52)).looking_at(Vector3(0.0, 0.24, 0.0))
		"corner":
			cam.fov = 40.0
			var eye := TableGeometry.local_point(1, 0.2, -0.05, 0.45)
			cam.global_transform = Transform3D(Basis.IDENTITY, eye).looking_at(TableGeometry.local_point(1, 0.72, -0.02))
	for i in _frames:
		await process_frame
	await RenderingServer.frame_post_draw
	var error := root.get_texture().get_image().save_png(_out)
	print("saved %s (%s)" % [_out, error_string(error)])
	quit(0 if error == OK else 1)
