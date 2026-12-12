class_name Front
extends CanvasLayer
## Everything drawn over the table: lobby, scores, timer, pause and results.
##
## Sized for the Steam Deck: 1280x800 on a seven-inch screen, read at arm's
## length or by several players round one screen. Valve's Deck review
## allows no character under 9 px and recommends 12 px, so text a player
## has to read is Oswald at 21 px or more (a 12 px x-height) and nothing is
## smaller than 16 px capitals or figures. Oswald is a condensed gothic
## like the lettering on 1960s apron cards, so the cream card holds full
## sentences at that size without a second, smaller face.
##
## Prompts name the active input only, as Valve requires: the Deck's own
## buttons (PromptGlyph) once a controller is used, keys after a key press.
## A hint for one seat follows that seat's device instead. Every card row
## also answers a tap on the touchscreen or a click, and is tall enough to
## tap.
##
## Scores sit on each seat's enamel apron, upright for people round the
## screen, like backglass numerals. Menus are a cream instruction card.
##
## The lobby card also picks the table: two rows of the tables' printed
## playfields, framed like translites, with the chosen one in its accent.
## Choosing one asks Main to rebuild the machine behind the card, so the
## real layout is the preview.

## A player chose another table in the lobby.
signal table_requested(index: int)

## Which buttons the shared prompts name.
enum Prompts { PAD, KEYS }

## Where a lobby action came from, besides a controller's device id.
const KEYBOARD := -1
## A tap on the touchscreen or a mouse click.
const POINTER := -2

const CREAM := Color(0.95, 0.90, 0.78)
const INK := Color(0.10, 0.11, 0.16)
## Secondary text on the cream card, 7:1 against it.
const INK_SOFT := Color(0.30, 0.29, 0.30)
const RUBBER := Color(0.62, 0.07, 0.06)
const NAVY := Color(0.06, 0.09, 0.17)
const STEEL := Color(0.78, 0.79, 0.82)
## A finished Score Attack goal.
const GOLD := Color(1.0, 0.78, 0.38)

## Type scale in pixels at 1280x800; the canvas scales with the window.
const TITLE_SIZE := 48
const HEADING_SIZE := 30
const LABEL_SIZE := 26
const TEXT_SIZE := 22
## The smallest mixed-case text, for the Score Attack goal row: a 12 px
## x-height.
const SMALL_TEXT_SIZE := 21
## The floor, for capitals and figures only: 13 px tall.
const CAPS_SIZE := 16
const SCORE_SIZE := 30
const GLYPH_SIZE := 34
const HINT_GLYPH_SIZE := 30
## The D-pad beside the table prints, large enough for its arrows to read.
const DPAD_SIZE := 40
const TABLE_COLUMNS := 4
## Clear space between overlay panels and the screen edge.
const EDGE := 20.0
const CARD_WIDTH := 620.0
const CARD_MARGIN := 32
const SEAT_CARD_WIDTH := 270.0
## Card rows are touch targets; 52 px is about 6 mm on the Deck.
const ROW_HEIGHT := 52.0

## The button each card action names: [PromptGlyph.Kind, legend].
const PAD_PROMPTS := {
	&"start": [PromptGlyph.Kind.MENU, ""],
	&"score_attack": [PromptGlyph.Kind.FACE, "X"],
	&"practice": [PromptGlyph.Kind.FACE, "Y"],
	&"join": [PromptGlyph.Kind.FACE, "A"],
	&"leave": [PromptGlyph.Kind.FACE, "B"],
	&"table_prev": [PromptGlyph.Kind.DPAD_LEFT, ""],
	&"table_next": [PromptGlyph.Kind.DPAD_RIGHT, ""],
	&"resume": [PromptGlyph.Kind.MENU, ""],
	&"quit": [PromptGlyph.Kind.VIEW, ""],
	&"retry": [PromptGlyph.Kind.FACE, "A"],
	&"lobby": [PromptGlyph.Kind.FACE, "B"],
}
## Keyboard equivalents. Joining and leaving use each seat's launch key,
## and only a controller can take a disconnected controller's corner.
const KEY_PROMPTS := {
	&"start": [PromptGlyph.Kind.KEY, "Enter"],
	&"score_attack": [PromptGlyph.Kind.KEY, "X"],
	&"practice": [PromptGlyph.Kind.KEY, "P"],
	&"table_prev": [PromptGlyph.Kind.KEY_LEFT, ""],
	&"table_next": [PromptGlyph.Kind.KEY_RIGHT, ""],
	&"resume": [PromptGlyph.Kind.KEY, "Esc"],
	&"quit": [PromptGlyph.Kind.KEY, "Backspace"],
	&"retry": [PromptGlyph.Kind.KEY, "Enter"],
	&"lobby": [PromptGlyph.Kind.KEY, "Esc"],
}

var game: Game
var camera: Camera3D
## The tables on offer and the one on the cabinet; set before setup().
var tables: Array[TableDesign] = []
var table_index := 0
var prompts := Prompts.PAD
## Whether the last input was a key press. Main hands it to the next
## table's overlay so a table change keeps the prompts.
var typed := false
var _prints := {}
var _print_grid: GridContainer
var _oswald: FontFile
var _oswald_bold: FontFile
var _shrikhand: FontFile
var _seat_labels := {}
var _seat_cards := {}
## What each lobby seat card was last filled for, so it is rebuilt only
## when its seat, the free corner or the prompts change.
var _seat_card_shown := {}
var _control_plates := {}
var _control_plate_shown := {}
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
## The glyph cell of each action row on the card, all as wide as the
## widest glyph so the action names line up.
var _card_keys: Array[Control] = []
var _countdown: Label
var _popups: Control


func setup(p_game: Game, p_camera: Camera3D, p_typed := false) -> void:
	game = p_game
	camera = p_camera
	process_mode = Node.PROCESS_MODE_ALWAYS
	typed = p_typed
	prompts = Prompts.KEYS if typed or Input.get_connected_joypads().is_empty() else Prompts.PAD
	_oswald = load("res://fonts/oswald-latin-500-normal.woff2")
	_oswald_bold = load("res://fonts/oswald-latin-600-normal.woff2")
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
		var shot := _outlined("", CAPS_SIZE, CREAM, 5)
		shot.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
		_seat_labels[seat].add_child(shot)
		_adventure_shots[seat] = shot
		_seat_cards[seat] = _make_seat_card(seat)
		var lock_hint := _outlined("", TEXT_SIZE, CREAM, 6)
		add_child(lock_hint)
		_lock_labels[seat] = lock_hint
		_control_plates[seat] = _make_plate()
	_rail = _make_rail()
	_timer_plate = _make_timer()
	_countdown = _outlined("", 120, CREAM, 14)
	_countdown.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(_countdown)
	_card = _make_card()
	game.state_changed.connect(func(_s: Game.State) -> void: _refresh())
	game.scored.connect(_on_scored)
	game.adventure_beat.connect(_on_adventure)
	game.recovered.connect(_on_recovered)
	game.served.connect(_on_served)
	Input.joy_connection_changed.connect(_on_joy_connection_changed)
	_refresh()


# --- construction ----------------------------------------------------------

func _label(text: String, font: Font, font_size: int, color: Color) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_font_override("font", font)
	l.add_theme_font_size_override("font_size", font_size)
	l.add_theme_color_override("font_color", color)
	return l


## Bold text with an ink outline, for type set straight over the table.
func _outlined(text: String, font_size: int, color: Color, outline: int) -> Label:
	var l := _label(text, _oswald_bold, font_size, color)
	l.add_theme_color_override("font_outline_color", INK)
	l.add_theme_constant_override("outline_size", outline)
	return l


func _make_apron_score(seat: int) -> Label:
	var l := _outlined("0", SCORE_SIZE, CREAM, 7)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.size = Vector2(120, 42)
	l.tooltip_text = "%s score" % Palette.SEAT_NAMES[seat]
	add_child(l)
	return l


## The seat's shape, so colour is never the only way to tell corners apart.
func _seat_mark(seat: int, side: float, color: Color) -> Control:
	var mark := Control.new()
	mark.custom_minimum_size = Vector2(side, side)
	mark.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	mark.mouse_filter = Control.MOUSE_FILTER_IGNORE
	mark.draw.connect(func() -> void: _draw_seat_mark(mark, seat, side, color))
	return mark


func _draw_seat_mark(canvas: Control, seat: int, side: float, color: Color) -> void:
	var c := Vector2(side, side) * 0.5
	var r := side * 0.5 - 2.0
	var points := PackedVector2Array()
	match Palette.SEAT_SHAPES[seat]:
		"triangle":
			points = [c + Vector2(0, -r), c + Vector2(r, r * 0.8), c + Vector2(-r, r * 0.8)]
		"square":
			var s := r * 0.85
			points = [c + Vector2(-s, -s), c + Vector2(s, -s), c + Vector2(s, s), c + Vector2(-s, s)]
		"diamond":
			points = [c + Vector2(0, -r), c + Vector2(r, 0), c + Vector2(0, r), c + Vector2(-r, 0)]
		_:
			canvas.draw_arc(c, r, 0.0, TAU, 32, color, 3.0, true)
			return
	points.append(points[0])
	canvas.draw_polyline(points, color, 3.0, true)


## Lobby card for one corner, at that corner's edge of the screen.
func _make_seat_card(seat: int) -> PanelContainer:
	var panel := PanelContainer.new()
	var box := StyleBoxFlat.new()
	box.bg_color = Color(NAVY, 0.94)
	box.border_color = Palette.SEAT_COLORS[seat]
	box.set_border_width_all(3)
	box.set_corner_radius_all(4)
	box.content_margin_left = 16
	box.content_margin_right = 16
	box.content_margin_top = 10
	box.content_margin_bottom = 14
	panel.add_theme_stylebox_override("panel", box)
	panel.custom_minimum_size = Vector2(SEAT_CARD_WIDTH, 0)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var v := VBoxContainer.new()
	v.add_theme_constant_override("separation", 6)
	panel.add_child(v)
	var head := HBoxContainer.new()
	head.add_theme_constant_override("separation", 10)
	var accent: Color = Palette.SEAT_COLORS[seat].lightened(0.25)
	head.add_child(_seat_mark(seat, 24.0, accent))
	head.add_child(_label("%d  %s" % [seat, Palette.SEAT_NAMES[seat]], _oswald_bold, HEADING_SIZE, accent))
	v.add_child(head)
	var status := _label("", _oswald, TEXT_SIZE, CREAM)
	status.name = "Status"
	status.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	status.custom_minimum_size = Vector2(SEAT_CARD_WIDTH - 32, 0)
	v.add_child(status)
	var hint := HBoxContainer.new()
	hint.name = "Hint"
	hint.add_theme_constant_override("separation", 10)
	v.add_child(hint)
	add_child(panel)
	return panel


## A small enamel plate over the table for one player's controls: the
## flipper and launch prompts side by side or stacked.
func _make_plate() -> PanelContainer:
	var panel := PanelContainer.new()
	var box := StyleBoxFlat.new()
	box.bg_color = Color(NAVY, 0.94)
	box.border_color = STEEL
	box.set_border_width_all(2)
	box.set_corner_radius_all(4)
	box.content_margin_left = 14
	box.content_margin_right = 16
	box.content_margin_top = 8
	box.content_margin_bottom = 8
	panel.add_theme_stylebox_override("panel", box)
	panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	var lines := BoxContainer.new()
	lines.name = "Lines"
	lines.add_theme_constant_override("separation", 24)
	panel.add_child(lines)
	panel.visible = false
	add_child(panel)
	return panel


func _make_timer() -> PanelContainer:
	var panel := PanelContainer.new()
	var box := StyleBoxFlat.new()
	box.bg_color = NAVY
	box.border_color = STEEL
	box.set_border_width_all(2)
	box.set_corner_radius_all(3)
	box.content_margin_left = 16
	box.content_margin_right = 16
	box.content_margin_top = 0
	box.content_margin_bottom = 4
	panel.add_theme_stylebox_override("panel", box)
	var column := VBoxContainer.new()
	column.add_theme_constant_override("separation", 0)
	panel.add_child(column)
	_timer_label = _label("3:00", _oswald_bold, SCORE_SIZE, CREAM)
	_timer_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	column.add_child(_timer_label)
	_attack_goals = GridContainer.new()
	_attack_goals.columns = game.rules.table.jackpot_goals.size()
	_attack_goals.add_theme_constant_override("h_separation", 12)
	_attack_goals.add_theme_constant_override("v_separation", 0)
	column.add_child(_attack_goals)
	for kind in game.rules.table.jackpot_goals:
		var goal := _label("", _oswald, SMALL_TEXT_SIZE, CREAM)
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
	frame.content_margin_left = 18
	frame.content_margin_right = 18
	frame.content_margin_top = 0
	frame.content_margin_bottom = 2
	panel.add_theme_stylebox_override("panel", frame)
	_rail_text = _label("", _oswald_bold, 24, CREAM)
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
	box.content_margin_left = CARD_MARGIN
	box.content_margin_right = CARD_MARGIN
	box.content_margin_top = 20
	box.content_margin_bottom = 22
	panel.add_theme_stylebox_override("panel", box)
	_card_body = VBoxContainer.new()
	_card_body.add_theme_constant_override("separation", 8)
	panel.add_child(_card_body)
	panel.custom_minimum_size = Vector2(CARD_WIDTH, 0)
	add_child(panel)
	return panel


## A glyph for `kind`, drawn dark on the cream card or light on a plate.
func _glyph(kind: PromptGlyph.Kind, legend: String, height: float, on_plate := false) -> PromptGlyph:
	return PromptGlyph.make(kind, legend, _oswald_bold, height,
		CREAM if on_plate else INK, INK if on_plate else CREAM)


## The glyph for a card action in the active prompts.
func _prompt(action: StringName, height: float, on_plate := false) -> PromptGlyph:
	var entry: Array = PAD_PROMPTS[action]
	if prompts == Prompts.KEYS and KEY_PROMPTS.has(action):
		entry = KEY_PROMPTS[action]
	return _glyph(entry[0], entry[1], height, on_plate)


func _card_title(text: String) -> void:
	var l := _label(text, _shrikhand, TITLE_SIZE, RUBBER)
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_card_body.add_child(l)


func _card_text(text: String, color := INK, font_size := TEXT_SIZE) -> Label:
	var l := _label(text, _oswald, font_size, color)
	l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	l.custom_minimum_size = Vector2(CARD_WIDTH - CARD_MARGIN * 2, 0)
	_card_body.add_child(l)
	return l


## A printed rule between the card's sections.
func _card_rule() -> void:
	var rule := ColorRect.new()
	rule.color = Color(INK, 0.3)
	rule.custom_minimum_size = Vector2(0, 2)
	rule.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_card_body.add_child(rule)


## One action row: the button to press, what it does and a short detail.
## A tap or click on the row does the same, unless `action` is empty.
func _card_action(prompt: StringName, text: String, detail: String, action := Callable()) -> void:
	var row := PanelContainer.new()
	row.custom_minimum_size = Vector2(0, ROW_HEIGHT)
	var normal := StyleBoxFlat.new()
	normal.bg_color = Color(INK, 0.0)
	normal.set_corner_radius_all(3)
	normal.content_margin_left = 6
	normal.content_margin_right = 8
	var hover := normal.duplicate()
	hover.bg_color = Color(INK, 0.1)
	row.add_theme_stylebox_override("panel", normal)
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation", 16)
	var key := CenterContainer.new()
	var glyph := _prompt(prompt, GLYPH_SIZE)
	key.add_child(glyph)
	line.add_child(key)
	_card_keys.append(key)
	var column := 64.0
	for cell in _card_keys:
		column = maxf(column, cell.get_child(0).custom_minimum_size.x)
	for cell in _card_keys:
		cell.custom_minimum_size = Vector2(column, 0)
	var name_label := _label(text, _oswald_bold, LABEL_SIZE, INK)
	name_label.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	line.add_child(name_label)
	if not detail.is_empty():
		line.add_child(_label(detail, _oswald, TEXT_SIZE, INK_SOFT))
	for child in [key, name_label, line]:
		child.mouse_filter = Control.MOUSE_FILTER_IGNORE
	row.add_child(line)
	if action.is_valid():
		row.mouse_filter = Control.MOUSE_FILTER_STOP
		row.mouse_default_cursor_shape = Control.CURSOR_POINTING_HAND
		row.mouse_entered.connect(func() -> void: row.add_theme_stylebox_override("panel", hover))
		row.mouse_exited.connect(func() -> void: row.add_theme_stylebox_override("panel", normal))
		row.gui_input.connect(func(event: InputEvent) -> void:
			if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
				action.call())
	else:
		row.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_card_body.add_child(row)


## Keep both layouts visible so the two editions of a print can be
## distinguished before choosing one. Up and down switch rows.
func _card_tables() -> void:
	var row := HBoxContainer.new()
	row.alignment = BoxContainer.ALIGNMENT_CENTER
	row.add_theme_constant_override("separation", 12)
	var labels := VBoxContainer.new()
	for text in ["Straight", "Diagonal"]:
		var label := _label(text, _oswald, TEXT_SIZE, INK_SOFT)
		label.size_flags_vertical = Control.SIZE_EXPAND_FILL
		label.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
		labels.add_child(label)
	row.add_child(labels)
	_print_grid = GridContainer.new()
	_print_grid.columns = TABLE_COLUMNS
	_print_grid.add_theme_constant_override("h_separation", 8)
	_print_grid.add_theme_constant_override("v_separation", 6)
	for i in tables.size():
		_print_grid.add_child(_print_frame(i))
	row.add_child(_print_grid)
	_card_body.add_child(row)


func _card_table_story() -> void:
	var design: TableDesign = tables[table_index] if not tables.is_empty() else null
	var title: String = design.title() if design != null else game.rules.table.title
	var heading := _label(title, _oswald_bold, HEADING_SIZE, INK)
	heading.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var line := HBoxContainer.new()
	line.alignment = BoxContainer.ALIGNMENT_CENTER
	line.add_theme_constant_override("separation", 18)
	if tables.size() > 1:
		line.add_child(_prompt(&"table_prev", DPAD_SIZE))
	line.add_child(heading)
	if tables.size() > 1:
		line.add_child(_prompt(&"table_next", DPAD_SIZE))
	_card_body.add_child(line)
	if design != null and not design.blurb.is_empty():
		_card_text(design.blurb, INK_SOFT)
	_card_text(game.rules.table.lobby_line % _fmt(game.rules.table.jackpot_points))


## A table's print in a frame; the chosen one is framed in its accent and
## the others are dimmed. A tap or click chooses it.
func _print_frame(index: int) -> PanelContainer:
	var design := tables[index]
	var chosen := index == table_index
	var frame := PanelContainer.new()
	var box := StyleBoxFlat.new()
	box.bg_color = INK
	box.border_color = design.accent.darkened(0.2) if chosen else Color(INK, 0.35)
	box.set_border_width_all(4 if chosen else 1)
	box.set_corner_radius_all(2)
	box.set_content_margin_all(4)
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
	art.texture_filter = CanvasItem.TEXTURE_FILTER_LINEAR_WITH_MIPMAPS
	art.custom_minimum_size = Vector2(96, 52)
	art.modulate = Color.WHITE if chosen else Color(0.5, 0.5, 0.5)
	art.mouse_filter = Control.MOUSE_FILTER_IGNORE
	frame.add_child(art)
	return frame


## A centred table of [label, value] rows, labels soft and values bold.
func _card_stats(rows: Array) -> void:
	var grid := GridContainer.new()
	grid.columns = 2
	grid.add_theme_constant_override("h_separation", 40)
	grid.add_theme_constant_override("v_separation", 2)
	grid.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	for entry: Array in rows:
		grid.add_child(_label(entry[0], _oswald, TEXT_SIZE, INK_SOFT))
		var value := _label(entry[1], _oswald_bold, LABEL_SIZE, INK)
		value.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		grid.add_child(value)
	_card_body.add_child(grid)


func _clear_card() -> void:
	_print_grid = null
	_card_keys.clear()
	for c in _card_body.get_children():
		_card_body.remove_child(c)
		c.queue_free()


# --- state -----------------------------------------------------------------

func _refresh() -> void:
	var s := game.state
	var lobby := s == Game.State.LOBBY
	var score_attack := game.rules.mode == MatchRules.Mode.SCORE_ATTACK
	for seat in TableGeometry.SEATS:
		_seat_cards[seat].visible = lobby
		_seat_labels[seat].visible = not lobby and not score_attack and (game.solo_seat == 0 or game.solo_seat == seat)
	_seat_card_shown.clear()
	_control_plate_shown.clear()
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
			_show_lobby()
		Game.State.PAUSED:
			_show_pause()
		Game.State.RESULTS:
			_show_results()
		_:
			_card.visible = false
	_card.reset_size()


func _show_lobby() -> void:
	_card_title("Quadricochet")
	if tables.size() > 1:
		_card_tables()
	_card_table_story()
	_card_rule()
	_card_action(&"start", "Start a match", "%d minutes" % roundi(MatchRules.MATCH_SECONDS / 60.0),
		_lobby_action.bind(&"start", POINTER))
	_card_action(&"score_attack", "Score Attack", "%d seconds, one player" % roundi(MatchRules.SCORE_ATTACK_SECONDS),
		_lobby_action.bind(&"score_attack", POINTER))
	_card_action(&"practice", "Practice", "No clock, one player", _lobby_action.bind(&"practice", POINTER))


func _show_pause() -> void:
	_card_title("Paused")
	var missing := game.missing_players()
	if missing.is_empty():
		_card_action(&"resume", "Resume", "", game.resume)
	for seat in missing:
		_card_text("%s's controller is disconnected." % Palette.SEAT_NAMES[seat])
	if not missing.is_empty():
		# A fills the first missing corner, then the next. Only a controller
		# can take one, so this names A even after a key press (KEY_PROMPTS
		# has no "join").
		_card_action(&"join", "Take the %s corner" % Palette.SEAT_NAMES[missing[0]], "on a spare controller")
	_card_action(&"quit", "Back to the lobby", "ends the match", game.back_to_lobby)


func _show_results() -> void:
	if game.rules.mode == MatchRules.Mode.SCORE_ATTACK:
		_show_score_attack_results()
	else:
		_show_match_results()
	_card_rule()
	_card_action(&"retry", "Play again", "", _retry.bind(POINTER))
	_card_action(&"lobby", "Back to the lobby", "", game.back_to_lobby)


func _show_score_attack_results() -> void:
	_card_title("New personal best" if game.new_score_attack_best else "Score Attack")
	var score := _label("%s points" % _fmt(game.rules.scores[game.solo_seat]), _oswald_bold, 44, INK)
	score.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_card_body.add_child(score)
	if not game.new_score_attack_best:
		_card_text("Best %s" % _fmt(game.score_attack_best), INK_SOFT, LABEL_SIZE)
	var drains := 0
	for count: int in game.rules.drains.values():
		drains += count
	var table_rules := game.rules.table
	_card_stats([
		["%s jackpots" % table_rules.jackpot_label, str(game.rules.adventure_jackpot_total)],
		["Goal jackpots", str(game.rules.jackpots)],
		["Hurry-ups", "%d of %d" % [game.rules.hurry_collections, table_rules.hurry_shots.size()]],
		["Drains", str(drains)],
	])


func _show_match_results() -> void:
	var w := game.rules.winners()
	var names := []
	for seat in w:
		names.append(Palette.SEAT_NAMES[seat])
	_card_title(("%s wins" % names[0]) if w.size() == 1 else "Shared win")
	if w.size() > 1:
		_card_text(" and ".join(names))
	var order := TableGeometry.SEATS.duplicate()
	order.sort_custom(func(a: int, b: int) -> bool: return game.rules.scores[a] > game.rules.scores[b])
	var attacks := {1: 0, 2: 0, 3: 0, 4: 0}
	for entry in game.rules.ledger:
		if entry["reason"] == &"attack":
			attacks[entry["seat"]] += 1
	var grid := GridContainer.new()
	grid.columns = 4
	grid.add_theme_constant_override("h_separation", 36)
	grid.add_theme_constant_override("v_separation", 2)
	grid.size_flags_horizontal = Control.SIZE_SHRINK_CENTER
	for heading in ["", "Score", "Attacks", "Drains"]:
		var h := _label(heading, _oswald, TEXT_SIZE, INK_SOFT)
		h.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
		grid.add_child(h)
	for seat in order:
		var who := HBoxContainer.new()
		who.add_theme_constant_override("separation", 10)
		who.add_child(_seat_mark(seat, 22.0, Palette.SEAT_COLORS[seat].darkened(0.2)))
		who.add_child(_label(Palette.SEAT_NAMES[seat], _oswald_bold, LABEL_SIZE, INK))
		grid.add_child(who)
		var cells: Array[int] = [game.rules.scores[seat], attacks[seat], game.rules.drains[seat]]
		for i in cells.size():
			var cell := _label(_fmt(cells[i]), _oswald_bold if i == 0 else _oswald, LABEL_SIZE, INK)
			cell.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
			grid.add_child(cell)
	_card_body.add_child(grid)


func _process(delta: float) -> void:
	var view := get_viewport().get_visible_rect().size
	_card.position = ((view - _card.size) * 0.5).round()
	for seat in TableGeometry.SEATS:
		_update_apron(seat)
		_update_lock_hint(seat)
		if _seat_cards[seat].visible:
			_update_seat_card(seat, view)
		_update_control_plate(seat, view)
	var top := camera.unproject_position(Vector3(0, Table.GLASS_Y, -TableGeometry.HALF_DEPTH - 0.035))
	_update_rail(view)
	_update_timer()
	_timer_plate.size = _timer_plate.get_combined_minimum_size()
	_timer_plate.position = Vector2((view.x - _timer_plate.size.x) * 0.5, maxf(4.0, top.y - _timer_plate.size.y * 0.5)).round()
	if _ball_markers.visible:
		_ball_markers.queue_redraw()
	match game.state:
		Game.State.COUNTDOWN, Game.State.RESUMING:
			_countdown.visible = true
			_countdown.text = str(int(ceilf(game.resume_left if game.state == Game.State.RESUMING else game.countdown_left)))
			_countdown.position = ((view - _countdown.size) * 0.5).round()
		_:
			_countdown.visible = false
	for c in _popups.get_children():
		var age: float = c.get_meta("age") + delta
		c.set_meta("age", age)
		c.position.y -= delta * 28.0
		# Fully readable for most of its life, then a short fade.
		c.modulate.a = clampf((1.4 - age) / 0.5, 0.0, 1.0)
		if age > 1.4:
			c.queue_free()


func _update_apron(seat: int) -> void:
	var apron := TableGeometry.surface_point(TableGeometry.local_to_world(seat, -0.05, 0.0), 0.04)
	var p := camera.unproject_position(apron)
	var l: Label = _seat_labels[seat]
	l.text = _fmt(game.rules.scores[seat])
	# The corner's name is painted on the apron's midline side of this
	# point; nudging the readout outward keeps the shot label off it.
	var outward := -8.0 if p.y < get_viewport().get_visible_rect().size.y * 0.5 else 8.0
	l.position = (p - l.size * 0.5 + Vector2(0.0, outward)).round()
	var shot: Label = _adventure_shots[seat]
	shot.text = _shot_hint(game.rules.adventure_progress(seat)).to_upper()
	shot.reset_size()
	shot.position = Vector2((l.size.x - shot.size.x) * 0.5, l.size.y - 6.0).round()


func _update_lock_hint(seat: int) -> void:
	var lock_hint: Label = _lock_labels[seat]
	var lock: LockCycle = game.locks[seat]
	lock_hint.visible = game.state == Game.State.PLAYING and game.solo_seat == 0 and lock.is_open()
	if not lock_hint.visible:
		return
	var shot := "Lock" if lock.state == LockCycle.State.LIT else "Shoot for multiball"
	lock_hint.text = "%s  %ds" % [shot, ceili(lock.seconds_open())]
	lock_hint.reset_size()
	var cup := camera.unproject_position(game.table.saucers[seat].global_position)
	lock_hint.position = (cup - Vector2(lock_hint.size.x * 0.5, lock_hint.size.y + 12.0)).round()


## Where a corner's panels go: at the screen edge on that corner's side,
## level with the corner, so they stay clear of the card in the middle.
func _corner_spot(seat: int, panel: Control, view: Vector2, u: float) -> Vector2:
	var corner := camera.unproject_position(TableGeometry.surface_point(TableGeometry.local_to_world(seat, u, 0.0)))
	var x := EDGE if corner.x < view.x * 0.5 else view.x - EDGE - panel.size.x
	var y := clampf(corner.y - panel.size.y * 0.5, EDGE, view.y - EDGE - panel.size.y)
	return Vector2(x, y).round()


func _update_seat_card(seat: int, view: Vector2) -> void:
	var card: PanelContainer = _seat_cards[seat]
	var info: Dictionary = game.seat_input.seats[seat]
	var shown := [info["kind"], info["device"], prompts, game.seat_input.first_free_seat() == seat, _join_key(seat)]
	if _seat_card_shown.get(seat) != shown:
		_seat_card_shown[seat] = shown
		_fill_seat_card(seat)
		card.reset_size()
	card.position = _corner_spot(seat, card, view, 0.20)


## Status and what this corner's player can do from the lobby.
func _fill_seat_card(seat: int) -> void:
	var card: PanelContainer = _seat_cards[seat]
	var status: Label = card.find_child("Status", true, false)
	var hint: HBoxContainer = card.find_child("Hint", true, false)
	for c in hint.get_children():
		hint.remove_child(c)
		c.queue_free()
	var si := game.seat_input
	var info: Dictionary = si.seats[seat]
	# [glyph, action] pairs.
	var steps := []
	match info["kind"]:
		SeatInput.Kind.PAD:
			status.text = "Controller %d" % (int(info["device"]) + 1)
			steps.append([_glyph(PromptGlyph.Kind.FACE, "A", HINT_GLYPH_SIZE, true), "Start"])
			steps.append([_glyph(PromptGlyph.Kind.FACE, "B", HINT_GLYPH_SIZE, true), "Leave"])
		SeatInput.Kind.KEYS:
			var keys := _key_names(int(info["device"]))
			status.text = "Keyboard: flip %s %s, launch %s" % keys
			steps.append([_glyph(PromptGlyph.Kind.KEY, keys[2], HINT_GLYPH_SIZE, true), "Leave"])
		_:
			status.text = "Open: the computer plays"
			# A controller's A fills the next free corner; a launch key
			# fills the corner _join_key names.
			if prompts == Prompts.KEYS and _join_key(seat) != 0:
				steps.append([_glyph(PromptGlyph.Kind.KEY, _key_names(_join_key(seat))[2], HINT_GLYPH_SIZE, true), "Join here"])
			elif prompts == Prompts.PAD and si.first_free_seat() == seat:
				steps.append([_glyph(PromptGlyph.Kind.FACE, "A", HINT_GLYPH_SIZE, true), "Join here"])
	hint.visible = not steps.is_empty()
	for i in steps.size():
		if i > 0:
			var gap := Control.new()
			gap.custom_minimum_size = Vector2(8, 0)
			hint.add_child(gap)
		hint.add_child(steps[i][0])
		hint.add_child(_label(steps[i][1], _oswald_bold, TEXT_SIZE, CREAM))


## The key set whose launch key fills open corner `seat`, following _key:
## the corner's own set while unused; at the first free corner also an
## unused set whose own corner is taken. 0 when no key fills it.
func _join_key(seat: int) -> int:
	var si := game.seat_input
	if si.seat_of_keys(seat) == 0:
		return seat
	if si.first_free_seat() != seat:
		return 0
	for keys in SeatInput.KEY_SETS:
		if si.seat_of_keys(keys) == 0 and si.kind(keys) != SeatInput.Kind.NONE:
			return keys
	return 0


## During the countdown each player's corner shows their own controls.
func _update_control_plate(seat: int, view: Vector2) -> void:
	var plate: PanelContainer = _control_plates[seat]
	var kind := game.seat_input.kind(seat)
	plate.visible = game.state == Game.State.COUNTDOWN and kind in [SeatInput.Kind.PAD, SeatInput.Kind.KEYS] \
		and game.solo_seat in [0, seat]
	if not plate.visible:
		return
	var shown := [kind, game.seat_input.seats[seat]["device"]]
	if _control_plate_shown.get(seat) != shown:
		_control_plate_shown[seat] = shown
		_fill_control_plate(seat)
		plate.reset_size()
	if game.solo_seat != 0:
		plate.position = ((view - plate.size) * 0.5 + Vector2(0, 110)).round()
		return
	# Beside the corner's apron score, on the playfield side, so four
	# plates leave the scores and the countdown in view.
	var score: Label = _seat_labels[seat]
	var x := score.position.x + score.size.x + 10.0
	if score.position.x > view.x * 0.5:
		x = score.position.x - 10.0 - plate.size.x
	var y := score.position.y + score.size.y * 0.5 - plate.size.y * 0.5
	plate.position = Vector2(x, clampf(y, EDGE, view.y - EDGE - plate.size.y)).round()


## One line for the flippers and one for the launch; stacked at a corner
## in a match, side by side under the countdown when playing alone.
func _fill_control_plate(seat: int) -> void:
	var lines: BoxContainer = _control_plates[seat].find_child("Lines", true, false)
	for c in lines.get_children():
		lines.remove_child(c)
		c.queue_free()
	lines.vertical = game.solo_seat == 0
	lines.add_theme_constant_override("separation", 6 if lines.vertical else 24)
	var info: Dictionary = game.seat_input.seats[seat]
	var h := HINT_GLYPH_SIZE
	var flip := HBoxContainer.new()
	var launch := HBoxContainer.new()
	for row: HBoxContainer in [flip, launch]:
		row.add_theme_constant_override("separation", 10)
		lines.add_child(row)
	if info["kind"] == SeatInput.Kind.PAD:
		flip.add_child(_glyph(PromptGlyph.Kind.SHOULDER, "L1", h, true))
		flip.add_child(_glyph(PromptGlyph.Kind.SHOULDER, "R1", h, true))
		launch.add_child(_label("Hold", _oswald_bold, TEXT_SIZE, CREAM))
		launch.add_child(_glyph(PromptGlyph.Kind.FACE, "A", h, true))
	else:
		var keys := _key_names(int(info["device"]))
		flip.add_child(_glyph(PromptGlyph.Kind.KEY, keys[0], h, true))
		flip.add_child(_glyph(PromptGlyph.Kind.KEY, keys[1], h, true))
		launch.add_child(_label("Hold", _oswald_bold, TEXT_SIZE, CREAM))
		launch.add_child(_glyph(PromptGlyph.Kind.KEY, keys[2], h, true))
	flip.add_child(_label("Flip", _oswald_bold, TEXT_SIZE, CREAM))
	launch.add_child(_label("and release to launch", _oswald_bold, TEXT_SIZE, CREAM))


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
	_rail.position = Vector2((view.x - _rail.size.x) * 0.5, minf(view.y - _rail.size.y - 2, bottom.y - _rail.size.y * 0.5)).round()


func _update_timer() -> void:
	match game.rules.mode:
		MatchRules.Mode.PRACTICE:
			_timer_label.text = "Practice   %s   Drains %d" % [_clock(game.rules.elapsed), game.rules.drains[game.solo_seat]]
		MatchRules.Mode.SCORE_ATTACK:
			_timer_label.text = "%s    %s    Best %s" % [_clock(ceilf(game.rules.time_left())), _fmt(game.rules.scores[game.solo_seat]), _fmt(game.score_attack_best)]
			var goals := game.rules.table.jackpot_goals
			for kind in goals:
				var value: int = game.rules.jackpot_progress.get(kind, 0)
				var goal: int = goals[kind]
				var label: Label = _attack_goal_labels[kind]
				label.text = "%s %d/%d" % [game.rules.table.shot_name(kind), value, goal]
				label.modulate = CREAM if value < goal else GOLD
		_:
			_timer_label.text = _clock(ceilf(game.rules.time_left()))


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
		var tag := at + Vector2(radius + 3.0, 6.0)
		_ball_markers.draw_string_outline(_oswald_bold, tag, str(ball.controller), HORIZONTAL_ALIGNMENT_LEFT, -1, CAPS_SIZE, 5, INK)
		_ball_markers.draw_string(_oswald_bold, tag, str(ball.controller), HORIZONTAL_ALIGNMENT_LEFT, -1, CAPS_SIZE, color)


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
	_popup("Ball back to %s" % Palette.SEAT_NAMES[seat], CREAM, at)


## A seat without a ball was given one; say so at its shooter.
func _on_served(seat: int) -> void:
	_popup("New ball", CREAM, game.table.lane_rest[seat])


func _popup(text: String, color: Color, at: Vector3, rise := 0.0) -> Label:
	var l := _outlined(text, 24, color, 6)
	l.set_meta("age", 0.0)
	var view := get_viewport().get_visible_rect().size
	var extent := l.get_combined_minimum_size()
	var p := camera.unproject_position(at) - Vector2(extent.x * 0.5, 34.0 + rise)
	l.position = p.clamp(Vector2(4, 4), view - extent - Vector2(4, 4)).round()
	_popups.add_child(l)
	return l


# --- input -----------------------------------------------------------------

func _input(event: InputEvent) -> void:
	if event is InputEventJoypadButton:
		if event.pressed:
			typed = false
			_use_prompts(Prompts.PAD)
			_pad_button(event.device, event.button_index)
	elif event is InputEventJoypadMotion:
		if absf(event.axis_value) > 0.5:
			typed = false
			_use_prompts(Prompts.PAD)
	elif event is InputEventKey and event.pressed and not event.echo:
		typed = true
		_use_prompts(Prompts.KEYS)
		_key(event.physical_keycode)


func _use_prompts(next: Prompts) -> void:
	if next == prompts:
		return
	prompts = next
	_refresh()


## A controller plugged in while nobody is typing means a controller
## setup, such as a Deck whose built-in pad appears after launch, or a
## controller coming back. The last one going away leaves the keyboard.
func _on_joy_connection_changed(_device: int, connected: bool) -> void:
	if connected and not typed:
		_use_prompts(Prompts.PAD)
	elif not connected and Input.get_connected_joypads().is_empty():
		_use_prompts(Prompts.KEYS)


func _pad_button(device: int, button: JoyButton) -> void:
	var si := game.seat_input
	var seat := si.seat_of_pad(device)
	match game.state:
		Game.State.LOBBY:
			if button == JOY_BUTTON_A and seat == 0:
				_join_pad(device)
			elif button == JOY_BUTTON_A:
				# A confirms on a Deck, so a joined player's A starts too.
				_lobby_action(&"start", device)
			elif button == JOY_BUTTON_B and seat != 0:
				si.clear(seat)
			elif button == JOY_BUTTON_START:
				_lobby_action(&"start", device)
			elif button == JOY_BUTTON_Y:
				_lobby_action(&"practice", device)
			elif button == JOY_BUTTON_X:
				_lobby_action(&"score_attack", device)
			elif button == JOY_BUTTON_DPAD_LEFT:
				_step_table(-1)
			elif button == JOY_BUTTON_DPAD_RIGHT:
				_step_table(1)
			elif button in [JOY_BUTTON_DPAD_UP, JOY_BUTTON_DPAD_DOWN]:
				_step_table(TABLE_COLUMNS)
		Game.State.PLAYING, Game.State.COUNTDOWN:
			if button == JOY_BUTTON_START and seat != 0 and game.solo_seat in [0, seat]:
				game.pause()
		Game.State.PAUSED:
			# Any controller not playing in this match is spare: one nobody
			# joined, or in a solo game one joined at another corner.
			var spare := seat == 0 or game.solo_seat not in [0, seat]
			var missing := game.missing_players()
			if button == JOY_BUTTON_A and spare and not missing.is_empty():
				if seat != 0:
					si.clear(seat)
				si.assign(missing[0], SeatInput.Kind.PAD, device)
				_refresh()
			elif button == JOY_BUTTON_START and (seat == 0 or game.solo_seat in [0, seat]):
				game.resume()
			elif button == JOY_BUTTON_BACK:
				game.back_to_lobby()
		Game.State.RESULTS:
			if button == JOY_BUTTON_A:
				_retry(device)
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
				_lobby_action(&"start", KEYBOARD)
			elif code == KEY_P:
				_lobby_action(&"practice", KEYBOARD)
			elif code == KEY_X:
				_lobby_action(&"score_attack", KEYBOARD)
			elif code == KEY_LEFT:
				_step_table(-1)
			elif code == KEY_RIGHT:
				_step_table(1)
			elif code in [KEY_UP, KEY_DOWN]:
				_step_table(TABLE_COLUMNS)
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
				_retry(KEYBOARD)
			elif code == KEY_ESCAPE:
				game.back_to_lobby()


## Start, Score Attack or Practice from the lobby. Whoever asks plays: a
## controller that has not joined takes the next free corner first, and
## so does the keyboard, or a tap when nobody has joined yet.
func _lobby_action(action: StringName, source: int) -> void:
	if action == &"start":
		if source >= 0 or game.seat_input.humans() == 0:
			_player_for(source)
		game.start_match()
		return
	var seat := _player_for(source)
	if seat == 0:
		return
	if action == &"practice":
		game.start_practice(seat)
	else:
		game.start_score_attack(seat)


## The seat that plays for `source`, joining it to a free corner if
## needed, corner `prefer` when it is free; 0 when every corner is taken.
func _player_for(source: int, prefer := 0) -> int:
	var si := game.seat_input
	if source >= 0:
		var seat := si.seat_of_pad(source)
		return seat if seat != 0 else _join_pad(source, prefer)
	if source == KEYBOARD:
		for seat in TableGeometry.SEATS:
			if si.kind(seat) == SeatInput.Kind.KEYS:
				return seat
		return _join_keys(prefer)
	# A tap: whoever has joined, else the input the prompts name: the
	# first controller nobody holds (on a Deck, its own) or the keyboard.
	for seat in TableGeometry.SEATS:
		if si.kind(seat) in [SeatInput.Kind.PAD, SeatInput.Kind.KEYS]:
			return seat
	if prompts == Prompts.PAD:
		for device in Input.get_connected_joypads():
			if si.seat_of_pad(device) == 0:
				return _join_pad(device, prefer)
	return _join_keys(prefer)


func _step_table(step: int) -> void:
	if tables.size() > 1:
		table_requested.emit(posmod(table_index + step, tables.size()))


## Corner `prefer` when it is free, else the first free one; 0 if none is.
func _free_seat(prefer := 0) -> int:
	var si := game.seat_input
	if prefer != 0 and si.kind(prefer) == SeatInput.Kind.NONE:
		return prefer
	return si.first_free_seat()


func _join_pad(device: int, prefer := 0) -> int:
	var seat := _free_seat(prefer)
	if seat != 0:
		game.seat_input.assign(seat, SeatInput.Kind.PAD, device)
	return seat


## Join the keyboard at a free corner (see _free_seat), with that corner's
## own keys when nobody uses them, else the first unused set; 0 if none is
## free.
func _join_keys(prefer := 0) -> int:
	var si := game.seat_input
	var seat := _free_seat(prefer)
	if seat == 0:
		return 0
	var keys := seat
	if si.seat_of_keys(keys) != 0:
		keys = 0
		for candidate in SeatInput.KEY_SETS:
			if si.seat_of_keys(candidate) == 0:
				keys = candidate
				break
	if keys == 0:
		return 0
	si.assign(seat, SeatInput.Kind.KEYS, keys)
	return seat


## Play again from the results card. When the player has left (their
## controller went away at the results), whoever asks plays instead, as
## in the lobby: Score Attack at the same corner if it is free.
func _retry(source: int) -> void:
	var si := game.seat_input
	if game.rules.mode == MatchRules.Mode.SCORE_ATTACK and si.kind(game.solo_seat) == SeatInput.Kind.NONE:
		var seat := _player_for(source, game.solo_seat)
		if seat != 0:
			game.start_score_attack(seat)
		return
	if game.rules.mode != MatchRules.Mode.SCORE_ATTACK and si.humans() == 0 and _player_for(source) == 0:
		return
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
