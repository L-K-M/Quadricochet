class_name TableGeometry
extends RefCounted
## Canonical table geometry in SI units.
##
## World axes: x runs right, z runs toward the bottom of the screen, y is up.
##
## The table is two head-to-head machines side by side. A rounded ridge runs
## along x = 0 and the playfield falls at a real pinball pitch (6.5 degrees)
## toward both short ends. Each end holds two lower playfields, one per
## seat, separated by a pair of shooter lanes along z = 0. So every seat
## plays a real lower playfield with walls parallel to the fall line, faces
## the opponent at the far end of its row, and can send balls across the
## open centre into the other row.
##
## Corner hardware is authored once for seat 1 (top left) in pocket-local
## coordinates and reflected across x = 0 and z = 0 for the other seats.
## Reflection flips handedness, so for seats 2 and 4 the local +s side is
## the player's left (see `is_mirrored`).

const HALF_WIDTH := 1.2
const HALF_DEPTH := 0.675
## tan(6.5 deg).
const PITCH := 0.11394
const RIDGE_ROUNDING := 0.12

const BALL_RADIUS := 0.0135
const BALL_MASS := 0.08

## Shooter lanes run along the row divider at z = 0.
const LANE_WIDTH := 0.04
const DIVIDER_THICKNESS := 0.006
## Seat 1's row spans z in [-HALF_DEPTH, -LANE_OUTER]; the lane sits between
## the row and the divider.
const LANE_OUTER := LANE_WIDTH + DIVIDER_THICKNESS * 0.5
const ROW_CENTRE := -(HALF_DEPTH + LANE_OUTER) * 0.5
## Half width of the playfield strip; its walls are s = +-ROW_HALF.
const ROW_HALF := (HALF_DEPTH - LANE_OUTER) * 0.5
## Drain-mouth centre measured from the end wall along the fall line.
const POCKET_INSET := 0.13

## World reflection signs per seat: seat 1 top left, 2 top right,
## 3 bottom right, 4 bottom left (matches PLAN.md section 2.2).
const SEAT_SIGNS := {
	1: Vector2(1, 1),
	2: Vector2(-1, 1),
	3: Vector2(-1, -1),
	4: Vector2(1, -1),
}

const SEATS := [1, 2, 3, 4]


## |v| with the ridge rounded over RIDGE_ROUNDING.
static func _soft_abs(v: float) -> float:
	return sqrt(v * v + RIDGE_ROUNDING * RIDGE_ROUNDING) - RIDGE_ROUNDING


static func surface_height(x: float, _z: float) -> float:
	return PITCH * (HALF_WIDTH - _soft_abs(x))


static func surface_point(p: Vector2, lift := 0.0) -> Vector3:
	return Vector3(p.x, surface_height(p.x, p.y) + lift, p.y)


static func surface_normal(x: float, z: float) -> Vector3:
	const E := 0.001
	var dx := (surface_height(x + E, z) - surface_height(x - E, z)) / (2.0 * E)
	var dz := (surface_height(x, z + E) - surface_height(x, z - E)) / (2.0 * E)
	return Vector3(-dx, 1.0, -dz).normalized()


static func canonical_pocket_origin() -> Vector2:
	return Vector2(-HALF_WIDTH + POCKET_INSET, ROW_CENTRE)


## Seat 1 world xz to another seat's corner (reflection is its own inverse).
static func reflect(seat: int, p: Vector2) -> Vector2:
	var k: Vector2 = SEAT_SIGNS[seat]
	return Vector2(p.x * k.x, p.y * k.y)


## Pocket-local (u up the fall line, s across it; for seat 1 +s is the
## player's right, toward the shooter lane) to world xz.
static func local_to_world(seat: int, u: float, s: float) -> Vector2:
	return reflect(seat, canonical_pocket_origin() + Vector2(u, s))


static func local_point(seat: int, u: float, s: float, lift := 0.0) -> Vector3:
	return surface_point(local_to_world(seat, u, s), lift)


static func world_to_local(seat: int, p: Vector2) -> Vector2:
	return reflect(seat, p) - canonical_pocket_origin()


## Seats 2 and 4 are single reflections, which swap left and right.
static func is_mirrored(seat: int) -> bool:
	var k: Vector2 = SEAT_SIGNS[seat]
	return k.x * k.y < 0.0


static func pocket_origin(seat: int) -> Vector2:
	return local_to_world(seat, 0.0, 0.0)


## Uphill direction of a seat's playfield in world xz.
static func inward(seat: int) -> Vector2:
	return reflect(seat, Vector2(1, 0))


## Normal of a seat's playfield plane (the flipper hinge axis).
static func pocket_normal(seat: int) -> Vector3:
	var o := pocket_origin(seat)
	return surface_normal(o.x, o.y)


## The quadrant a point belongs to.
static func seat_at(x: float, z: float) -> int:
	if z < 0.0:
		return 1 if x < 0.0 else 2
	return 4 if x < 0.0 else 3
