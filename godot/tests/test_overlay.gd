extends TestCase
## The overlay's lobby: prompts follow the input in use, and every way of
## starting (a controller's button, the keyboard or a tap) seats a player.

const SETTINGS := "user://test-overlay-cabinet.cfg"
const RECORDS := "user://test-overlay-score-attack.cfg"


func _boot() -> Node:
	for path: String in [SETTINGS, RECORDS]:
		if FileAccess.file_exists(path):
			DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	var main: Node = load("res://scenes/main.tscn").instantiate()
	main.set("settings_path", SETTINGS)
	main.set("score_attack_path", RECORDS)
	tree.root.add_child(main)
	world = main
	await tree.process_frame
	return main


func _key(front: Front, code: Key) -> void:
	var event := InputEventKey.new()
	event.keycode = code
	event.physical_keycode = code
	event.pressed = true
	front._input(event)


func _pad(front: Front, device: int, button: JoyButton) -> void:
	var event := InputEventJoypadButton.new()
	event.device = device
	event.button_index = button
	event.pressed = true
	front._input(event)


## The glyph and text of the card row labelled `text`.
func _row(front: Front, text: String) -> Dictionary:
	for row in front._card_body.get_children():
		var labels := row.find_children("*", "Label", true, false)
		for label: Label in labels:
			if label.text == text:
				var glyphs := []
				for node in row.find_children("*", "Control", true, false):
					if node is PromptGlyph:
						glyphs.append(node)
				return {"row": row, "glyph": glyphs[0] if not glyphs.is_empty() else null}
	return {}


func _seat_hint(front: Front, seat: int) -> HBoxContainer:
	return front._seat_cards[seat].find_child("Hint", true, false)


func test_prompts_follow_the_input_in_use() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	front._use_prompts(Front.Prompts.PAD)
	var start: PromptGlyph = _row(front, "Start a match").get("glyph")
	check(start != null and start.kind == PromptGlyph.Kind.MENU, "a controller sees the Menu button for Start")
	_key(front, KEY_F2)
	check(front.prompts == Front.Prompts.KEYS, "a key press switches to keyboard prompts")
	start = _row(front, "Start a match").get("glyph")
	check(start != null and start.kind == PromptGlyph.Kind.KEY and start.legend == "Enter",
		"the keyboard sees Enter for Start")
	_pad(front, 3, JOY_BUTTON_DPAD_UP)
	check(front.prompts == Front.Prompts.PAD, "a controller button switches back")
	start = _row(front, "Start a match").get("glyph")
	check(start != null and start.kind == PromptGlyph.Kind.MENU, "the card shows controller buttons again")
	check((main.get("game") as Game).seat_input.humans() == 0, "switching prompts seats nobody")


func test_any_controller_can_start_practice() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	_pad(front, 5, JOY_BUTTON_Y)
	check(game.state == Game.State.COUNTDOWN and game.rules.mode == MatchRules.Mode.PRACTICE,
		"Y on a controller that has not joined starts Practice")
	check(game.solo_seat != 0 and game.seat_input.seat_of_pad(5) == game.solo_seat,
		"that controller plays the practice corner")


func test_enter_seats_the_keyboard_when_nobody_joined() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	_key(front, KEY_ENTER)
	check(game.state == Game.State.COUNTDOWN and game.rules.mode == MatchRules.Mode.COMPETITIVE,
		"Enter starts a match with nobody joined")
	check(game.seat_input.kind(1) == SeatInput.Kind.KEYS and game.seat_input.seats[1]["device"] == 1,
		"the keyboard took the first corner with its own keys")


func test_a_tap_on_a_row_seats_a_player() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	var row: Control = _row(front, "Score Attack").get("row")
	check(row != null and row.mouse_filter == Control.MOUSE_FILTER_STOP, "the Score Attack row takes taps")
	if row == null:
		return
	var tap := InputEventMouseButton.new()
	tap.button_index = MOUSE_BUTTON_LEFT
	tap.pressed = true
	row.gui_input.emit(tap)
	check(game.state == Game.State.COUNTDOWN and game.rules.mode == MatchRules.Mode.SCORE_ATTACK,
		"a tap starts Score Attack with nobody joined")
	check(game.solo_seat != 0 and game.seat_input.kind(game.solo_seat) in [SeatInput.Kind.PAD, SeatInput.Kind.KEYS],
		"someone was seated to play it")


func test_the_join_prompt_is_on_the_corner_it_fills() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	front._use_prompts(Front.Prompts.PAD)
	await tree.process_frame
	check(_seat_hint(front, 1).visible and not _seat_hint(front, 2).visible,
		"A to join shows on the first free corner only")
	_pad(front, 4, JOY_BUTTON_A)
	await tree.process_frame
	check(game.seat_input.seat_of_pad(4) == 1, "A joined the first corner")
	check(_seat_hint(front, 2).visible, "the join prompt moves to the next free corner")
	var steps := _seat_hint(front, 1).find_children("*", "Label", true, false).map(
		func(l: Label) -> String: return l.text)
	check(steps == ["Start", "Leave"], "the joined corner offers Start and Leave, not %s" % [steps])
	_key(front, KEY_F2)
	await tree.process_frame
	for seat in [2, 3, 4]:
		check(_seat_hint(front, seat).visible, "with keyboard prompts each open corner names its own key (%d)" % seat)


func test_the_prompts_survive_a_table_change() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	_key(front, KEY_F2)
	main.call("_on_table_requested", 2)
	await tree.process_frame
	await tree.process_frame
	front = main.get("front")
	check(front.prompts == Front.Prompts.KEYS and front.typed, "the next table's overlay keeps keyboard prompts")


func test_a_controller_coming_back_restores_its_prompts() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	_key(front, KEY_F2)
	_pad(front, 0, JOY_BUTTON_DPAD_UP)
	front._on_joy_connection_changed(0, false)
	check(front.prompts == Front.Prompts.KEYS, "with no controller left, the keyboard is named")
	front._on_joy_connection_changed(0, true)
	check(front.prompts == Front.Prompts.PAD, "a controller that was last in use gets its prompts back")


func test_the_join_key_follows_the_free_corner() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	_pad(front, 0, JOY_BUTTON_A)
	_key(front, KEY_E)
	_pad(front, 0, JOY_BUTTON_B)
	_key(front, KEY_L)
	_key(front, KEY_D)
	await tree.process_frame
	check(game.seat_input.kind(1) == SeatInput.Kind.NONE and game.seat_input.seat_of_keys(1) == 2,
		"corner 1 is open and its own keys are in use at corner 2")
	var glyphs := _seat_hint(front, 1).find_children("*", "PromptGlyph", true, false)
	check(_seat_hint(front, 1).visible and not glyphs.is_empty() and (glyphs[0] as PromptGlyph).legend == "O",
		"corner 1 offers the unused O key, which fills it")
	_key(front, KEY_O)
	check(game.seat_input.seat_of_keys(2) == 1, "O joined corner 1")


func test_any_controller_can_leave_or_resume_a_pause() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	_key(front, KEY_ENTER)
	game.pause()
	_pad(front, 6, JOY_BUTTON_BACK)
	check(game.state == Game.State.LOBBY, "View on a controller nobody joined goes back to the lobby")
	_key(front, KEY_ENTER)
	game.pause()
	_pad(front, 6, JOY_BUTTON_START)
	check(game.state == Game.State.RESUMING, "Menu on that controller resumes")


func test_an_idle_controller_can_take_a_solo_corner() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	_pad(front, 1, JOY_BUTTON_A)
	_pad(front, 2, JOY_BUTTON_A)
	_pad(front, 1, JOY_BUTTON_X)
	game._on_joy_connection_changed(1, false)
	check(game.state == Game.State.PAUSED and game.missing_players() == [1], "the solo player's controller is lost")
	_pad(front, 2, JOY_BUTTON_A)
	# Headless runs have no controllers connected, so the seat still counts
	# as missing here; what matters is who holds it.
	check(game.seat_input.seat_of_pad(2) == 1 and game.seat_input.kind(2) == SeatInput.Kind.NONE,
		"the idle second controller moves to the solo corner")


func test_enter_retries_score_attack_on_the_seated_keys() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	_pad(front, 0, JOY_BUTTON_A)
	_key(front, KEY_O)
	_pad(front, 0, JOY_BUTTON_X)
	game._finish()
	game._on_joy_connection_changed(0, false)
	_key(front, KEY_ENTER)
	check(game.state == Game.State.COUNTDOWN and game.solo_seat == 2,
		"the keyboard player plays again from their own corner")
	check(game.seat_input.kind(1) == SeatInput.Kind.NONE, "no second keyboard corner was made")


func test_play_again_seats_a_player_when_everyone_left() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	_pad(front, 0, JOY_BUTTON_START)
	game._finish()
	game._on_joy_connection_changed(0, false)
	check(game.seat_input.humans() == 0, "the only player's controller is gone")
	_key(front, KEY_ENTER)
	check(game.state == Game.State.COUNTDOWN and game.seat_input.humans() == 1,
		"Enter seats the keyboard and starts the rematch")


func test_a_joined_controller_starts_with_a() -> void:
	var main := await _boot()
	var front: Front = main.get("front")
	var game: Game = main.get("game")
	_pad(front, 0, JOY_BUTTON_A)
	check(game.state == Game.State.LOBBY and game.seat_input.seat_of_pad(0) == 1, "the first A joins")
	_pad(front, 0, JOY_BUTTON_A)
	check(game.state == Game.State.COUNTDOWN and game.rules.mode == MatchRules.Mode.COMPETITIVE,
		"A again starts a match, as a Deck player expects")
