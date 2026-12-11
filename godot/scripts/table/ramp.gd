class_name Ramp
extends StaticBody3D
## A clear plastic ramp: a trough with a floor and two side walls following
## a centreline. Heights are measured above the playfield, so the ramp rides
## the table's slope. Render and collision share one generated mesh.
##
## The bend and exit sensors drive the local RETURN effect. Only
## RampRoutes awards the feature, including shots through the hub.

signal made(ball: Ball)

## How the trough looks. Collision is the same for every style.
## CLEAR: clear plastic with chrome edge rails. SALVAGE_DOCK: clear, with
## the Midnight Salvage arch and beacon. WIRE: a steel wireform the ball
## rides on, open to view.
enum Style { CLEAR, SALVAGE_DOCK, WIRE }

const ToyArt = preload("res://scripts/table/_salvage_toy_art.gd")

const WALL_HEIGHT := 0.03
## The entry sits on a closed plinth up to where the floor stands this high
## off the board, and the plinth ends in a point under the floor. A ball
## that rolls under the raised part of the ramp from behind meets the point
## and glances out sideways, instead of wedging where the floor comes down
## to the board.
const PLINTH_CLEARANCE := 0.032
const PLINTH_STEP := 0.01
const MADE_WINDOW := 3.0
const SIGNAL_TIME := 1.35
const SIGNAL_TURNS := 3.0

var width := 0.042
var centreline := PackedVector2Array()
var heights := PackedFloat32Array()
## Per wall side (0 = left of travel, 1 = right) and segment i, the parts
## of the segment that were built, as (from, to) fractions along it.
var wall_spans: Array[Array] = [[], []]
var wall_points: Array[PackedVector2Array] = [PackedVector2Array(), PackedVector2Array()]
## Set before build().
var style := Style.CLEAR
## A corner ramp has a plinth and local switches. A raised track has neither.
var crest_index := -1
var _crest_seen := {}
## Simulation time, so the made-shot window follows the physics clock.
var _clock := 0.0
var _signal_age := SIGNAL_TIME
var _beacon: MeshInstance3D
var _beacon_material: StandardMaterial3D
var _beacon_origin := Vector3.ZERO
var _beacon_basis := Basis.IDENTITY
## The dock is batched into the table's static mesh after build; its own
## mesh is kept so tests can check its clearance.
var _dock_mesh: Mesh


## Lay out the centreline: `points` in world xz, `p_heights` the floor
## height above the playfield at each point. Troughs that open into each
## other are all traced before any is built.
func trace(points: PackedVector2Array, p_heights: PackedFloat32Array) -> void:
	centreline = points
	heights = p_heights


## Build the trough along the traced centreline. `open_into` lists troughs
## this one joins.
func build(plastic: Material, rail: Material, open_into: Array[Ramp] = []) -> void:
	var points := centreline
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.friction = 0.15
	physics_material_override.bounce = 0.2
	var n := points.size()
	var left: Array[Vector3] = []
	var right: Array[Vector3] = []
	for i in n:
		var prev := points[maxi(i - 1, 0)]
		var next := points[mini(i + 1, n - 1)]
		var dir := (next - prev).normalized()
		var side := Vector2(-dir.y, dir.x) * width * 0.5
		# Level across its width, so a trough running across the playfield's
		# fall line does not tilt with it. Curves are not banked either: the
		# crossfire tracks fall only a few millimetres, and a bank pressed a
		# slow ball against the inner wall hard enough to hold it there.
		var y := TableGeometry.surface_height(points[i].x, points[i].y) + heights[i]
		left.append(Vector3(points[i].x + side.x, y, points[i].y + side.y))
		right.append(Vector3(points[i].x - side.x, y, points[i].y - side.y))
		wall_points[0].append(points[i] + side)
		wall_points[1].append(points[i] - side)
	var faces := PackedVector3Array()
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var up := Vector3(0, WALL_HEIGHT, 0)
	for i in n - 1:
		# Floor.
		_quad(st, faces, left[i], right[i], right[i + 1], left[i + 1])
		# Cut the metal rails at exactly the same gaps as the colliders.
		for side in 2:
			var wall := wall_points[side]
			var edge := left if side == 0 else right
			var spans := _outside(open_into, wall[i], wall[i + 1])
			wall_spans[side].append(spans)
			for span in spans:
				var a := edge[i].lerp(edge[i + 1], span.x)
				var b := edge[i].lerp(edge[i + 1], span.y)
				if side == 0:
					_quad(st, faces, a, b, b + up, a + up)
				else:
					_quad(st, faces, b, a, a + up, b + up)
				_rod(a + up, b + up, rail)
				if style == Style.WIRE:
					_rod(a + up * 0.5, b + up * 0.5, rail)
	if crest_index >= 0:
		var plinth := SurfaceTool.new()
		plinth.begin(Mesh.PRIMITIVE_TRIANGLES)
		_build_plinth(plinth, faces)
		var plinth_view := MeshInstance3D.new()
		plinth_view.mesh = plinth.commit()
		plinth_view.material_override = rail if style == Style.WIRE else plastic
		add_child(plinth_view)
	var trough := st.commit()
	if style != Style.WIRE:
		var view := MeshInstance3D.new()
		view.mesh = trough
		view.material_override = plastic
		view.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
		add_child(view)
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(faces)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	add_child(collider)
	if style == Style.WIRE:
		_build_wireform(left, right, up, rail)
	elif style == Style.SALVAGE_DOCK:
		_build_salvage_dock(rail)
	if crest_index >= 0:
		_watch(sensor(crest_index), true)
		_watch(sensor(n - 2), false)


## Distance in xz from `p` to the centreline between points `from` and `to`
## (inclusive indices; -1 means the last point), the nearest segment, and
## how far inside that segment's walls `p` lies (negative outside).
func nearest(p: Vector2, from := 0, to := -1) -> Dictionary:
	var last := centreline.size() - 1 if to < 0 else to
	var best := INF
	var index := from
	var inside := -INF
	for i in range(from, last):
		var q := Geometry2D.get_closest_point_to_segment(p, centreline[i], centreline[i + 1])
		var d := p.distance_to(q)
		if d < best:
			best = d
			index = i
			inside = width * 0.5 - d
	return {"distance": best, "index": index, "inside": inside}


## True when `p` (xz) lies within the trough between those points, `margin`
## inside its walls.
func covers(p: Vector2, margin := 0.0, from := 0, to := -1) -> bool:
	return nearest(p, from, to)["inside"] > margin


## True for a ball riding this trough's floor between those points, as
## opposed to one rolling on the playfield underneath it.
##
## The route logic asks this for every ball every tick, so a ball resting
## on the playfield, as most are, is turned away before the segment search.
func carries(ball: Ball, from := 0, to := -1) -> bool:
	var p := ball.global_position
	var lift := p.y - TableGeometry.surface_height(p.x, p.z)
	if lift < TableGeometry.BALL_RADIUS + 0.006:
		return false
	var near := nearest(Vector2(p.x, p.z), from, to)
	if near["inside"] <= 0.0:
		return false
	var floor_h: float = heights[near["index"]]
	return lift > floor_h * 0.5 + TableGeometry.BALL_RADIUS * 0.5


## A ball sensor over centreline point `index`.
func sensor(index: int) -> Area3D:
	var area := Area3D.new()
	area.position = TableGeometry.surface_point(centreline[index], heights[index] + 0.015)
	var shape := SphereShape3D.new()
	shape.radius = width * 0.6
	var collider := CollisionShape3D.new()
	collider.shape = shape
	area.add_child(collider)
	area.monitoring = true
	area.monitorable = false
	add_child(area)
	return area


## The parts of the wall from `a` to `b` that lie outside every trough in
## `others`, as (from, to) fractions along it. Crossings are found by
## sampling and refined by bisection, so a wall ends where the other
## trough's wall runs rather than at the nearest segment end.
static func _outside(others: Array[Ramp], a: Vector2, b: Vector2) -> Array[Vector2]:
	var spans: Array[Vector2] = []
	if others.is_empty():
		spans.append(Vector2(0, 1))
		return spans
	const SAMPLES := 16
	var start := -1.0
	var was_out := false
	for k in SAMPLES + 1:
		var t := float(k) / float(SAMPLES)
		var out := not _inside(others, a.lerp(b, t))
		if out and not was_out:
			start = 0.0 if k == 0 else _edge(others, a, b, float(k - 1) / float(SAMPLES), t)
		elif was_out and not out:
			spans.append(Vector2(start, _edge(others, a, b, float(k - 1) / float(SAMPLES), t)))
		was_out = out
	if was_out:
		spans.append(Vector2(start, 1.0))
	return spans


static func _inside(others: Array[Ramp], p: Vector2) -> bool:
	for other in others:
		if other.covers(p, 0.002):
			return true
	return false


## The fraction between `lo` and `hi` where the wall crosses a trough edge.
static func _edge(others: Array[Ramp], a: Vector2, b: Vector2, lo: float, hi: float) -> float:
	var out_lo := not _inside(others, a.lerp(b, lo))
	for k in 12:
		var mid := (lo + hi) * 0.5
		if (not _inside(others, a.lerp(b, mid))) == out_lo:
			lo = mid
		else:
			hi = mid
	return (lo + hi) * 0.5


func _physics_process(delta: float) -> void:
	_clock += delta
	if _signal_age < SIGNAL_TIME:
		_signal_age = minf(SIGNAL_TIME, _signal_age + delta)
		_pose_beacon()


func reset() -> void:
	_crest_seen.clear()
	_clock = 0.0
	_signal_age = SIGNAL_TIME
	_pose_beacon()


## Side skirts from the board up to the floor edges, from the entrance to
## where the floor reaches PLINTH_CLEARANCE, closed behind by two walls
## meeting under the floor's centreline at 45 degrees.
func _build_plinth(st: SurfaceTool, faces: PackedVector3Array) -> void:
	var end := _distance_to_height(PLINTH_CLEARANCE)
	if end < 0.0:
		return
	var steps := maxi(1, ceili(end / PLINTH_STEP))
	var tops := [[], []]
	var bases := [[], []]
	for i in steps + 1:
		var sample := _path_sample(end * float(i) / float(steps))
		var tangent: Vector2 = sample[2]
		var side := Vector2(-tangent.y, tangent.x) * width * 0.5
		var top := TableGeometry.surface_point(sample[0], sample[1])
		for k in 2:
			var at: Vector2 = sample[0] + side * (1.0 if k == 0 else -1.0)
			tops[k].append(Vector3(at.x, top.y, at.y))
			bases[k].append(TableGeometry.surface_point(at, 0.0))
	for i in steps:
		_quad(st, faces, bases[0][i], bases[0][i + 1], tops[0][i + 1], tops[0][i])
		_quad(st, faces, bases[1][i + 1], bases[1][i], tops[1][i], tops[1][i + 1])
	var apex := _path_sample(end + width * 0.5)
	var apex_top := TableGeometry.surface_point(apex[0], apex[1])
	var apex_base := TableGeometry.surface_point(apex[0], 0.0)
	_quad(st, faces, bases[0][steps], apex_base, apex_top, tops[0][steps])
	_quad(st, faces, apex_base, bases[1][steps], tops[1][steps], apex_top)


## Distance along the centreline at which the floor first reaches `height`
## above the board, or -1 if it never does.
func _distance_to_height(height: float) -> float:
	var travelled := 0.0
	for i in centreline.size() - 1:
		var length := centreline[i].distance_to(centreline[i + 1])
		if heights[i + 1] >= height and heights[i] < height:
			return travelled + length * (height - heights[i]) / (heights[i + 1] - heights[i])
		travelled += length
	return -1.0


## A point, height and tangent `distance` metres along the centreline.
func _path_sample(distance: float) -> Array:
	var remaining := maxf(0.0, distance)
	for i in centreline.size() - 1:
		var a := centreline[i]
		var b := centreline[i + 1]
		var segment := b - a
		var length := segment.length()
		if length <= 0.0001:
			continue
		if remaining <= length or i == centreline.size() - 2:
			var t := clampf(remaining / length, 0.0, 1.0)
			return [a + segment * t, lerpf(heights[i], heights[i + 1], t), segment.normalized()]
		remaining -= length
	return [centreline[0], heights[0], Vector2.RIGHT]


func _path_frame(sample: Array) -> Transform3D:
	var p: Vector2 = sample[0]
	var tangent2: Vector2 = sample[2]
	var tangent := Vector3(tangent2.x, 0.0, tangent2.y).normalized()
	var side := Vector3(-tangent.z, 0.0, tangent.x)
	return Transform3D(Basis(side, Vector3.UP, -tangent),
		TableGeometry.surface_point(p, float(sample[1])))


func _frame_box(parts: Array, size: Vector3, frame: Transform3D, local: Vector3) -> void:
	parts.append(ToyArt.box_part(size, frame * local, frame.basis))


## The salvage dock is visual dressing only. The entrance arch and the
## beacon clamp to the trough's chrome rails, so nothing reaches down into
## the trough or onto the playfield beside it where balls roll. Collision
## and shot sensing are unchanged.
func _build_salvage_dock(rail: Material) -> void:
	var parts: Array = []
	var portal := _path_frame(_path_sample(0.034))
	_add_portal(parts, portal)
	var dock := _path_frame(_path_sample(0.064))
	_add_beacon_mast(parts, dock)
	var view := ToyArt.instance("SalvageDock", parts, rail)
	_dock_mesh = view.mesh
	add_child(view)
	_build_beacon()


## An arch over the entrance. Its posts sit on the wall rails, outside the
## trough, and the lintel clears a ball on the floor by more than 20 mm.
func _add_portal(parts: Array, frame: Transform3D) -> void:
	var post_x := width * 0.5 + 0.003
	for side: float in [-1.0, 1.0]:
		var x := side * post_x
		_frame_box(parts, Vector3(0.006, 0.020, 0.010), frame, Vector3(x, WALL_HEIGHT + 0.010, 0.0))
		_frame_box(parts, Vector3(0.010, 0.004, 0.013), frame, Vector3(x, WALL_HEIGHT + 0.012, 0.0))
	# One deep lintel, with broad ribs projecting from it. The opening stays
	# open; there are no slats or doors across the ball path.
	_frame_box(parts, Vector3(0.060, 0.007, 0.010), frame, Vector3(0.0, WALL_HEIGHT + 0.0235, 0.0))
	for x: float in [-0.020, -0.010, 0.0, 0.010, 0.020]:
		_frame_box(parts, Vector3(0.005, 0.009, 0.014), frame, Vector3(x, WALL_HEIGHT + 0.0235, 0.0))


func _add_beacon_mast(parts: Array, frame: Transform3D) -> void:
	# The beacon stands off the outer wall rail on a short arm, above the
	# playfield lane that runs beside the climb toward the upper flipper.
	var side := -1.0 if not TableGeometry.is_mirrored(TableGeometry.seat_at(frame.origin.x, frame.origin.z)) else 1.0
	var clamp_x := side * (width * 0.5 + 0.003)
	var mast_x := side * 0.034
	_frame_box(parts, Vector3(0.006, 0.006, 0.016), frame, Vector3(clamp_x, WALL_HEIGHT + 0.001, 0.0))
	_frame_box(parts, Vector3(0.010, 0.004, 0.008), frame, Vector3((clamp_x + mast_x) * 0.5, WALL_HEIGHT + 0.002, 0.0))
	parts.append(ToyArt.cylinder_part(0.0035, 0.020,
		frame * Vector3(mast_x, WALL_HEIGHT + 0.008, 0.0), Vector3.UP, 10))
	parts.append(ToyArt.cylinder_part(0.0055, 0.003,
		frame * Vector3(mast_x, 0.046, 0.0), Vector3.UP, 10))
	_beacon_origin = frame * Vector3(mast_x, 0.050, 0.0)
	_beacon_basis = frame.basis


## Two broad amber vanes around the mast. At rest they are stationary and
## almost dark; a complete ramp spins them for a short easing sweep.
func _build_beacon() -> void:
	var parts: Array = []
	parts.append(ToyArt.cylinder_part(0.0048, 0.004, Vector3.ZERO, Vector3.UP, 12, 0.0032))
	var vane := PackedVector2Array([
		Vector2(0.003, -0.004), Vector2(0.014, -0.006), Vector2(0.018, 0.0),
		Vector2(0.014, 0.006), Vector2(0.003, 0.004),
	])
	for angle: float in [0.0, PI]:
		parts.append(ToyArt.prism_part(vane, 0.0022, Vector3(0.0, 0.001, 0.0), Basis(Vector3.UP, angle)))
	_beacon_material = ToyArt.amber_material()
	_beacon = ToyArt.instance("AmberBeacon", parts, _beacon_material)
	_beacon.gi_mode = GeometryInstance3D.GI_MODE_DYNAMIC
	add_child(_beacon)
	_pose_beacon()


func _signal_made() -> void:
	_signal_age = 0.0
	_pose_beacon()


func _pose_beacon() -> void:
	if _beacon == null:
		return
	var q := clampf(_signal_age / SIGNAL_TIME, 0.0, 1.0)
	var sweep := 1.0 - pow(1.0 - q, 2.0)
	var angle := SIGNAL_TURNS * TAU * sweep
	_beacon.transform = Transform3D(_beacon_basis * Basis(Vector3.UP, angle), _beacon_origin)
	if q >= 1.0:
		_beacon_material.emission_energy_multiplier = 0.12
	else:
		var pulse := 0.75 + 0.25 * sin(q * TAU * 2.0)
		_beacon_material.emission_energy_multiplier = 0.12 + 3.2 * (1.0 - q) * pulse


## Two running wires under the ball, a side wire halfway up each wall and
## a hoop every few stations, like a formed steel habitrail.
func _build_wireform(left: Array[Vector3], right: Array[Vector3], up: Vector3, rail: Material) -> void:
	var n := left.size()
	for i in n - 1:
		for t: float in [0.3, 0.7]:
			_rod(left[i].lerp(right[i], t), left[i + 1].lerp(right[i + 1], t), rail)
	for i in range(0, n, 3):
		var a: Vector3 = left[i]
		var b: Vector3 = right[i]
		_rod(a, b, rail)
		for side in 2:
			# Keep the hoops out of the opening beside the flap.
			var segment := mini(i, n - 2)
			if wall_spans[side][segment] == [Vector2(0, 1)]:
				var foot := a if side == 0 else b
				_rod(foot, foot + up, rail)


func _quad(st: SurfaceTool, faces: PackedVector3Array, a: Vector3, b: Vector3, c: Vector3, d: Vector3) -> void:
	var normal := (b - a).cross(c - a).normalized()
	for v in [a, b, c, a, c, d]:
		st.set_normal(normal)
		st.set_uv(Vector2(v.x, v.z))
		st.add_vertex(v)
	faces.append_array([a, b, c, a, c, d])


func _rod(a: Vector3, b: Vector3, material: Material) -> void:
	var along := b - a
	var length := along.length()
	if length < 0.0005:
		return
	var y := along / length
	var x := y.cross(Vector3.UP).normalized()
	var mesh := CylinderMesh.new()
	mesh.top_radius = 0.0022
	mesh.bottom_radius = 0.0022
	mesh.height = length
	mesh.radial_segments = 8
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = Transform3D(Basis(x, y, x.cross(y)), (a + b) * 0.5)
	view.material_override = material
	add_child(view)


func _watch(area: Area3D, crest: bool) -> void:
	area.body_entered.connect(func(body: Node3D) -> void:
		if not body is Ball:
			return
		var ball: Ball = body
		var now := _clock
		if crest:
			# Forget balls that rolled back or drained since their crest.
			for seen: Variant in _crest_seen.keys():
				if not is_instance_valid(seen) or now - float(_crest_seen[seen]) >= MADE_WINDOW:
					_crest_seen.erase(seen)
			_crest_seen[ball] = now
		elif _crest_seen.has(ball) and now - float(_crest_seen[ball]) < MADE_WINDOW:
			_crest_seen.erase(ball)
			_signal_made()
			made.emit(ball))
