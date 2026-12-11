class_name Batcher
extends RefCounted
## Merges the table's static meshes into one mesh per material.
##
## The table is built from hundreds of small parts (posts, rails, bolts,
## rings, printed lines). Drawn one by one they cost about 1,450 draw calls
## a frame, which the Steam Deck's GPU should not have to pay. Parts that
## never move and whose material never changes are baked together; moving
## parts and lamps that change brightness keep their own instances.


## Merge every MeshInstance3D under `root` whose material is in `materials`
## and that does not sit under a moving body. Returns the number merged.
static func merge_static(root: Node3D, materials: Array) -> int:
	var groups := {}
	var merged := 0
	for node in _static_instances(root):
		var mi: MeshInstance3D = node
		var m := mi.material_override
		if m == null or not materials.has(m) or mi.mesh == null:
			continue
		_simplify(mi.mesh)
		# Primitives and generated meshes (ramps, without tangents) are
		# merged separately: SurfaceTool keeps the first mesh's vertex
		# format, and a mesh that does not match it is lost.
		var key := [m, mi.mesh is PrimitiveMesh]
		if not groups.has(key):
			groups[key] = []
		groups[key].append(mi)
	for key: Array in groups:
		var m: Material = key[0]
		var st := SurfaceTool.new()
		st.begin(Mesh.PRIMITIVE_TRIANGLES)
		var to_root := root.global_transform.affine_inverse()
		for mi: MeshInstance3D in groups[key]:
			var xf := to_root * _global(mi)
			for surface in mi.mesh.get_surface_count():
				st.append_from(mi.mesh, surface, xf)
			mi.get_parent().remove_child(mi)
			mi.free()
			merged += 1
		var batch := MeshInstance3D.new()
		batch.name = "Batch"
		batch.mesh = st.commit()
		batch.material_override = m
		root.add_child(batch)
	return merged


## Small parts never need the default 64-segment primitives.
static func _simplify(mesh: Mesh) -> void:
	if mesh is CylinderMesh:
		mesh.radial_segments = mini(mesh.radial_segments, 20)
		mesh.rings = 0
	elif mesh is TorusMesh:
		mesh.rings = mini(mesh.rings, 28)
		mesh.ring_segments = mini(mesh.ring_segments, 8)
	elif mesh is SphereMesh:
		mesh.radial_segments = mini(mesh.radial_segments, 24)
		mesh.rings = mini(mesh.rings, 12)


## Transform relative to the scene root, valid before the node is in the
## tree.
static func _global(node: Node3D) -> Transform3D:
	var xf := node.transform
	var p := node.get_parent()
	while p is Node3D:
		xf = (p as Node3D).transform * xf
		p = p.get_parent()
	return xf


## Nodes in this group move at run time; the batcher leaves their subtree
## alone. Devices with moving parts that are not one of the classes below
## add those parts to it.
const MOVING := &"moving"


static func _static_instances(root: Node) -> Array:
	var out := []
	for child in root.get_children():
		if child is Flipper or child is Plunger or child is DropTargetBank or child is Spinner or child is LaneGate \
				or child is Diverter or child is Ball or child.is_in_group(MOVING):
			continue
		if child is MeshInstance3D:
			out.append(child)
		out.append_array(_static_instances(child))
	return out
