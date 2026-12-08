class_name Spinner
extends Node3D
## A spinner: a thin plate hung across a lane on a horizontal axle. A ball
## passing underneath flicks it round; it scores once per full turn while
## it spins down (PLAN.md 2.4). The plate is light enough that its effect
## on the ball is ignored, so it has no collider; a sensor across the lane
## detects the pass.
##
## The plate only ever turns one way, so back-and-forth jitter cannot farm
## turns. Each pass latches its ball's controller at contact time, and the
## turns that follow score for that driver even if the ball changes hands
## or drains while the plate coasts (PLAN.md 2.5).

signal turned(driver: int)

const PLATE_WIDTH := 0.044
const AXLE_HEIGHT := 0.034
## Spin given per m/s of ball speed through the gate, and its decay.
const SPIN_PER_SPEED := 22.0
const FRICTION := 5.5

var _plate: MeshInstance3D
var _angle := 0.0
var _rate := 0.0
var _travel := 0.0
var _driver := 0
var _across := Vector3.RIGHT


## `p` is the lane centre (world xz); `along` the lane direction.
func setup(p: Vector2, along: Vector2, metal: Material, plate: Material) -> void:
	var n := TableGeometry.surface_normal(p.x, p.y)
	var a := Vector3(along.x, 0.0, along.y)
	a = (a - n * a.dot(n)).normalized()
	_across = a.cross(n).normalized()
	transform = Transform3D(Basis(_across, n, -a), TableGeometry.surface_point(p))
	# Two wire posts carry the axle.
	for side: float in [-1.0, 1.0]:
		var post := MeshInstance3D.new()
		var m := CylinderMesh.new()
		m.top_radius = 0.0018
		m.bottom_radius = 0.0018
		m.height = AXLE_HEIGHT + 0.004
		m.radial_segments = 8
		post.mesh = m
		post.position = Vector3(side * (PLATE_WIDTH * 0.5 + 0.004), m.height * 0.5, 0)
		post.material_override = metal
		add_child(post)
	_plate = MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(PLATE_WIDTH, 0.026, 0.0015)
	_plate.mesh = box
	_plate.material_override = plate
	add_child(_plate)
	var sensor := Area3D.new()
	var shape := BoxShape3D.new()
	shape.size = Vector3(PLATE_WIDTH, AXLE_HEIGHT, 0.01)
	var collider := CollisionShape3D.new()
	collider.shape = shape
	collider.position.y = AXLE_HEIGHT * 0.5
	sensor.add_child(collider)
	sensor.monitorable = false
	add_child(sensor)
	sensor.body_entered.connect(_on_body)
	_pose()


func _on_body(body: Node3D) -> void:
	if not body is Ball:
		return
	var ball: Ball = body
	var speed := absf(ball.linear_velocity.dot(-global_transform.basis.z))
	if speed <= 0.0:
		return
	_rate = maxf(_rate, speed * SPIN_PER_SPEED)
	_driver = ball.controller


func _physics_process(delta: float) -> void:
	if _rate <= 0.0:
		return
	_angle += _rate * delta
	_travel += _rate * delta
	while _travel >= TAU:
		_travel -= TAU
		turned.emit(_driver)
	_rate = maxf(0.0, _rate - FRICTION * delta * (1.0 + _rate * 0.05))
	if _rate == 0.0:
		reset()


func reset() -> void:
	_angle = 0.0
	_rate = 0.0
	_travel = 0.0
	_driver = 0


func _process(_delta: float) -> void:
	_pose()


func _pose() -> void:
	# The plate hangs from the axle and swings about the across axis.
	_plate.transform = Transform3D(Basis(Vector3.RIGHT, _angle), Vector3(0, AXLE_HEIGHT, 0)) \
		* Transform3D(Basis.IDENTITY, Vector3(0, -0.013, 0))
