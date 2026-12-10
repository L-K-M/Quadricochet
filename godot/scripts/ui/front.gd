class_name Front
extends CanvasLayer
## Everything drawn over the table: lobby, scores, timer, pause and results.
##
## Design notes: scores sit on each seat's enamel apron, upright for people
## round the screen, in Oswald like backglass numerals. Menus are a cream
## instruction card in typed Courier Prime, like the cards on a real
## apron. Every action is reachable from a controller; keyboard keys are
## listed alongside for desktop play.
##
## The lobby card also picks the table: a row of the tables' printed
## playfields, framed like translites, with the chosen one in its accent.
## Choosing one asks Main to rebuild the machine behind the card, so the
## real layout is the preview.

## A player chose another table in the lobby.
signal table_requested(index: int)

const CREAM := Color(0.95, 0.90, 0.78)
const INK := Color(0.10, 0.11, 0.16)
const RUBBER := Color(0.62, 0.07, 0.06)
const NAVY := Color(0.06, 0.09, 0.17)

var game: Game
var camera: Camera3D
## The tables on offer and the one on the cabinet; set before setup().
var tables: Array[TableDesign] = []
var table_index := 0
var _prints := {}
var _oswald: FontFile
var _oswald_bold: FontFile
var _courier: FontFile
var _shrikhand: FontFile
var _seat_labels := {}
var _seat_cards := {}
var _adventure_shots := {}
var _lock_labels := {}
var _rail: PanelContainer
var _rail_text: Label
var _notice := ""
var _notice_until := 0.0
var _timer_label: Label
var _timer_plate: PanelContainer
var _attack_goals: GridContainer
var _attack_goal_labels := {}
var _ball_markers: Control
var _card: PanelContainer
var _card_body: VBoxContainer
var _countdown: Label
var _solo_controls: Label
var _popups: Control


func setup(p_game: Game, p_camera: Camera3D) -> void:
	game = p_game
	camera = p_camera
	process_mode = Node.PROCESS_MODE_ALWAYS
	_oswald = load("res://fonts/oswald-latin-500-normal.woff2")
	_oswald_bold = load("res://fonts/oswald-latin-600-normal.woff2")
	_courier = load("res://fonts/courier-prime-latin-400-normal.woff2")
	_shrikhand = load("res://fonts/shrikhand-latin-400-normal.woff2")
	_ball_markers = Control.new()
	_ball_markers.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_ball_markers.draw.connect(_draw_ball_markers)
	add_child(_ball_markers)
	_popups = Control.new()
	_popups.set_anchors_preset(Control.PRESET_FULL_RECT)
	_popups.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_popups)
	for seat in TableGeometry.SEATS:
		_seat_labels[seat] = _make_apron_score(seat)
		var shot := _label("", _oswald_bold, 14, CREAM)
		shot.add_theme_color_override("font_outline_color", INK)
		shot.add_theme_constant_override("outline_size", 3)
		shot.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		shot.position = Vector2(0, 33)
		shot.size.x = 110
		_seat_labels[seat].add_child(shot)
		_adventure_shots[seat] = shot
		_seat_cards[seat] = _make_seat_card(seat)
		var lock_hint := _label("", _oswald_bold, 16, CREAM)
		lock_hint.add_theme_color_override("font_outline_color", INK)
		lock_hint.add_theme_constant_override("outline_size", 5)
		add_child(lock_hint)
		_lock_labels[seat] = lock_hint
	_rail = _make_rail()
	_timer_plate = _make_timer()
	_countdown = _label("", _oswald_bold, 120, CREAM)
	_countdown.add_theme_color_override("font_outline_color", INK)
	_countdown.add_theme_constant_override("outline_size", 14)
	_countdown.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_countdown.set_anchors_preset(Control.PRESET_CENTER)
	add_child(_countdown)
	_solo_controls = _label("", _oswald_bold, 21, CREAM)
	_solo_controls.add_theme_color_override("font_outline_color", INK)
	_solo_controls.add_theme_constant_override("outline_size", 6)
	add_child(_solo_controls)
	_card = _make_card()
	game.state_changed.connect(func(_s: Game.State) -> void: _refresh())
	game.seat_input.human_count_changed.connect(_on_human_count_changed)
	game.scored.connect(_on_scored)
	game.adventure_beat.connect(_on_adventure)
	game.recovered.connect(_on_recovered)
	_refresh()


# --- construction ----------------------------------------------------------

func _label(text: String, font: Font, size: int, color: Color) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_color_override("font_color", color)
	return l


func _make_apron_score(seat: int) -> Label:
	var l := _label("0", _oswald_bold, 26, CREAM)
	l.add_theme_color_override("font_outline_color", INK)
	l.add_theme_constant_override("outline_size", 6)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.size = Vector2(110, 36)
	l.tooltip_text = "%s score" % Palette.SEAT_NAMES[seat]
	add_child(l)
	return l


## Lobby card for one corner, shown near that corner.
func _make_seat_card(seat: int) -> PanelContainer:
	var panel := PanelContainer.new()
	var box := StyleBoxFlat.new()
	box.bg_color = Color(NAVY, 0.92)
	box.border_color = Palette.SEAT_COLORS[seat]
	box.set_border_width_all(3)
	box.set_corner_radius_all(4)
	box.content_margin_left = 14
	box.content_margin_right = 14
	box.content_margin_top = 8
	box.content_margin_bottom = 10
	panel.add_theme_stylebox_override("panel", box)
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 2)
	panel.add_child(v)
	var name_row := _label("%d  %s" % [seat, Palette.SEAT_NAMES[seat]], _oswald_bold, 22, Palette.SEAT_COLORS[seat].lightened(0.25))
	v.add_child(name_row)
	var status := _label("", _oswald, 18, CREAM)
	status.name = "Status"
	v.add_child(status)
	var keys := _label("", _oswald, 15, Color(CREAM, 0.72))
	keys.name = "Hint"
	v.add_child(keys)
	panel.custom_minimum_size = Vector2(200, 0)
	add_child(panel)
	return panel


func _make_timer() -> PanelContainer:
	var panel := PanelContainer.new()
	var box := StyleBoxFlat.new()
	box.bg_color = NAVY
	box.border_color = Color(0.78, 0.79, 0.82)
	box.set_border_width_all(2)
	box.set_corner_radius_all(3)
	box.content_margin_left = 14
	box.content_margin_right = 14
	box.content_margin_top = 0
	box.content_margin_bottom = 2
	panel.add_theme_stylebox_override("panel", box)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 1)
	panel.add_child(column)
	_timer_label = _label("3:00", _oswald_bold, 26, CREAM)
	_timer_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(_timer_label)
	_attack_goals = GridContainer.new()
	_attack_goals.columns = game.rules.table.jackpot_goals.size()
	_attack_goals.add_theme_constant_override("h_separation", 10)
	_attack_goals.add_theme_constant_override("v_separation", 0)
	column.add_child(_attack_goals)
	for kind in game.rules.table.jackpot_goals:
		var goal := _label("", _oswald, 17, CREAM)
		goal.custom_minimum_size.x = 72
		goal.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		goal.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		_attack_goals.add_child(goal)
		_attack_goal_labels[kind] = goal
	add_child(panel)
	return panel


## A narrow readout mounted on the lower cabinet rail, clear of live shots.
func _make_rail() -> PanelContainer:
	var panel := PanelContainer.new()
	var frame := StyleBoxFlat.new()
	frame.bg_color = INK
	frame.border_color = Color(0.70, 0.60, 0.43)
	frame.set_border_width_all(2)
	frame.set_corner_radius_all(3)
	frame.content_margin_left = 16
	frame.content_margin_right = 16
	frame.content_margin_top = 1
	frame.content_margin_bottom = 2
	panel.add_theme_stylebox_override("panel", frame)
	_rail_text = _label("", _oswald_bold, 20, CREAM)
	_rail_text.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	panel.add_child(_rail_text)
	add_child(panel)
	return panel


func _make_card() -> PanelContainer:
	var panel := PanelContainer.new()
	var box := StyleBoxFlat.new()
	box.bg_color = CREAM
	box.border_color = Color(0.55, 0.5, 0.42)
	box.set_border_width_all(1)
	box.set_corner_radius_all(2)
	box.shadow_color = Color(0, 0, 0, 0.45)
	box.shadow_size = 10
	box.content_margin_left = 30
	box.content_margin_right = 30
	box.content_margin_top = 22
	box.content_margin_bottom = 24
	panel.add_theme_stylebox_override("panel", box)
	_card_body = VBoxContainer.new()
	_card_body.add_theme_constant_override("separation", 6)
	panel.add_child(_card_body)
	panel.custom_minimum_size = Vector2(460, 0)
	add_child(panel)
	return panel


func _card_title(text: String) -> void:
	var l := _label(text, _shrikhand, 40, RUBBER)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_card_body.add_child(l)


func _card_line(text: String, size := 17) -> void:
	var l := _label(text, _courier, size, INK)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.custom_minimum_size = Vector2(400, 0)
	_card_body.add_child(l)


## One action row: the button to press, then what it does. Clicking the row
## does the same thing, for mouse users.
func _card_action(button: String, keys: String, text: String, action: Callable, enabled := true) -> void:
	var row := HBoxContainer.new()
	row.add_theme_constant_override("separation", 12)
	var cap := Button.new()
	cap.text = button
	cap.focus_mode = Control.FOCUS_NONE
	cap.disabled = not enabled
	cap.add_theme_font_override("font", _oswald_bold)
	cap.add_theme_font_size_override("font_size", 17)
	cap.custom_minimum_size = Vector2(84, 34)
	var style := StyleBoxFlat.new()
	style.bg_color = INK if enabled else Color(INK, 0.35)
	style.set_corner_radius_all(3)
	style.content_margin_left = 8
	style.content_margin_right = 8
	cap.add_theme_stylebox_override("normal", style)
	var hover := style.duplicate()
	hover.bg_color = RUBBER
	cap.add_theme_stylebox_override("hover", hover)
	cap.add_theme_stylebox_override("pressed", hover)
	cap.add_theme_stylebox_override("disabled", style)
	cap.add_theme_color_override("font_color", CREAM)
	cap.add_theme_color_override("font_disabled_color", Color(CREAM, 0.6))
	cap.pressed.connect(action)
	row.add_child(cap)
	var label := _label(text, _courier, 18, INK if enabled else Color(INK, 0.5))
	label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	row.add_child(label)
	var key := _label(keys, _oswald, 15, Color(INK, 0.6))
	row.add_child(key)
	_card_body.add_child(row)


## The table chooser: one framed print per table, then the chosen table's
## name and story.
func _card_tables() -> void:
	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 8)
	for i in tables.size():
		row.add_child(_print_frame(i))
	_card_body.add_child(row)
	var design := tables[table_index]
	var name_label := _label(design.title(), _oswald_bold, 24, INK)
	name_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_card_body.add_child(name_label)
	_card_line(design.blurb, 16)
	var hint := _label("D-pad or ← / → to change table", _oswald, 15, Color(INK, 0.6))
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_card_body.add_child(hint)


## A table's print in a frame; the chosen one is framed in its accent and
## the others are dimmed. Clicking one chooses it.
func _print_frame(index: int) -> PanelContainer:
	var design := tables[index]
	var chosen := index == table_index
	var frame := PanelContainer.new()
	var box := StyleBoxFlat.new()
	box.bg_color = INK
	box.border_color = design.accent.darkened(0.2) if chosen else Color(INK, 0.35)
	box.set_border_width_all(3 if chosen else 1)
	box.set_corner_radius_all(2)
	box.set_content_margin_all(2)
	frame.add_theme_stylebox_override("panel", box)
	frame.tooltip_text = design.title()
	frame.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
	frame.gui_input.connect(func(event: InputEvent) -> void:
		if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT and not chosen:
			table_requested.emit(index))
	if not _prints.has(design.print_path):
		_prints[design.print_path] = load(design.print_path)
	var art := TextureRect.new()
	art.texture = _prints[design.print_path]
	art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
	art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_COVERED
	art.custom_minimum_size = Vector2(88, 50)
	art.modulate = Color.WHITE if chosen else Color(0.5, 0.5, 0.5)
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.add_child(art)
	return frame


func _clear_card() -> void:
	for c in _card_body.get_children():
		_card_body.remove_child(c)
		c.queue_free()


# --- state -----------------------------------------------------------------

func _on_human_count_changed() -> void:
	if game.state == Game.State.LOBBY:
		_refresh()


func _refresh() -> void:
	var s := game.state
	var lobby := s == Game.State.LOBBY
	var score_attack := game.rules.mode == MatchRules.Mode.SCORE_ATTACK
	for seat in TableGeometry.SEATS:
		_seat_cards[seat].visible = lobby
		_seat_labels[seat].visible = not lobby and not score_attack and (game.solo_seat == 0 or game.solo_seat == seat)
	_timer_plate.visible = not lobby and not (score_attack and s == Game.State.RESULTS)
	_attack_goals.visible = score_attack
	_ball_markers.visible = s == Game.State.PLAYING
	_clear_card()
	if lobby or s == Game.State.COUNTDOWN:
		_notice = ""
		for popup in _popups.get_children():
			_popups.remove_child(popup)
			popup.queue_free()
	_card.visible = true
	match s:
		Game.State.LOBBY:
			_card_title("Quadricochet")
			if tables.size() > 1:
				_card_tables()
			_card_line("Press A on a controller or E / O / L / D on the keyboard to join a corner.", 16)
			var ok := game.seat_input.humans() > 0
			_card_action("Menu", "Enter", "Start a 3-minute match", _start_match, ok)
			_card_action("X", "X", "Score Attack · 90 seconds", _start_score_attack)
			_card_line(game.rules.table.lobby_line % _fmt(game.rules.table.jackpot_points), 16)
			_card_action("Y", "P", "Practice alone, untimed", _start_practice, ok)
		Game.State.PAUSED:
			_card_title("Paused")
			var missing := game.missing_players()
			if missing.is_empty():
				_card_action("Menu", "Esc", "Resume", game.resume)
			else:
				for seat in missing:
					_card_line("%s's controller is disconnected. Press A on the reconnected controller or a spare one to take that corner." % Palette.SEAT_NAMES[seat])
			_card_action("View", "Backspace", "Back to the lobby", game.back_to_lobby)
		Game.State.RESULTS:
			_show_results()
		_:
			_card.visible = false
	_card.reset_size()


func _show_results() -> void:
	if game.rules.mode == MatchRules.Mode.SCORE_ATTACK:
		_card_title("New personal best" if game.new_score_attack_best else "Score Attack")
		_card_line("%s points     Best %s" % [_fmt(game.rules.scores[game.solo_seat]), _fmt(game.score_attack_best)], 21)
		var drains := 0
		for count: int in game.rules.drains.values():
			drains += count
		var table_rules := game.rules.table
		_card_line("%d %s · %d jackpots · %d/%d hurry-ups · %d drains" % [game.rules.adventure_jackpot_total,
			table_rules.jackpot_label.to_lower() + ("s" if game.rules.adventure_jackpot_total != 1 else ""),
			game.rules.jackpots, game.rules.hurry_collections, table_rules.hurry_shots.size(), drains])
	else:
		var w := game.rules.winners()
		var names := []
		for seat in w:
			names.append(Palette.SEAT_NAMES[seat])
		_card_title(("%s wins" % names[0]) if w.size() == 1 else "Shared win")
		if w.size() > 1:
			_card_line(" and ".join(names))
		var order := TableGeometry.SEATS.duplicate()
		order.sort_custom(func(a: int, b: int) -> bool: return game.rules.scores[a] > game.rules.scores[b])
		var attacks := {1: 0, 2: 0, 3: 0, 4: 0}
		for entry in game.rules.ledger:
			if entry["reason"] == &"attack":
				attacks[entry["seat"]] += 1
		for seat in order:
			_card_line("%-7s %8s   %d attacks · %d drains" % [Palette.SEAT_NAMES[seat], _fmt(game.rules.scores[seat]), attacks[seat], game.rules.drains[seat]], 16)
	_card_action("A", "Enter", "Play again", _retry)
	_card_action("B", "Esc", "Back to the lobby", game.back_to_lobby)


func _process(delta: float) -> void:
	var size := get_viewport().get_visible_rect().size
	_card.position = (size - _card.size) * 0.5
	for seat in TableGeometry.SEATS:
		var apron := TableGeometry.surface_point(TableGeometry.local_to_world(seat, -0.05, 0.0), 0.04)
		var p := camera.unproject_position(apron)
		var l: Label = _seat_labels[seat]
		l.text = _fmt(game.rules.scores[seat])
		_adventure_shots[seat].text = _shot_hint(game.rules.adventure_progress(seat)).to_upper()
		l.position = p - l.size * 0.5
		var lock_hint: Label = _lock_labels[seat]
		var lock: LockCycle = game.locks[seat]
		lock_hint.visible = game.state == Game.State.PLAYING and game.solo_seat == 0 and lock.is_open()
		if lock_hint.visible:
			var shot := "Lock" if lock.state == LockCycle.State.LIT else "Shoot for multiball"
			lock_hint.text = "%s  %ds" % [shot, ceili(lock.seconds_open())]
			lock_hint.reset_size()
			var cup := camera.unproject_position(game.table.saucers[seat].global_position)
			lock_hint.position = cup - Vector2(lock_hint.size.x * 0.5, lock_hint.size.y + 12.0)
		var card: PanelContainer = _seat_cards[seat]
		# Over the corner's flippers, clear of the lobby card in the middle.
		var corner := TableGeometry.surface_point(TableGeometry.local_to_world(seat, 0.20, 0.0))
		var cp := camera.unproject_position(corner)
		card.position = cp - card.size * 0.5
		var lines := _seat_status(seat)
		(card.find_child("Status", true, false) as Label).text = lines[0]
		(card.find_child("Hint", true, false) as Label).text = lines[1]
	var top := camera.unproject_position(Vector3(0, Table.GLASS_Y, -TableGeometry.HALF_DEPTH - 0.035))
	_update_rail(size)
	_update_timer()
	_timer_plate.size = _timer_plate.get_combined_minimum_size()
	_timer_plate.position = Vector2((size.x - _timer_plate.size.x) * 0.5, maxf(4.0, top.y - _timer_plate.size.y * 0.5))
	if _ball_markers.visible:
		_ball_markers.queue_redraw()
	_solo_controls.visible = game.state == Game.State.COUNTDOWN and game.solo_seat != 0
	match game.state:
		Game.State.COUNTDOWN, Game.State.RESUMING:
			_countdown.visible = true
			_countdown.text = str(int(ceilf(game.resume_left if game.state == Game.State.RESUMING else game.countdown_left)))
			_countdown.position = (size - _countdown.size) * 0.5
			if _solo_controls.visible:
				_solo_controls.text = _solo_input_hint()
				_solo_controls.size = _solo_controls.get_combined_minimum_size()
				_solo_controls.position = Vector2((size.x - _solo_controls.size.x) * 0.5, _countdown.position.y + _countdown.size.y - 4.0)
		_:
			_countdown.visible = false
	for c in _popups.get_children():
		var age: float = c.get_meta("age") + delta
		c.set_meta("age", age)
		c.position.y -= delta * 28.0
		c.modulate.a = clampf(1.3 - age / 0.8, 0.0, 1.0)
		if age > 1.1:
			c.queue_free()
	# The lobby card's start rows depend on who has joined.
	if game.state == Game.State.LOBBY and _lobby_humans != game.seat_input.humans():
		_lobby_humans = game.seat_input.humans()
		_refresh()


var _lobby_humans := -1


func _update_rail(view: Vector2) -> void:
	_rail.visible = game.state == Game.State.PLAYING
	if not _rail.visible:
		return
	var called := game.rules.hurry_shot()
	if not _notice.is_empty() and game.rules.elapsed < _notice_until:
		_rail_text.text = _notice
	elif called != &"":
		_rail_text.text = "Hurry-up   ·   %s   +%s" % [game.rules.table.shot_name(called), _fmt(game.rules.hurry_value())]
	elif game.solo_seat != 0:
		var next := game.rules.adventure_progress(game.solo_seat)
		_rail_text.text = "%s   ·   %s" % [next.stage_name, _shot_hint(next)]
	elif game.rules.mode == MatchRules.Mode.COMPETITIVE and not game.rules.ledger.is_empty():
		var leaders := game.rules.winners()
		if leaders.size() == 1:
			var leader := leaders[0]
			var runner_up: int = game.rules.scores[leader % 4 + 1]
			for seat in TableGeometry.SEATS:
				if seat != leader:
					runner_up = maxi(runner_up, game.rules.scores[seat])
			_rail_text.text = "%s leads by %s" % [Palette.SEAT_NAMES[leader], _fmt(game.rules.scores[leader] - runner_up)]
		else:
			_rail_text.text = "%d-way tie for the lead" % leaders.size()
	else:
		_rail.visible = false
		return
	_rail.reset_size()
	var bottom := camera.unproject_position(Vector3(0, Table.GLASS_Y, TableGeometry.HALF_DEPTH + 0.04))
	_rail.position = Vector2((view.x - _rail.size.x) * 0.5, minf(view.y - _rail.size.y - 2, bottom.y - _rail.size.y * 0.5))


func _update_timer() -> void:
	match game.rules.mode:
		MatchRules.Mode.PRACTICE:
			_timer_label.text = "Practice  %s   drains %d" % [_clock(game.rules.elapsed), game.rules.drains[game.solo_seat]]
		MatchRules.Mode.SCORE_ATTACK:
			_timer_label.text = "%s    %s    Best %s" % [_clock(ceilf(game.rules.time_left())), _fmt(game.rules.scores[game.solo_seat]), _fmt(game.score_attack_best)]
			var goals := game.rules.table.jackpot_goals
			for kind in goals:
				var value: int = game.rules.jackpot_progress.get(kind, 0)
				var goal: int = goals[kind]
				var label: Label = _attack_goal_labels[kind]
				label.text = "%s %d/%d" % [game.rules.table.shot_name(kind), value, goal]
				label.modulate = CREAM if value < goal else Color(1.0, 0.78, 0.38)
		_:
			_timer_label.text = _clock(ceilf(game.rules.time_left()))


func _solo_input_hint() -> String:
	var info: Dictionary = game.seat_input.seats[game.solo_seat]
	if info["kind"] == SeatInput.Kind.PAD:
		return "Shoulders or triggers to flip · Hold A, then release to plunge"
	return "%s / %s to flip · Hold %s, then release to plunge" % _key_names(info["device"])


func _draw_ball_markers() -> void:
	for ball in game.balls:
		if ball.freeze:
			continue
		# Mark a ball under the elevated bell even before it has an owner.
		var below_bell := Vector2(ball.position.x, ball.position.z).length_squared() < 0.19 * 0.19
		if (game.solo_seat != 0 or ball.controller == 0) and not below_bell:
			continue
		var at := camera.unproject_position(ball.global_position)
		var edge := camera.unproject_position(ball.global_position + Vector3.RIGHT * TableGeometry.BALL_RADIUS)
		var radius := at.distance_to(edge) + 2.0
		var color: Color = Palette.SEAT_COLORS.get(ball.controller, CREAM).lightened(0.25)
		_ball_markers.draw_arc(at, radius, 0.0, TAU, 24, INK, 3.5, true)
		_ball_markers.draw_arc(at, radius, 0.0, TAU, 24, color, 1.7, true)
		if game.solo_seat != 0 or ball.controller == 0:
			continue
		_ball_markers.draw_string_outline(_oswald_bold, at + Vector2(radius + 2.0, 4.0), str(ball.controller), HORIZONTAL_ALIGNMENT_LEFT, -1, 12, 4, INK)
		_ball_markers.draw_string(_oswald_bold, at + Vector2(radius + 2.0, 4.0), str(ball.controller), HORIZONTAL_ALIGNMENT_LEFT, -1, 12, color)


## [status, hint] for a lobby seat card.
func _seat_status(seat: int) -> Array:
	var info: Dictionary = game.seat_input.seats[seat]
	match info["kind"]:
		SeatInput.Kind.PAD:
			return ["Controller %d" % (int(info["device"]) + 1), "Press B to leave"]
		SeatInput.Kind.KEYS:
			var keys := _key_names(int(info["device"]))
			return ["Keyboard %s %s, launch %s" % keys, "Press %s again to leave" % keys[2]]
	return ["Open", "The computer plays here unless someone joins"]


## The apron and rail name the next shot, with the hits made when a beat
## needs more than one.
func _shot_hint(progress: Dictionary) -> String:
	if int(progress.count) > 1:
		return "%s %d/%d" % [progress.shot_name, progress.hits, progress.count]
	return String(progress.shot_name)


func _on_adventure(seat: int, stage: StringName, final: bool, expires: float) -> void:
	# The rules hold a jackpot reveal while other seats advance; so does the rail.
	if not final and bool(game.rules.hero_show().get("final", false)):
		return
	var table_rules := game.rules.table
	var index := table_rules.stage_index(stage)
	if index < 0:
		return
	var who: String = Palette.SEAT_NAMES[seat]
	var callout: String = table_rules.stages[index]["callout"]
	_notice = callout % [who, _fmt(table_rules.jackpot_points)] if final else callout % who
	_notice_until = expires


func _on_scored(seat: int, points: int, reason: StringName, at: Vector3) -> void:
	if seat == 0:
		return
	match reason:
		&"attack":
			var defender := TableGeometry.seat_at(at.x, at.z)
			_notice = "%s scores on %s   +%s" % [Palette.SEAT_NAMES[seat], Palette.SEAT_NAMES[defender], _fmt(points)]
		&"multiball":
			_notice = "%s starts multiball   +%s" % [Palette.SEAT_NAMES[seat], _fmt(points)]
		&"hurry_up":
			_notice = "Hurry-up collected   +%s" % _fmt(points)
	if reason in [&"attack", &"multiball", &"hurry_up"]:
		_notice_until = game.rules.elapsed + 2.0
		return
	var prefix: String = {
		&"drain": "Drain ", &"ramp": "Ramp ",
		&"bank": "Bank ", &"spinner": "Spin ", &"jackpot": "Jackpot ",
	}.get(reason, "")
	var jackpot_beat := reason == game.rules.table.jackpot_reason
	if jackpot_beat:
		prefix = game.rules.table.jackpot_label + " "
	# A freely spinning plate can score several turns at the same spot.
	# Keep one running total there so successive numerals stay readable.
	if reason == &"spinner":
		var key := "spin_%d_%d" % [seat, TableGeometry.seat_at(at.x, at.z)]
		var prior := _popups.get_node_or_null(key) as Label
		if prior != null:
			points += int(prior.get_meta("points"))
			_popups.remove_child(prior)
			prior.queue_free()
		var spin := _popup(prefix + "+" + _fmt(points), Palette.SEAT_COLORS[seat].lightened(0.35), at)
		spin.name = key
		spin.set_meta("points", points)
		return
	_popup(prefix + ("+" if points > 0 else "") + _fmt(points),
		Palette.SEAT_COLORS[seat].lightened(0.35) if points > 0 else Color(1.0, 0.45, 0.4), at,
		26.0 if jackpot_beat or reason in [&"jackpot", &"bank"] else 0.0)


## A stuck ball was lifted off; say where it went so it does not just vanish.
func _on_recovered(seat: int, at: Vector3) -> void:
	_popup("Ball back to %d" % seat, CREAM, at)


func _popup(text: String, color: Color, at: Vector3, rise := 0.0) -> Label:
	var l := _label(text, _oswald_bold, 20, color)
	l.add_theme_color_override("font_outline_color", INK)
	l.add_theme_constant_override("outline_size", 5)
	l.set_meta("age", 0.0)
	var size := get_viewport().get_visible_rect().size
	var extent := l.get_combined_minimum_size()
	var p := camera.unproject_position(at) - Vector2(extent.x * 0.5, 30.0 + rise)
	l.position = p.clamp(Vector2(4, 4), size - extent - Vector2(4, 4))
	_popups.add_child(l)
	return l


# --- input -----------------------------------------------------------------

func _input(event: InputEvent) -> void:
	if event is InputEventJoypadButton and event.pressed:
		_pad_button(event.device, event.button_index)
	elif event is InputEventKey and event.pressed and not event.echo:
		_key(event.physical_keycode)


func _pad_button(device: int, button: JoyButton) -> void:
	var si := game.seat_input
	var seat := si.seat_of_pad(device)
	match game.state:
		Game.State.LOBBY:
			if button == JOY_BUTTON_A and seat == 0:
				_join_pad(device)
			elif button == JOY_BUTTON_B and seat != 0:
				si.clear(seat)
			elif button == JOY_BUTTON_START:
				if seat == 0:
					_join_pad(device)
				_start_match()
			elif button == JOY_BUTTON_Y and seat != 0:
				game.start_practice(seat)
			elif button == JOY_BUTTON_X:
				game.start_score_attack(seat if seat != 0 else _join_pad(device))
			elif button == JOY_BUTTON_DPAD_LEFT:
				_step_table(-1)
			elif button == JOY_BUTTON_DPAD_RIGHT:
				_step_table(1)
		Game.State.PLAYING, Game.State.COUNTDOWN:
			if button == JOY_BUTTON_START and seat != 0 and game.solo_seat in [0, seat]:
				game.pause()
		Game.State.PAUSED:
			var missing := game.missing_players()
			if button == JOY_BUTTON_A and seat == 0 and not missing.is_empty():
				si.assign(missing[0], SeatInput.Kind.PAD, device)
				_refresh()
			elif button == JOY_BUTTON_START and seat != 0 and game.solo_seat in [0, seat]:
				game.resume()
			elif button == JOY_BUTTON_BACK and seat != 0:
				game.back_to_lobby()
		Game.State.RESULTS:
			if button == JOY_BUTTON_A:
				if game.rules.mode == MatchRules.Mode.SCORE_ATTACK and si.kind(game.solo_seat) == SeatInput.Kind.NONE:
					if seat != 0:
						game.start_score_attack(seat)
						return
					si.assign(game.solo_seat, SeatInput.Kind.PAD, device)
				game.rematch()
			elif button == JOY_BUTTON_B:
				game.back_to_lobby()


func _key(code: Key) -> void:
	var si := game.seat_input
	match game.state:
		Game.State.LOBBY:
			for key_seat in SeatInput.KEY_SETS:
				if code == SeatInput.KEY_SETS[key_seat][2]:
					var taken := si.seat_of_keys(key_seat)
					if taken != 0:
						si.clear(taken)
					elif si.kind(key_seat) == SeatInput.Kind.NONE:
						si.assign(key_seat, SeatInput.Kind.KEYS, key_seat)
					elif si.first_free_seat() != 0:
						si.assign(si.first_free_seat(), SeatInput.Kind.KEYS, key_seat)
			if code == KEY_ENTER or code == KEY_KP_ENTER:
				_start_match()
			elif code == KEY_P:
				_start_practice()
			elif code == KEY_X:
				_start_score_attack(true)
			elif code == KEY_LEFT:
				_step_table(-1)
			elif code == KEY_RIGHT:
				_step_table(1)
		Game.State.PLAYING, Game.State.COUNTDOWN:
			if code == KEY_ESCAPE:
				game.pause()
		Game.State.PAUSED:
			if code == KEY_ESCAPE:
				game.resume()
			elif code == KEY_BACKSPACE:
				game.back_to_lobby()
		Game.State.RESULTS:
			if code == KEY_ENTER or code == KEY_KP_ENTER:
				_retry()
			elif code == KEY_ESCAPE:
				game.back_to_lobby()


func _start_match() -> void:
	game.start_match()


func _step_table(step: int) -> void:
	if tables.size() > 1:
		table_requested.emit(posmod(table_index + step, tables.size()))


func _join_pad(device: int) -> int:
	var seat := game.seat_input.first_free_seat()
	if seat != 0:
		game.seat_input.assign(seat, SeatInput.Kind.PAD, device)
	return seat


func _start_practice() -> void:
	for seat in TableGeometry.SEATS:
		if game.seat_input.kind(seat) in [SeatInput.Kind.PAD, SeatInput.Kind.KEYS]:
			game.start_practice(seat)
			return


func _start_score_attack(keyboard_only := false) -> void:
	var si := game.seat_input
	for seat in TableGeometry.SEATS:
		var kind := si.kind(seat)
		if kind == SeatInput.Kind.KEYS or (kind == SeatInput.Kind.PAD and not keyboard_only):
			game.start_score_attack(seat)
			return
	var free := si.first_free_seat()
	if free != 0:
		si.assign(free, SeatInput.Kind.KEYS, free)
		game.start_score_attack(free)


func _retry() -> void:
	var si := game.seat_input
	if game.rules.mode == MatchRules.Mode.SCORE_ATTACK and si.kind(game.solo_seat) == SeatInput.Kind.NONE:
		for keys in SeatInput.KEY_SETS:
			if si.seat_of_keys(keys) == 0:
				si.assign(game.solo_seat, SeatInput.Kind.KEYS, keys)
				break
	game.rematch()


# --- formatting ------------------------------------------------------------

static func _fmt(n: int) -> String:
	var neg := n < 0
	var digits := str(absi(n))
	var out := ""
	while digits.length() > 3:
		out = "," + digits.substr(digits.length() - 3) + out
		digits = digits.substr(0, digits.length() - 3)
	return ("-" if neg else "") + digits + out


static func _clock(seconds: float) -> String:
	var s := int(seconds)
	return "%d:%02d" % [s / 60, s % 60]


static func _key_names(seat: int) -> Array:
	var names := []
	for k in SeatInput.KEY_SETS[seat]:
		names.append(OS.get_keycode_string(k))
	return names
