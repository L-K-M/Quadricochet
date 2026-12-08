class_name Ball
extends RigidBody3D
## A 27 mm steel ball. Continuous collision keeps fast shots from tunnelling
## through rails and flippers.

## Seat whose flipper last struck the ball with a scoring contact, or 0.
var controller := 0
var attack_eligible := false
var serial := 0


func _init(p_serial := 0, steel: Material = null) -> void:
	serial = p_serial
	name = "Ball%d" % serial
	mass = TableGeometry.BALL_MASS
	continuous_cd = true
	can_sleep = false
	contact_monitor = true
	max_contacts_reported = 6
	physics_material_override = PhysicsMaterial.new()
	physics_material_override.friction = 0.2
	physics_material_override.bounce = 0.3
	var shape := SphereShape3D.new()
	shape.radius = TableGeometry.BALL_RADIUS
	var collider := CollisionShape3D.new()
	collider.shape = shape
	add_child(collider)
	var mesh := SphereMesh.new()
	mesh.radius = TableGeometry.BALL_RADIUS
	mesh.height = TableGeometry.BALL_RADIUS * 2.0
	mesh.radial_segments = 32
	mesh.rings = 16
	var view := MeshInstance3D.new()
	view.mesh = mesh
	view.material_override = steel if steel else MeshKit.material(Color(0.85, 0.85, 0.88), 1.0, 0.08)
	add_child(view)
