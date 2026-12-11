extends TestCase
## The lobby's table chooser: changing table rebuilds the machine under the
## same players, only from the lobby, and the choice and each table's
## Score Attack record survive a restart.

const SETTINGS := "user://test-selector-cabinet.cfg"
const RECORDS := "user://test-selector-score-attack.cfg"


func _boot() -> Node:
	var main: Node = load("res://scenes/main.tscn").instantiate()
	main.set("settings_path", SETTINGS)
	main.set("score_attack_path", RECORDS)
	tree.root.add_child(main)
	world = main
	await tree.process_frame
	return main


func _forget() -> void:
	for path: String in [SETTINGS, RECORDS]:
		if FileAccess.file_exists(path):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(path))


func _press(front: Front, code: Key) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.physical_keycode = code
	event.pressed = true
	front._input(event)


func _press_pad(device: int, button: JoyButton, pressed := true) -> void:
	var event := InputEventJoypadButton.new()
	event.device = device
	event.button_index = button
	event.pressed = pressed
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func _pull_trigger(device: int, axis: JoyAxis, value: float) -> void:
	var event := InputEventJoypadMotion.new()
	event.device = device
	event.axis = axis
	event.axis_value = value
	Input.parse_input_event(event)
	Input.flush_buffered_events()


func test_controller_inputs_raise_each_players_flippers() -> void:
	_forget()
	var main := await _boot()
	var game: Game = main.get("game")
	_press_pad(7, JOY_BUTTON_A)
	_press_pad(7, JOY_BUTTON_A, false)
	_press_pad(11, JOY_BUTTON_A)
	_press_pad(11, JOY_BUTTON_A, false)
	_press_pad(7, JOY_BUTTON_START)
	_press_pad(7, JOY_BUTTON_START, false)
	game.countdown_left = 0.0
	await step(0.1)
	check(game.state == Game.State.PLAYING, "the two controllers started a match")
	var flippers: Dictionary = game.table.flippers
	_press_pad(7, JOY_BUTTON_LEFT_SHOULDER)
	_pull_trigger(11, JOY_AXIS_TRIGGER_RIGHT, 0.8)
	await step(0.06)
	check(flippers[1]["left"].progress == 1.0 and flippers[1]["right"].progress == 0.0,
		"the first controller's left bumper raises only its left flipper")
	check(flippers[2]["left"].progress == 0.0 and flippers[2]["right"].progress == 1.0,
		"the second controller's right trigger raises only its right flipper")
	_pull_trigger(11, JOY_AXIS_TRIGGER_RIGHT, 0.48)
	await step(0.08)
	check(flippers[2]["right"].progress == 1.0, "the right flipper stays up until the release threshold")
	_press_pad(7, JOY_BUTTON_LEFT_SHOULDER, false)
	_pull_trigger(11, JOY_AXIS_TRIGGER_RIGHT, 0.0)
	await step(0.08)
	check(flippers[1]["left"].progress == 0.0 and flippers[2]["right"].progress == 0.0,
		"the two flippers return after release")


func _tables_under(main: Node) -> int:
	var count := 0
	for child in main.get_children():
		if child is Table:
			count += 1
	return count


func test_changing_table_rebuilds_the_machine_for_the_same_players() -> void:
	_forget()
	var main := await _boot()
	var old_table: Table = main.get("table")
	check(old_table.design.id() == &"midnight_salvage", "a first launch opens Midnight Salvage")
	var game_before: Game = main.get("game")
	game_before.seat_input.assign(3, SeatInput.Kind.KEYS, 3)
	_press(main.get("front"), KEY_RIGHT)
	await tree.process_frame
	await tree.process_frame
	var new_table: Table = main.get("table")
	var new_game: Game = main.get("game")
	var front: Front = main.get("front")
	check(not is_instance_valid(old_table), "the previous table was freed")
	check(new_table.design.id() == &"jade_jaguar", "the right arrow chose the next table (%s)" % new_table.design.id())
	check(_tables_under(main) == 1, "one table is built (%d)" % _tables_under(main))
	check(new_game.table == new_table and new_game.rules.table.id == &"jade_jaguar", "the game plays the new table's rules")
	check(new_game.seat_input.kind(3) == SeatInput.Kind.KEYS, "the joined player kept their corner")
	check(front.table_index == 1 and front.game == new_game, "the overlay shows the new table")
	var lamps: Lamps = main.get("lamps")
	var sounds: Sounds = main.get("sounds")
	check(lamps.table == new_table and lamps.game == new_game, "the lamps follow the new table")
	check(sounds.table == new_table and sounds.game == new_game, "the sounds follow the new table")
	_press(front, KEY_DOWN)
	await tree.process_frame
	await tree.process_frame
	check((main.get("table") as Table).design.id() == &"jade_jaguar_centre", "down selects diagonal Jaguar")
	front = main.get("front")
	front._pad_button(0, JOY_BUTTON_DPAD_UP)
	await tree.process_frame
	await tree.process_frame
	check((main.get("table") as Table).design.id() == &"jade_jaguar", "up returns to straight Jaguar")
	front = main.get("front")
	# The D-pad and a click on a print choose tables too.
	front._pad_button(0, JOY_BUTTON_DPAD_RIGHT)
	await tree.process_frame
	await tree.process_frame
	check((main.get("table") as Table).design.id() == Designs.all()[2].id(), "the D-pad chose the next table")
	front = main.get("front")
	var prints := front._print_grid
	var click := InputEventMouseButton.new()
	click.button_index = MOUSE_BUTTON_LEFT
	click.pressed = true
	prints.get_child(1).gui_input.emit(click)
	await tree.process_frame
	await tree.process_frame
	check((main.get("table") as Table).design.id() == Designs.all()[1].id(), "a click on a print chose that table")
	_press(main.get("front"), KEY_LEFT)
	await tree.process_frame
	await tree.process_frame
	_press(main.get("front"), KEY_LEFT)
	await tree.process_frame
	await tree.process_frame
	check((main.get("table") as Table).design.id() == Designs.all()[-1].id(), "the left arrow wraps to the last table")


func test_the_table_only_changes_in_the_lobby() -> void:
	_forget()
	var main := await _boot()
	var g: Game = main.get("game")
	g.start_demo()
	main.call("_on_table_requested", 2)
	await tree.process_frame
	await tree.process_frame
	check(main.get("game") == g, "a running match keeps its machine")
	check((main.get("table") as Table).design.id() == &"midnight_salvage", "the table is unchanged mid-match")


func test_the_choice_and_records_survive_a_restart() -> void:
	_forget()
	var record := ConfigFile.new()
	record.set_value("score_attack", "best", 5200)
	record.set_value("score_attack", "best_iron_colossus", 1800)
	record.save(RECORDS)
	var main := await _boot()
	check((main.get("game") as Game).score_attack_best == 5200, "Midnight Salvage reads its original record")
	main.call("_on_table_requested", 2)
	await tree.process_frame
	await tree.process_frame
	var colossus: Game = main.get("game")
	check(colossus.score_attack_best == 1800, "Iron Colossus reads its own record")
	# A better run on Iron Colossus is saved under its own key only.
	colossus.rules = MatchRules.new(MatchRules.Mode.SCORE_ATTACK, colossus.table.design.rules)
	colossus.solo_seat = 1
	colossus.rules.scores[1] = 2500
	colossus._finish()
	var saved := ConfigFile.new()
	saved.load(RECORDS)
	check(saved.get_value("score_attack", "best_iron_colossus", 0) == 2500, "the run saved Iron Colossus's record")
	check(saved.get_value("score_attack", "best", 0) == 5200, "Midnight Salvage's record is untouched")
	colossus.back_to_lobby()
	cleanup()
	await tree.process_frame
	main = await _boot()
	check((main.get("table") as Table).design.id() == &"iron_colossus", "the next launch opens the chosen table")
	cleanup()
	await tree.process_frame
	_forget()
