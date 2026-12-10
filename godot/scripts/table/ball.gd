class_name Ball
extends RigidBody3D
## A 27 mm steel ball. Continuous collision keeps fast shots from tunnelling
## through rails and flippers.

## A flipper pushed the ball hard enough to take attribution.
signal flipper_struck(flipper: Flipper)
## The ball has met `body`. Jolt reports speculative contacts, and fires
## body_entered for them, up to 2 cm before two bodies meet, so bumpers,
## slings and targets react to this instead. It is reported at the start of
## the tick after the physics step that resolved the impact.
signal touched(body: Node)

## Smallest contact impulse in N·s that counts as a flipper strike (PLAN.md
## 2.3): about a 0.1 m/s change of the ball's speed. A ball resting or
## rolling along a flipper stays far below it (about 0.0002 N·s per tick).
const STRIKE_IMPULSE := 0.008
## A contact counts as a touch when the surfaces are within TOUCH_GAP, or
## when the ball closes the gap within the step (a fast ball is never seen
## closer than one step's travel before it bounces). A touch ends once the
## surfaces are RELEASE_GAP apart or Jolt drops the contact.
const TOUCH_GAP := 0.0015
const RELEASE_GAP := 0.005

## Seat whose flipper last struck the ball with a scoring contact, or 0.
var controller := 0
var attack_eligible := false
var serial := 0
## A flipper the ball touches this tick (surfaces meeting, not a
## speculative contact), at any impulse; for cradle checks.
var flipper_contact: Flipper = null
## Instance ids of the bodies the ball is touching, and bodies it met
## during the last physics step, reported at the start of the next tick.
var _touching := {}
var _met: Array[Node] = []
## Extra balls (served after a lock) retire when they drain; base balls go
## back to the defending seat's shooter.
var extra := false


func _init(p_serial := 0, steel: Material = null) -> void:
	serial = p_serial
	name = "Ball%d" % serial
	mass = TableGeometry.BALL_MASS
	continuous_cd = true
	can_sleep = false
	contact_monitor = true
	max_contacts_reported = 8
	# Report touches before the game and devices run their tick.
	process_physics_priority = -1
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


## Report the strongest qualifying flipper contact of this tick; an exact
## tie goes to the lower seat number. Also note the bodies the ball has
## just met, for `touched`.
func _integrate_forces(state: PhysicsDirectBodyState3D) -> void:
	var best: Flipper = null
	var best_impulse := STRIKE_IMPULSE
	flipper_contact = null
	var centre := state.transform.origin
	var still := {}
	for i in state.get_contact_count():
		var other := state.get_contact_collider_object(i) as Node
		var point := state.get_contact_collider_position(i)
		var gap := centre.distance_to(point) - TableGeometry.BALL_RADIUS
		if other != null:
			var id := other.get_instance_id()
			var toward := (point - centre).normalized()
			var closing := (state.linear_velocity - state.get_contact_collider_velocity_at_position(i)).dot(toward)
			var meets := gap <= TOUCH_GAP or gap <= closing * state.step
			if meets and not _touching.has(id) and not still.has(id):
				_met.append(other)
				still[id] = true
			elif gap <= RELEASE_GAP and _touching.has(id):
				still[id] = true
		var f := other as Flipper
		if f == null:
			continue
		if gap <= TOUCH_GAP:
			flipper_contact = f
		var impulse := state.get_contact_impulse(i).length()
		if impulse > best_impulse or (best != null and impulse == best_impulse and f.seat < best.seat):
			best = f
			best_impulse = impulse
	_touching = still
	if best != null:
		flipper_struck.emit(best)


func _physics_process(_delta: float) -> void:
	if _met.is_empty():
		return
	var met := _met
	_met = []
	for body in met:
		if is_instance_valid(body):
			touched.emit(body)
