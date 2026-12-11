class_name TestCase
extends RefCounted
## Base for test files: assertions plus a fresh physics world on demand.

var tree: SceneTree
var errors: Array[String] = []
var world: Node3D
var palette: Palette
var table: Table
var game: Game


func check(condition: bool, message: String) -> void:
	if not condition:
		errors.append(message)


func near(a: float, b: float, tolerance: float, message: String) -> void:
	if absf(a - b) > tolerance:
		errors.append("%s: %s vs %s (tolerance %s)" % [message, a, b, tolerance])


## Build the full table and game controller, without the overlay.
func build_world(design: TableDesign = null) -> void:
	cleanup()
	world = Node3D.new()
	tree.root.add_child(world)
	palette = Palette.new(design)
	table = Table.new()
	world.add_child(table)
	table.build(palette, design)
	game = Game.new()
	world.add_child(game)
	game.setup(palette, table)


func step(seconds: float) -> void:
	var frames := int(ceil(seconds * Engine.physics_ticks_per_second))
	for i in frames:
		await tree.physics_frame


func spawn_ball(at: Vector3, velocity := Vector3.ZERO) -> Ball:
	var ball := Ball.new(900 + game.balls.size(), palette.ball_steel)
	game.add_child(ball)
	ball.global_position = at
	ball.linear_velocity = velocity
	game._watch_ball(ball)
	game.balls.append(ball)
	return ball


func cleanup() -> void:
	if tree.paused:
		tree.paused = false
	if world:
		world.queue_free()
		world = null
