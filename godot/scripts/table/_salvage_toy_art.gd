extends RefCounted
## Private procedural mesh helpers for the spinner and ramp salvage toys.
## Parts using one material are baked into one ArrayMesh so a toy costs one
## draw call per moving rigid assembly instead of one per primitive.


static func mesh_from_parts(parts: Array) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for part: Array in parts:
		var mesh: Mesh = part[0]
		var xf: Transform3D = part[1]
		for surface in mesh.get_surface_count():
			st.append_from(mesh, surface, xf)
	return st.commit()


static func instance(node_name: String, parts: Array, material: Material) -> MeshInstance3D:
	var view := MeshInstance3D.new()
	view.name = node_name
	view.mesh = mesh_from_parts(parts)
	view.material_override = material
	return view


static func box_part(size: Vector3, center: Vector3, basis := Basis.IDENTITY) -> Array:
	var mesh := BoxMesh.new()
	mesh.size = size
	return [mesh, Transform3D(basis, center)]


static func cylinder_part(radius: float, height: float, center: Vector3,
		axis := Vector3.UP, segments := 10, top_radius := -1.0) -> Array:
	var mesh := CylinderMesh.new()
	mesh.bottom_radius = radius
	mesh.top_radius = top_radius if top_radius >= 0.0 else radius
	mesh.height = height
	mesh.radial_segments = segments
	return [mesh, Transform3D(basis_with_y(axis.normalized()), center)]


static func cylinder_between(a: Vector3, b: Vector3, radius: float, segments := 8) -> Array:
	var along := b - a
	return cylinder_part(radius, along.length(), (a + b) * 0.5, along, segments)


## A flat xz-outline prism centred on y = 0. Useful for readable overhead
## blades and paddles without importing art assets.
static func prism_part(outline: PackedVector2Array, thickness: float, center: Vector3,
		basis := Basis.IDENTITY) -> Array:
	var mesh := MeshKit.extrude(outline, thickness * 0.5, -thickness * 0.5)
	return [mesh, Transform3D(basis, center)]


## Orthonormal basis whose local Y axis follows `y`.
static func basis_with_y(y: Vector3) -> Basis:
	var reference := Vector3.RIGHT
	if absf(y.dot(reference)) > 0.9:
		reference = Vector3.FORWARD
	var x := y.cross(reference).normalized()
	return Basis(x, y, x.cross(y).normalized())


static func brass_material() -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.58, 0.34, 0.11)
	m.metallic = 1.0
	m.roughness = 0.27
	m.clearcoat_enabled = true
	m.clearcoat = 0.25
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m


static func amber_material() -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(0.72, 0.22, 0.015)
	m.emission_enabled = true
	m.emission = Color(1.0, 0.28, 0.01)
	m.emission_energy_multiplier = 0.12
	m.roughness = 0.16
	m.clearcoat_enabled = true
	m.clearcoat = 0.7
	m.cull_mode = BaseMaterial3D.CULL_DISABLED
	return m
