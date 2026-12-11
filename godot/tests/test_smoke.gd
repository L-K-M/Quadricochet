extends TestCase
## Boots the real main scene, so parse errors in any script it loads (the
## overlay, lamps, sound) fail the suite.


func test_main_scene_boots_and_plays() -> void:
	var main: Node = load("res://scenes/main.tscn").instantiate()
	tree.root.add_child(main)
	world = main
	await tree.process_frame
	check(main.get_script() != null, "main.gd compiled")
	var g = main.get("game")
	var f = main.get("front")
	check(g is Game, "the game controller was created")
	check(f is Front, "the overlay was created")
	if not g is Game:
		return
	# A script error while building the overlay leaves the card empty
	# without failing anything else.
	check((f as Front)._card_body.get_child_count() > 0, "the lobby card was built")
	(g as Game).start_demo()
	# Three-second countdown, then play.
	await step(3.5)
	check((g as Game).state == Game.State.PLAYING, "a demo match is playing")
