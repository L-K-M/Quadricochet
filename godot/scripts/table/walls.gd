class_name Walls
extends RefCounted
## Static rails, posts and wall segments that stand on the playfield.

const DEFAULT_HEIGHT := 0.035


## A straight box wall from world xz point `a` to `b`, standing on the
## surface. Returns the body so callers can tag it.
static func segment(parent: Node3D, a: Vector2, b: Vector2, thickness: float,
		height: float, visual: Material, bounce := 0.45, friction := 0.2) -> StaticBody3D:
	var a3 := TableGeometry.surface_point(a)
	var b3 := TableGeometry.surface_point(b)
	var along := b3 - a3
	var length := along.length()
	if length < 0.0005:
		return null
	var x := along / length
	var n := TableGeometry.surface_normal((a.x + b.x) * 0.5, (a.y + b.y) * 0.5)
	var y := (n - x * n.dot(x)).normalized()
	var z := x.cross(y)
	var body := StaticBody3D.new()
	body.physics_material_override = PhysicsMaterial.new()
	body.physics_material_override.bounce = bounce
	body.physics_material_override.friction = friction
	var centre := (a3 + b3) * 0.5 + y * (height * 0.5 - 0.004)
	body.transform = Transform3D(Basis(x, y, z), centre)
	var box := BoxShape3D.new()
	# Overlap neighbouring segments slightly so polyline joints are sealed.
	box.size = Vector3(length + thickness * 0.5, height + 0.008, thickness)
	var collider := CollisionShape3D.new()
	collider.shape = box
	body.add_child(collider)
	if visual:
		var mesh := BoxMesh.new()
		mesh.size = box.size
		var view := MeshInstance3D.new()
		view.mesh = mesh
		view.material_override = visual
		body.add_child(view)
	parent.add_child(body)
	return body


static func polyline(parent: Node3D, points: PackedVector2Array, thickness: float,
		height: float, visual: Material, bounce := 0.45) -> Array:
	var bodies := []
	for i in points.size() - 1:
		var body := segment(parent, points[i], points[i + 1], thickness, height, visual, bounce)
		if body:
			bodies.append(body)
	return bodies


## A visual tube from `a` to `b` (world xz) at `lift` above the surface,
## like the red rubber sleeves on the concept's guide rails.
static func tube(parent: Node3D, a: Vector2, b: Vector2, radius: float, lift: float, material: Material) -> MeshInstance3D:
	var a3 := TableGeometry.surface_point(a, lift)
	var b3 := TableGeometry.surface_point(b, lift)
	var along := b3 - a3
	var length := along.length()
	if length < 0.0005:
		return null
	var y := along / length
	var x := y.cross(Vector3.UP).normalized()
	if x.length() < 0.5:
		x = Vector3.RIGHT
	var z := x.cross(y)
	var mesh := CapsuleMesh.new()
	mesh.radius = radius
	mesh.height = length + 2.0 * radius
	mesh.radial_segments = 12
	mesh.rings = 2
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.transform = Transform3D(Basis(x, y, z), (a3 + b3) * 0.5)
	view.material_override = material
	parent.add_child(view)
	return view


## A round post with a rubber ring, standing on the surface.
static func post(parent: Node3D, p: Vector2, radius: float, height: float,
		post_material: Material, ring_material: Material, bounce := 0.6) -> StaticBody3D:
	var base := TableGeometry.surface_point(p)
	var n := TableGeometry.surface_normal(p.x, p.y)
	var body := StaticBody3D.new()
	body.physics_material_override = PhysicsMaterial.new()
	body.physics_material_override.bounce = bounce
	body.physics_material_override.friction = 0.4
	body.transform = Transform3D(_upright(n), base)
	var shape := CylinderShape3D.new()
	shape.radius = radius
	shape.height = height
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position.y = height * 0.5
	body.add_child(collider)
	var stem := CylinderMesh.new()
	stem.top_radius = radius * 0.45
	stem.bottom_radius = radius * 0.5
	stem.height = height * 1.25
	var stem_view := MeshInstance3D.new()
	stem_view.mesh = stem
	stem_view.position.y = stem.height * 0.5
	stem_view.material_override = post_material
	body.add_child(stem_view)
	var ring := TorusMesh.new()
	ring.inner_radius = radius * 0.5
	ring.outer_radius = radius
	var ring_view := MeshInstance3D.new()
	ring_view.mesh = ring
	ring_view.position.y = height * 0.45
	ring_view.scale = Vector3(1, 2.2, 1)
	ring_view.material_override = ring_material
	body.add_child(ring_view)
	parent.add_child(body)
	return body


## A basis whose y axis is `n`, keeping x close to world x.
static func _upright(n: Vector3) -> Basis:
	var y := n.normalized()
	var x := (Vector3.RIGHT - y * y.x).normalized()
	var z := x.cross(y)
	return Basis(x, y, z)


static func upright(n: Vector3) -> Basis:
	return _upright(n)
