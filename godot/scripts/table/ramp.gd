class_name Ramp
extends StaticBody3D
## A clear plastic ramp: a trough with a floor and two side walls following
## a centreline. Heights are measured above the playfield, so the ramp rides
## the table's slope. Render and collision share one generated mesh.
##
## A shot counts as made when the ball passes the crest sensor and then the
## exit sensor within a few seconds, so a ball that rolls back out of the
## entrance, or one passing near the exit on the playfield, scores nothing.

signal made(ball: Ball)

const WALL_HEIGHT := 0.03
const MADE_WINDOW := 3.0

var width := 0.042
var _crest_seen := {}
var _crest_index := 0
## Simulation time, so the made-shot window follows the physics clock.
var _clock := 0.0


## `points` are world xz centreline points, `heights` the floor height above
## the playfield at each point. `crest_index` names the point that a made
## shot must pass.
func build(points: PackedVector2Array, heights: PackedFloat32Array, crest_index: int,
		plastic: Material, rail: Material) -> void:
	_crest_index = crest_index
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
		left.append(TableGeometry.surface_point(points[i] + side, heights[i]))
		right.append(TableGeometry.surface_point(points[i] - side, heights[i]))
	var faces := PackedVector3Array()
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var up := Vector3(0, WALL_HEIGHT, 0)
	for i in n - 1:
		# Floor.
		_quad(st, faces, left[i], right[i], right[i + 1], left[i + 1])
		# Side walls.
		_quad(st, faces, left[i], left[i + 1], left[i + 1] + up, left[i] + up)
		_quad(st, faces, right[i + 1], right[i], right[i] + up, right[i + 1] + up)
	var view := MeshInstance3D.new()
	view.mesh = st.commit()
	view.material_override = plastic
	view.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_ON
	add_child(view)
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(faces)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	add_child(collider)
	# Chrome edge rails along the top of both walls, as on the concept.
	for edge in [left, right]:
		for i in n - 1:
			_rod(edge[i] + up, edge[i + 1] + up, rail)
	# Sensors at the crest and the exit.
	_sensor(TableGeometry.surface_point(points[crest_index], heights[crest_index] + 0.015), true)
	_sensor(TableGeometry.surface_point(points[n - 2], heights[n - 2] + 0.015), false)


func _physics_process(delta: float) -> void:
	_clock += delta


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


func _sensor(at: Vector3, crest: bool) -> void:
	var area := Area3D.new()
	area.position = at
	var shape := SphereShape3D.new()
	shape.radius = width * 0.6
	var collider := CollisionShape3D.new()
	collider.shape = shape
	area.add_child(collider)
	area.monitoring = true
	area.monitorable = false
	add_child(area)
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
			made.emit(ball))
