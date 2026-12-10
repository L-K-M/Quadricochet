class_name SeatInput
extends RefCounted
## Maps physical devices to seats and reads each seat's three actions.
##
## A Steam Deck can have several controllers at once (its built-in pad plus
## any number of Bluetooth or USB pads), so every connected controller is a
## candidate seat. Godot device ids are connection handles, not identities:
## a seat keeps its device until that device disconnects.

signal human_count_changed

enum Kind { NONE, PAD, KEYS, COMPUTER }

## Trigger hysteresis (PLAN.md 6.1).
const TRIGGER_PRESS := 0.55
const TRIGGER_RELEASE := 0.40

## Keyboard sets per seat: [left, right, launch] physical keys.
const KEY_SETS := {
	1: [KEY_Q, KEY_W, KEY_E],
	2: [KEY_U, KEY_I, KEY_O],
	3: [KEY_J, KEY_K, KEY_L],
	4: [KEY_A, KEY_S, KEY_D],
}

## seat -> {"kind": Kind, "device": int}
var seats := {}
var _trigger_held := {}


func _init() -> void:
	for seat in TableGeometry.SEATS:
		seats[seat] = {"kind": Kind.NONE, "device": -1}


func kind(seat: int) -> Kind:
	return seats[seat]["kind"]


func assign(seat: int, p_kind: Kind, device := -1) -> void:
	var was_human := _is_human(kind(seat))
	seats[seat] = {"kind": p_kind, "device": device}
	if was_human != _is_human(p_kind):
		human_count_changed.emit()


func clear(seat: int) -> void:
	assign(seat, Kind.NONE)


func seat_of_pad(device: int) -> int:
	for seat in seats:
		if seats[seat]["kind"] == Kind.PAD and seats[seat]["device"] == device:
			return seat
	return 0


func seat_of_keys(key_seat: int) -> int:
	for seat in seats:
		if seats[seat]["kind"] == Kind.KEYS and seats[seat]["device"] == key_seat:
			return seat
	return 0


func first_free_seat() -> int:
	for seat in TableGeometry.SEATS:
		if seats[seat]["kind"] == Kind.NONE:
			return seat
	return 0


## Seats whose assigned pad is no longer connected.
func missing_seats() -> Array[int]:
	var connected := Input.get_connected_joypads()
	var out: Array[int] = []
	for seat in seats:
		if seats[seat]["kind"] == Kind.PAD and not connected.has(seats[seat]["device"]):
			out.append(seat)
	return out


func humans() -> int:
	var n := 0
	for seat in seats:
		if _is_human(kind(seat)):
			n += 1
	return n


func _is_human(p_kind: Kind) -> bool:
	return p_kind in [Kind.PAD, Kind.KEYS]


## {"left": bool, "right": bool, "launch": bool} for a human seat.
func actions(seat: int) -> Dictionary:
	var info: Dictionary = seats[seat]
	match info["kind"]:
		Kind.PAD:
			var d: int = info["device"]
			return {
				"left": Input.is_joy_button_pressed(d, JOY_BUTTON_LEFT_SHOULDER) or _trigger(d, JOY_AXIS_TRIGGER_LEFT),
				"right": Input.is_joy_button_pressed(d, JOY_BUTTON_RIGHT_SHOULDER) or _trigger(d, JOY_AXIS_TRIGGER_RIGHT),
				"launch": Input.is_joy_button_pressed(d, JOY_BUTTON_A),
			}
		Kind.KEYS:
			if not KEY_SETS.has(info["device"]):
				return {"left": false, "right": false, "launch": false}
			var keys: Array = KEY_SETS[info["device"]]
			return {
				"left": Input.is_physical_key_pressed(keys[0]),
				"right": Input.is_physical_key_pressed(keys[1]),
				"launch": Input.is_physical_key_pressed(keys[2]),
			}
	return {"left": false, "right": false, "launch": false}


func _trigger(device: int, axis: JoyAxis) -> bool:
	var key := "%d:%d" % [device, axis]
	var value := Input.get_joy_axis(device, axis)
	var held: bool = _trigger_held.get(key, false)
	held = value > TRIGGER_RELEASE if held else value > TRIGGER_PRESS
	_trigger_held[key] = held
	return held
