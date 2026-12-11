class_name LaneGate
extends RigidBody3D
## One-way gate at the mouth of a shooter lane, so only the served ball is
## ever in the channel (PLAN.md 2.6). A light flap hangs from an axle across
## the lane. A launched ball lifts it and passes underneath; gravity drops it
## again. A stop bar above ball height on the lane side keeps it from
## swinging the other way, so a ball coming back down meets a closed flap.
## The axle crosses the lane at a slant, so such a ball rolls along the flap
## and off its inner end into the field instead of resting against it.

const AXLE_HEIGHT := 0.044
const FLAP_DROP := 0.040
const THICKNESS := 0.003
const SWING := deg_to_rad(85.0)
## Gap left at each end of the flap. The axle's ends sit on the lane walls;
## a flap reaching into them would rub and stick part open.
const END_GAP := 0.005


## `inner` and `outer` are the axle's ends on the surface; `back` points
## down the lane, toward the plunger.
func setup(inner: Vector3, outer: Vector3, normal: Vector3, back: Vector3, metal: Material) -> void:
	var y := normal.normalized()
	var axle := outer - inner
	axle -= y * axle.dot(y)
	var length := axle.length()
	var x := axle / length
	var z := x.cross(y).normalized()
	if z.dot(back) < 0.0:
		z = -z
		x = y.cross(z)
	var centre := (inner + outer) * 0.5 + y * AXLE_HEIGHT
	global_transform = Transform3D(Basis(x, y, z), centre)
	mass = 0.01
	continuous_cd = true
	can_sleep = false
	angular_damp = 4.0
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.friction = 0.1
	physics_material_override.bounce = 0.1
	var flap := BoxShape3D.new()
	flap.size = Vector3(length - 2.0 * END_GAP, FLAP_DROP, THICKNESS)
	var collider := CollisionShape3D.new()
	collider.shape = flap
	collider.position = Vector3(0.0, -FLAP_DROP * 0.5, 0.0)
	add_child(collider)
	_view(flap.size, collider.position, metal, self)

	# Stop bar on the plunger side, above the ball, against the flap's top.
	var stop := StaticBody3D.new()
	get_parent().add_child(stop)
	stop.global_transform = global_transform
	var bar := BoxShape3D.new()
	bar.size = Vector3(length, 0.004, 0.003)
	var bar_collider := CollisionShape3D.new()
	bar_collider.shape = bar
	bar_collider.position = Vector3(0.0, -0.005, THICKNESS * 0.5 + 0.0017)
	stop.add_child(bar_collider)
	_view(bar.size, bar_collider.position, metal, stop)

	var joint := HingeJoint3D.new()
	get_parent().add_child(joint)
	# The hinge turns about the joint's local Z, here the axle.
	joint.global_transform = Transform3D(Basis(y, x.cross(y), x), centre)
	joint.node_a = joint.get_path_to(self)
	joint.set_flag(HingeJoint3D.FLAG_USE_LIMIT, true)
	joint.set_param(HingeJoint3D.PARAM_LIMIT_LOWER, -SWING)
	joint.set_param(HingeJoint3D.PARAM_LIMIT_UPPER, SWING)


func _view(size: Vector3, at: Vector3, metal: Material, parent: Node3D) -> void:
	var mesh := BoxMesh.new()
	mesh.size = size
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.position = at
	view.material_override = metal
	parent.add_child(view)
