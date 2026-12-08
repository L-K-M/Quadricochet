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
