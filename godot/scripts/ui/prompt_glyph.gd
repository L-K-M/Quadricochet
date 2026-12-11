class_name PromptGlyph
extends Control
## One button prompt, drawn in the shape of the control it names: the Steam
## Deck's round face buttons, its Menu and View buttons, a shoulder button,
## one side of the D-pad, or a keyboard key. Drawn rather than typeset
## because the bundled Latin fonts carry no arrows or button symbols, and
## a fallback font may be missing on the Deck.

enum Kind { FACE, MENU, VIEW, SHOULDER, DPAD_LEFT, DPAD_RIGHT, KEY, KEY_LEFT, KEY_RIGHT }

## Oswald's capital height, used to centre legends optically.
const CAP_HEIGHT := 0.81

var kind := Kind.FACE
var legend := ""
var font: Font
var body := Color.BLACK
var ink := Color.WHITE
var _height := 32.0


## A glyph `height` pixels tall: `p_body` fills the button and `p_ink`
## draws its legend.
static func make(p_kind: Kind, p_legend: String, p_font: Font, height: float,
		p_body: Color, p_ink: Color) -> PromptGlyph:
	var g := PromptGlyph.new()
	g.kind = p_kind
	g.legend = p_legend
	g.font = p_font
	g.body = p_body
	g.ink = p_ink
	g._height = height
	g.mouse_filter = Control.MOUSE_FILTER_IGNORE
	g.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	g.custom_minimum_size = Vector2(g._width(), height)
	return g


## Key legends such as "Enter" are mixed case, so a 34 px key sets them
## at 21 px (a 12 px x-height); shoulder legends keep 13 px capitals.
func _legend_size() -> int:
	match kind:
		Kind.FACE:
			return roundi(_height * 0.6)
		Kind.SHOULDER:
			return roundi(_height * 0.54)
	return roundi(_height * 0.62)


func _width() -> float:
	var h := _height
	match kind:
		Kind.MENU, Kind.VIEW:
			return roundf(h * 1.4)
		Kind.SHOULDER, Kind.KEY:
			var text := font.get_string_size(legend, HORIZONTAL_ALIGNMENT_LEFT, -1, _legend_size()).x
			return roundf(maxf(h * (1.5 if kind == Kind.SHOULDER else 1.0), text + h * 0.6))
	return h


func _draw() -> void:
	var h := _height
	var w := size.x
	var rect := Rect2(Vector2.ZERO, Vector2(w, h))
	var centre := rect.get_center()
	match kind:
		Kind.FACE:
			draw_circle(centre, h * 0.5, body, true, -1.0, true)
			_draw_legend(centre)
		Kind.MENU:
			_draw_box(rect, h * 0.5, h * 0.5)
			var half := h * 0.24
			for row: int in [-1, 0, 1]:
				var y: float = centre.y + row * h * 0.17
				draw_line(Vector2(centre.x - half, y), Vector2(centre.x + half, y), ink, h * 0.09, true)
		Kind.VIEW:
			_draw_box(rect, h * 0.5, h * 0.5)
			var side := h * 0.32
			var back := Rect2(centre - Vector2(side * 0.75, side * 0.75), Vector2(side, side))
			var front := Rect2(back.position + Vector2(side * 0.5, side * 0.5), Vector2(side, side))
			draw_rect(back, ink, false, h * 0.07, true)
			draw_rect(front, body, true)
			draw_rect(front, ink, false, h * 0.07, true)
		Kind.SHOULDER:
			_draw_box(rect, h * 0.45, h * 0.14)
			_draw_legend(centre)
		Kind.KEY:
			_draw_box(rect, h * 0.18, h * 0.18)
			_draw_legend(centre)
		Kind.KEY_LEFT, Kind.KEY_RIGHT:
			_draw_box(rect, h * 0.18, h * 0.18)
			_draw_arrow(centre, h * 0.2, -1.0 if kind == Kind.KEY_LEFT else 1.0)
		Kind.DPAD_LEFT, Kind.DPAD_RIGHT:
			# The cross, with the pressed arm marked by an arrow.
			# A faint cross with the pressed arm solid and its arrow in the
			# legend colour, so the direction reads at prompt size.
			var arm := h * 0.4
			var faint := Color(body, 0.3)
			draw_rect(Rect2(centre.x - h * 0.5, centre.y - arm * 0.5, h, arm), faint)
			draw_rect(Rect2(centre.x - arm * 0.5, centre.y - h * 0.5, arm, h), faint)
			var side := -1.0 if kind == Kind.DPAD_LEFT else 1.0
			var pressed := Rect2(centre.x - arm * 0.5 if side > 0.0 else centre.x - h * 0.5,
				centre.y - arm * 0.5, h * 0.5 + arm * 0.5, arm)
			draw_rect(pressed, body)
			_draw_arrow(Vector2(centre.x + side * h * 0.25, centre.y), h * 0.18, side)


func _draw_box(rect: Rect2, top_radius: float, bottom_radius: float) -> void:
	var box := StyleBoxFlat.new()
	box.bg_color = body
	box.corner_radius_top_left = int(top_radius)
	box.corner_radius_top_right = int(top_radius)
	box.corner_radius_bottom_left = int(bottom_radius)
	box.corner_radius_bottom_right = int(bottom_radius)
	box.anti_aliasing = true
	draw_style_box(box, rect)


func _draw_legend(centre: Vector2) -> void:
	var fs := _legend_size()
	var width := font.get_string_size(legend, HORIZONTAL_ALIGNMENT_LEFT, -1, fs).x
	var baseline := centre + Vector2(-width * 0.5, fs * CAP_HEIGHT * 0.5)
	draw_string(font, baseline, legend, HORIZONTAL_ALIGNMENT_LEFT, -1, fs, ink)


## A filled triangle pointing along `direction` (-1 left, 1 right).
func _draw_arrow(centre: Vector2, half: float, direction: float) -> void:
	draw_colored_polygon(PackedVector2Array([
		centre + Vector2(direction * half, 0.0),
		centre + Vector2(-direction * half * 0.8, -half),
		centre + Vector2(-direction * half * 0.8, half),
	]), ink)
