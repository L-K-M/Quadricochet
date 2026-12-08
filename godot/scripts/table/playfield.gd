class_name Playfield
extends StaticBody3D
## The rolling surface: one crowned sheet with four flat pocket collars.
## Render and collision share the same sampled grid.

const STEP := 0.02

var mesh_instance: MeshInstance3D


func _init(surface_material: Material = null) -> void:
	name = "Playfield"
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.friction = 0.25
	physics_material_override.bounce = 0.1
	var nx := int(round(2.0 * TableGeometry.HALF_WIDTH / STEP))
	var nz := int(round(2.0 * TableGeometry.HALF_DEPTH / STEP))
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var faces := PackedVector3Array()
	for iz in nz:
		for ix in nx:
			var quad := [
				_vertex(ix, iz, nx, nz),
				_vertex(ix + 1, iz, nx, nz),
				_vertex(ix + 1, iz + 1, nx, nz),
				_vertex(ix, iz + 1, nx, nz),
			]
			for k in [0, 1, 2, 0, 2, 3]:
				var v: Vector3 = quad[k]
				st.set_normal(TableGeometry.surface_normal(v.x, v.z))
				st.set_uv(Vector2(
					(v.x + TableGeometry.HALF_WIDTH) / (2.0 * TableGeometry.HALF_WIDTH),
					(v.z + TableGeometry.HALF_DEPTH) / (2.0 * TableGeometry.HALF_DEPTH)))
				st.add_vertex(v)
			# Collision faces wind clockwise seen from above (Godot's front).
			faces.append_array([quad[0], quad[1], quad[2], quad[0], quad[2], quad[3]])
	mesh_instance = MeshInstance3D.new()
	mesh_instance.name = "Surface"
	mesh_instance.mesh = st.commit()
	if surface_material:
		mesh_instance.material_override = surface_material
	add_child(mesh_instance)
	var shape := ConcavePolygonShape3D.new()
	shape.backface_collision = true
	shape.set_faces(faces)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	add_child(collider)


static func _vertex(ix: int, iz: int, nx: int, nz: int) -> Vector3:
	var x := -TableGeometry.HALF_WIDTH + 2.0 * TableGeometry.HALF_WIDTH * float(ix) / float(nx)
	var z := -TableGeometry.HALF_DEPTH + 2.0 * TableGeometry.HALF_DEPTH * float(iz) / float(nz)
	return Vector3(x, TableGeometry.surface_height(x, z), z)
