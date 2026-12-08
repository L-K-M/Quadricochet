extends Node3D
## Entry point: builds the stage, table, game and overlay.
##
## Command-line options after `--`:
##   --screenshot=<path>  render, save one frame and quit (for reviews)
##   --frames=<n>         frames to wait before the screenshot (default 90)
##   --demo               start a four-computer match at once (attract mode
##                        and screenshots)
##   --stats              print frame rate and rendering counts every 2 s
##   --window=<w>x<h>     run in a window of that size (1280x800 matches
##                        the Steam Deck screen)

var palette: Palette
var stage: Stage
var table: Table
var game: Game
var front: Front
var _shot_path := ""
var _shot_frames := 90
var _stats := false
var _stats_timer := 0.0


func _ready() -> void:
	var demo := false
	for arg in OS.get_cmdline_user_args():
		if arg.begins_with("--screenshot="):
			_shot_path = arg.get_slice("=", 1)
		elif arg.begins_with("--frames="):
			_shot_frames = int(arg.get_slice("=", 1))
		elif arg == "--demo":
			demo = true
		elif arg == "--stats":
			_stats = true
		elif arg.begins_with("--window="):
			var dims := arg.get_slice("=", 1).split("x")
			DisplayServer.window_set_mode(DisplayServer.WINDOW_MODE_WINDOWED)
			DisplayServer.window_set_size(Vector2i(int(dims[0]), int(dims[1])))
	palette = Palette.new()
	stage = Stage.new()
	add_child(stage)
	stage.build()
	table = Table.new()
	add_child(table)
	table.build(palette)
	game = Game.new()
	add_child(game)
	game.setup(palette, table, "user://score-attack.cfg")
	var sounds := Sounds.new()
	add_child(sounds)
	sounds.setup(game, table)
	var lamps := Lamps.new()
	add_child(lamps)
	lamps.setup(table, game)
	front = Front.new()
	add_child(front)
	front.setup(game, stage.camera)
	if demo:
		game.seat_input.assign(1, SeatInput.Kind.COMPUTER)
		game.start_demo()


func _process(delta: float) -> void:
	if _stats:
		_stats_timer += delta
		if _stats_timer >= 2.0:
			_stats_timer = 0.0
			print("fps %d  draw calls %d  objects %d  primitives %d" % [
				Engine.get_frames_per_second(),
				RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_DRAW_CALLS_IN_FRAME),
				RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_OBJECTS_IN_FRAME),
				RenderingServer.get_rendering_info(RenderingServer.RENDERING_INFO_TOTAL_PRIMITIVES_IN_FRAME)])
	if _shot_path.is_empty():
		return
	_shot_frames -= 1
	if _shot_frames == 0:
		await RenderingServer.frame_post_draw
		get_viewport().get_texture().get_image().save_png(_shot_path)
		get_tree().quit()
