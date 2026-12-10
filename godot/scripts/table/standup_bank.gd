class_name StandupBank
extends Node3D
## A row of stationary standup targets. The first hit on a target lights
## its lamp and scores; lighting the whole row completes it, which flashes
## and goes dark. Hits on an already lit target score nothing, so a ball
## rattling against one cannot farm points.

signal target_lit(ball: Ball, index: int)
signal completed(ball: Ball)

const WIDTH := 0.026
const HEIGHT := 0.026
const THICK := 0.006
const FLASH := 0.8

var _lit: Array[bool] = []
var _lamps: Array[StandardMaterial3D] = []
var _flash := 0.0


## `points` are seat-local target centres; `facing` the seat-local
## direction the faces look.
func setup(table: Table, seat: int, points: Array, facing: Vector2, face: Material, lamp_color: Color) -> void:
	name = "Standups%d" % seat
	var palette := table.palette
	for i in points.size():
		var local: Vector2 = points[i]
		var p := table.L(seat, local.x, local.y)
		var n := TableGeometry.surface_normal(p.x, p.y)
		var toward := table.L(seat, local.x + facing.x, local.y + facing.y) - p
		var z := Vector3(toward.x, 0.0, toward.y)
		z = (z - n * z.dot(n)).normalized()
		var x := n.cross(z).normalized()
		var target := TargetFace.new()
		target.physics_material_override = PhysicsMaterial.new()
		target.physics_material_override.bounce = 0.35
		target.transform = Transform3D(Basis(x, n, z), TableGeometry.surface_point(p))
		var shape := BoxShape3D.new()
		shape.size = Vector3(WIDTH, HEIGHT, THICK)
		var collider := CollisionShape3D.new()
		collider.shape = shape
		collider.position.y = HEIGHT * 0.5 + 0.004
		target.add_child(collider)
		var view := MeshInstance3D.new()
		var mesh := BoxMesh.new()
		mesh.size = shape.size
		view.mesh = mesh
		view.position = collider.position
		view.material_override = face
		target.add_child(view)
		# Steel mounting post and base behind the face.
		var post := BoxMesh.new()
		post.size = Vector3(0.006, 0.012, 0.008)
		var post_view := MeshInstance3D.new()
		post_view.mesh = post
		post_view.position = Vector3(0.0, 0.006, -THICK)
		post_view.material_override = palette.steel
		target.add_child(post_view)
		target.set_meta("bank", self)
		target.set_meta("index", i)
		table.add_child(target)
		var lamp := palette.insert(lamp_color)
		var lamp_at := table.L(seat, local.x + facing.normalized().x * 0.03, local.y + facing.normalized().y * 0.03)
		var disc := CylinderMesh.new()
		disc.top_radius = 0.0075
		disc.bottom_radius = 0.0075
		disc.height = 0.0012
		table.add_mesh(disc, table.on_surface(lamp_at, 0.0004), lamp)
		table.halo(lamp_at, disc.top_radius)
		_lamps.append(lamp)
		_lit.append(false)
	_show()


func target_hit(index: int, ball: Ball) -> void:
	if _flash > 0.0 or _lit[index]:
		return
	_lit[index] = true
	target_lit.emit(ball, index)
	if not _lit.has(false):
		_flash = FLASH
		completed.emit(ball)
	_show()


func lit_count() -> int:
	return _lit.count(true)


func reset() -> void:
	for i in _lit.size():
		_lit[i] = false
	_flash = 0.0
	_show()


func _physics_process(delta: float) -> void:
	if _flash <= 0.0:
		return
	_flash = maxf(0.0, _flash - delta)
	if _flash == 0.0:
		for i in _lit.size():
			_lit[i] = false


func _process(_delta: float) -> void:
	_show()


func _show() -> void:
	var blink := _flash > 0.0 and int(_flash * 10.0) % 2 == 0
	for i in _lamps.size():
		var on := _lit[i] if _flash == 0.0 else blink
		_lamps[i].emission_energy_multiplier = 3.0 if on else 0.1
