class_name MeshKit
extends RefCounted
## Small mesh helpers shared by the table builders.


## Extrude a closed, counter-clockwise (seen from +y) outline from y = 0 to
## y = height. Returns a mesh with a top cap and side walls; the underside is
## never visible from the overhead camera.
static func extrude(outline: PackedVector2Array, height: float, bottom := 0.0) -> ArrayMesh:
	var st := SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var n := outline.size()
	var centre := Vector2.ZERO
	for p in outline:
		centre += p
	centre /= float(n)
	# Top cap as a fan (outlines here are convex or star-shaped from centre).
	var c3 := Vector3(centre.x, height, centre.y)
	for i in n:
		var a := outline[i]
		var b := outline[(i + 1) % n]
		_tri(st, c3, Vector3(a.x, height, a.y), Vector3(b.x, height, b.y), Vector3.UP,
			[Vector2(0.5, 0.5), Vector2(0.5, 0.5) + (a - centre) * 4.0, Vector2(0.5, 0.5) + (b - centre) * 4.0])
	# Sides, facing away from the centre.
	for i in n:
		var a := outline[i]
		var b := outline[(i + 1) % n]
		var edge := b - a
		var normal := Vector3(edge.y, 0.0, -edge.x).normalized()
		var mid := (a + b) * 0.5 - centre
		if normal.x * mid.x + normal.z * mid.y < 0.0:
			normal = -normal
		var a0 := Vector3(a.x, bottom, a.y)
		var b0 := Vector3(b.x, bottom, b.y)
		var a1 := Vector3(a.x, height, a.y)
		var b1 := Vector3(b.x, height, b.y)
		var uv := func(v: Vector3) -> Vector2: return Vector2(v.x + v.z, v.y) * 8.0
		_tri(st, a0, b1, b0, normal, [uv.call(a0), uv.call(b1), uv.call(b0)])
		_tri(st, a0, a1, b1, normal, [uv.call(a0), uv.call(a1), uv.call(b1)])
	return st.commit()


## Add a triangle wound so its front face points along `normal`. Godot
## treats clockwise triangles (seen from the front) as front faces.
static func _tri(st: SurfaceTool, a: Vector3, b: Vector3, c: Vector3, normal: Vector3, uvs: Array) -> void:
	var verts := [a, b, c]
	var tex := uvs.duplicate()
	if (b - a).cross(c - a).dot(normal) > 0.0:
		verts = [a, c, b]
		tex = [uvs[0], uvs[2], uvs[1]]
	for i in 3:
		st.set_normal(normal)
		st.set_uv(tex[i])
		st.add_vertex(verts[i])


## Convex collision points for an extruded outline.
static func extrude_points(outline: PackedVector2Array, height: float, bottom := 0.0) -> PackedVector3Array:
	var pts := PackedVector3Array()
	for p in outline:
		pts.append(Vector3(p.x, bottom, p.y))
		pts.append(Vector3(p.x, height, p.y))
	return pts


## Outline of a tapered stadium: a circle of radius r0 at the origin joined
## to a circle of radius r1 at (length, 0). Counter-clockwise seen from +y.
static func tapered_stadium(length: float, r0: float, r1: float, segments := 16) -> PackedVector2Array:
	var pts := PackedVector2Array()
	for i in segments:
		var t := TAU * float(i) / float(segments)
		pts.append(Vector2(cos(t), sin(t)) * r0)
		pts.append(Vector2(length, 0.0) + Vector2(cos(t), sin(t)) * r1)
	return hull(pts)


## Convex hull without the repeated closing point.
static func hull(pts: PackedVector2Array) -> PackedVector2Array:
	var h := Geometry2D.convex_hull(pts)
	if h.size() > 1 and h[0] == h[h.size() - 1]:
		h.remove_at(h.size() - 1)
	return h


static func circle(radius: float, segments := 24) -> PackedVector2Array:
	var pts := PackedVector2Array()
	for i in segments:
		var t := TAU * float(i) / float(segments)
		pts.append(Vector2(cos(t), sin(t)) * radius)
	return _ccw(pts)


## Ensure counter-clockwise order as seen from +y looking down. In xz with
## z toward the viewer's bottom, that is a negative signed area in (x, z).
static func _ccw(pts: PackedVector2Array) -> PackedVector2Array:
	var area := 0.0
	for i in pts.size():
		var a := pts[i]
		var b := pts[(i + 1) % pts.size()]
		area += a.x * b.y - b.x * a.y
	if area > 0.0:
		pts.reverse()
	return pts


static func material(color: Color, metallic := 0.0, roughness := 0.5) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = color
	m.metallic = metallic
	m.roughness = roughness
	return m
