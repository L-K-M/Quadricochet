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
## The first full turn uphill toggles the route once, until the rotor idles.
signal flicked

## Below this rate the plate counts as idle.
const IDLE_RATE := 0.2
const IDLE_TIME := 0.5

## Optional toy dressing a table hangs on the spinner. It is visual only.
enum Dressing { NONE, PROPELLER }

const ToyArt = preload("res://scripts/table/_salvage_toy_art.gd")

const PLATE_WIDTH := 0.044
const AXLE_HEIGHT := 0.034
## Spin given per m/s of ball speed through the gate, and its decay.
const SPIN_PER_SPEED := 22.0
const FRICTION := 5.5
const PROPELLER_RATIO := 0.42
const PROPELLER_CENTER := Vector3(0.044, 0.053, 0.0)

var _plate: MeshInstance3D
var _propeller: MeshInstance3D
var _angle := 0.0
var _propeller_angle := 0.0
var _rate := 0.0
var _travel := 0.0
var _driver := 0
var _uphill := false
var _armed := true
var _idle := 0.0
var _across := Vector3.RIGHT
var _art_side := 1.0
## Set before setup().
var dressing := Dressing.NONE


## `p` is the lane centre (world xz); `along` the lane direction.
func setup(p: Vector2, along: Vector2, metal: Material, plate: Material) -> void:
	var n := TableGeometry.surface_normal(p.x, p.y)
	var a := Vector3(along.x, 0.0, along.y)
	a = (a - n * a.dot(n)).normalized()
	_across = a.cross(n).normalized()
	transform = Transform3D(Basis(_across, n, -a), TableGeometry.surface_point(p))
	_art_side = -1.0 if TableGeometry.is_mirrored(TableGeometry.seat_at(p.x, p.y)) else 1.0
	_build_axle_posts(metal)
	if dressing == Dressing.PROPELLER:
		_build_salvage_frame(metal)
	_plate = MeshInstance3D.new()
	var box := BoxMesh.new()
	box.size = Vector3(PLATE_WIDTH, 0.026, 0.0015)
	_plate.mesh = box
	_plate.material_override = plate
	add_child(_plate)
	if dressing == Dressing.PROPELLER:
		_build_propeller()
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


## The wire posts carry the axle.
func _build_axle_posts(metal: Material) -> void:
	var posts: Array = []
	for side: float in [-1.0, 1.0]:
		var height := AXLE_HEIGHT + 0.004
		posts.append(ToyArt.cylinder_part(0.0018, height,
			Vector3(side * (PLATE_WIDTH * 0.5 + 0.004), height * 0.5, 0.0), Vector3.UP, 8))
	add_child(ToyArt.instance("AxlePosts", posts, metal))


## The axle runs on through the inner post into a compact right-angle drive
## for the brass marine propeller. The drive hangs above ball and flipper
## height, clear of the lane and the upper flipper's stroke.
func _build_salvage_frame(metal: Material) -> void:
	var parts: Array = []
	parts.append(ToyArt.cylinder_part(0.0025, 0.012, Vector3(0.032, AXLE_HEIGHT, 0.0), Vector3.RIGHT, 8))
	parts.append(ToyArt.box_part(Vector3(0.012, 0.012, 0.014), Vector3(PROPELLER_CENTER.x, AXLE_HEIGHT + 0.006, 0.0)))
	parts.append(ToyArt.cylinder_part(0.003, 0.006, Vector3(PROPELLER_CENTER.x, AXLE_HEIGHT + 0.015, 0.0), Vector3.UP, 10))
	var frame := ToyArt.instance("SalvageDriveFrame", parts, metal)
	frame.scale.x = _art_side
	add_child(frame)


## Three broad brass blades in a horizontal plane. Their silhouette is large
## enough to read from the fixed full-table camera. They turn clear of the
## spinning plate and above any rolling ball.
func _build_propeller() -> void:
	var parts: Array = []
	parts.append(ToyArt.cylinder_part(0.0026, 0.010, Vector3.ZERO, Vector3.UP, 10))
	parts.append(ToyArt.cylinder_part(0.0052, 0.004, Vector3(0.0, 0.0025, 0.0), Vector3.UP, 12, 0.0035))
	var blade := PackedVector2Array([
		Vector2(0.004, -0.0025), Vector2(0.0135, -0.006),
		Vector2(0.018, -0.001), Vector2(0.007, 0.0035),
	])
	for i in 3:
		parts.append(ToyArt.prism_part(blade, 0.0016, Vector3(0.0, 0.003, 0.0),
			Basis(Vector3.UP, TAU * float(i) / 3.0)))
	_propeller = ToyArt.instance("BrassPropeller", parts, ToyArt.brass_material())
	add_child(_propeller)


func _on_body(body: Node3D) -> void:
	if not body is Ball:
		return
	var ball: Ball = body
	var along := ball.linear_velocity.dot(-global_transform.basis.z)
	var speed := absf(along)
	if speed <= 0.0:
		return
	_rate = maxf(_rate, speed * SPIN_PER_SPEED)
	_driver = ball.controller
	_uphill = along > 0.0


func _physics_process(delta: float) -> void:
	_idle = _idle + delta if _rate < IDLE_RATE else 0.0
	if _idle >= IDLE_TIME:
		_armed = true
	if _rate <= 0.0:
		return
	_angle += _rate * delta
	_propeller_angle = fposmod(_propeller_angle + _rate * PROPELLER_RATIO * delta, TAU)
	_travel += _rate * delta
	while _travel >= TAU:
		_travel -= TAU
		turned.emit(_driver)
		# A downhill arrival also consumes the first turn. A rebound
		# through the still-spinning plate must not change the route.
		if _armed:
			_armed = false
			if _uphill:
				flicked.emit()
	_rate = maxf(0.0, _rate - FRICTION * delta * (1.0 + _rate * 0.05))
	if _rate == 0.0:
		_stop()


func reset() -> void:
	_stop()
	_uphill = false
	_armed = true
	_idle = 0.0


func _stop() -> void:
	_angle = 0.0
	_propeller_angle = 0.0
	_rate = 0.0
	_travel = 0.0
	_driver = 0


func _process(_delta: float) -> void:
	_pose()


func _pose() -> void:
	# The plate hangs from the axle and swings about the across axis.
	_plate.transform = Transform3D(Basis(Vector3.RIGHT, _angle), Vector3(0, AXLE_HEIGHT, 0)) \
		* Transform3D(Basis.IDENTITY, Vector3(0, -0.013, 0))
	if _propeller != null:
		_propeller.transform = Transform3D(Basis(Vector3.UP, _propeller_angle * _art_side),
			PROPELLER_CENTER * Vector3(_art_side, 1.0, 1.0))
