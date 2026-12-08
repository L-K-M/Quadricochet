class_name Spinner
extends Node3D
## A spinner: a thin plate hung across a lane on a horizontal axle. A ball
## passing underneath flicks it round; it scores once per half turn while
## it spins down. The plate is light enough that its effect on the ball is
## ignored, so it has no collider; a sensor across the lane detects the
## pass.

signal turned(ball: Ball)

const PLATE_WIDTH := 0.044
const AXLE_HEIGHT := 0.034
## Spin given per m/s of ball speed through the gate, and its decay.
const SPIN_PER_SPEED := 22.0
const FRICTION := 5.5

var _plate: MeshInstance3D
var _angle := 0.0
var _rate := 0.0
var _half_turns := 0.0
var _last_ball: Ball = null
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
	_rate = maxf(_rate, speed * SPIN_PER_SPEED)
	_last_ball = ball


func _physics_process(delta: float) -> void:
	if _rate <= 0.0:
		return
	_angle += _rate * delta
	_half_turns += _rate * delta / PI
	while _half_turns >= 1.0:
		_half_turns -= 1.0
		if is_instance_valid(_last_ball):
			turned.emit(_last_ball)
	_rate = maxf(0.0, _rate - FRICTION * delta * (1.0 + _rate * 0.05))
	if _rate == 0.0:
		_angle = 0.0
		_half_turns = 0.0


func _process(_delta: float) -> void:
	_pose()


func _pose() -> void:
	# The plate hangs from the axle and swings about the across axis.
	_plate.transform = Transform3D(Basis(Vector3.RIGHT, _angle), Vector3(0, AXLE_HEIGHT, 0)) \
		* Transform3D(Basis.IDENTITY, Vector3(0, -0.013, 0))
