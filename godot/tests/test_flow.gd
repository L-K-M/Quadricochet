extends TestCase
## Lobby, pause and device flow.


func test_returning_to_the_lobby_frees_computer_seats() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.start_match()
	check(game.seat_input.kind(2) == SeatInput.Kind.COMPUTER, "computers fill the empty seats")
	game.back_to_lobby()
	check(game.seat_input.kind(1) == SeatInput.Kind.KEYS, "the human keeps their seat")
	check(game.seat_input.first_free_seat() == 2, "a second player can join (free seat %d)" % game.seat_input.first_free_seat())


func test_pause_during_countdown_keeps_the_remaining_countdown() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.start_match()
	await step(1.0)
	game.pause()
	game.resume()
	await step(Game.COUNTDOWN + 0.3)
	check(game.state == Game.State.COUNTDOWN, "the opening countdown continues after the resume countdown")
	await step(Game.COUNTDOWN - 1.0)
	check(game.state == Game.State.PLAYING, "the match starts when the remaining countdown ends")


func test_disconnect_during_resume_pauses_again() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.start_match()
	await step(Game.COUNTDOWN + 0.2)
	game.pause()
	game.resume()
	check(game.state == Game.State.RESUMING, "resume counts down")
	game.seat_input.assign(2, SeatInput.Kind.PAD, 7)
	game._on_joy_connection_changed(7, false)
	check(game.state == Game.State.PAUSED, "a lost controller stops the resume countdown")


func test_a_controller_lost_in_the_lobby_frees_its_seat() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.seat_input.assign(2, SeatInput.Kind.PAD, 7)
	game._on_joy_connection_changed(7, false)
	check(game.seat_input.kind(2) == SeatInput.Kind.NONE, "the lost controller's seat is free")
	game.start_match()
	check(game.computers.has(2), "a computer plays the free seat")


func test_a_controller_lost_on_the_results_screen_frees_its_seat() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.seat_input.assign(2, SeatInput.Kind.PAD, 7)
	game.start_match()
	game._finish()
	check(game.state == Game.State.RESULTS, "results shown")
	game._on_joy_connection_changed(7, false)
	game.rematch()
	check(game.computers.has(2), "a computer takes the seat in the rematch")


func test_a_controller_lost_while_paused_refreshes_the_pause_card() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.seat_input.assign(2, SeatInput.Kind.PAD, 7)
	game.start_match()
	await step(Game.COUNTDOWN + 0.2)
	game.pause()
	var changes := [0]
	game.state_changed.connect(func(_s: Game.State) -> void: changes[0] += 1)
	game._on_joy_connection_changed(7, false)
	check(game.state == Game.State.PAUSED, "still paused")
	check(changes[0] > 0, "the pause card is rebuilt to ask for the controller")


func test_ending_a_match_frees_a_lost_controller_seat() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.seat_input.assign(2, SeatInput.Kind.PAD, 7)
	game.start_match()
	await step(Game.COUNTDOWN + 0.2)
	game._on_joy_connection_changed(7, false)
	check(game.state == Game.State.PAUSED, "the lost controller paused the match")
	game.back_to_lobby()
	check(game.seat_input.kind(2) == SeatInput.Kind.NONE, "the lost controller's seat is free in the lobby")


func test_a_new_pad_with_a_reused_id_must_claim_the_seat() -> void:
	build_world()
	game.seat_input.assign(1, SeatInput.Kind.KEYS, 1)
	game.seat_input.assign(2, SeatInput.Kind.PAD, 7)
	game.start_match()
	await step(Game.COUNTDOWN + 0.2)
	game._on_joy_connection_changed(7, false)
	# The OS may hand the same id to a different controller.
	game._on_joy_connection_changed(7, true)
	check(game.seat_input.seat_of_pad(7) == 0, "a reconnected id does not silently take the seat")
	check(game.seat_input.kind(2) == SeatInput.Kind.PAD, "the seat waits for a controller")
