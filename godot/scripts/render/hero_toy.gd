class_name HeroToy
extends Node3D
## A table's centrepiece toy, hung under the protective glass over the
## centre rosette. It is visual only: no colliders, and nothing reaches into
## the ball envelope. Each table supplies its own.
##
## Add it as a child of the table root at identity, call build(), then call
## set_progress(stage, elapsed_since_event) whenever the stage or the
## animation clock changes. Stage 0 is dormant, 1 and 2 follow the first and
## second adventure beats, and 3 is the jackpot reveal. set_progress(0, 0.0)
## is the rematch reset: every moving part, lamp and transform must be
## deterministic for a given stage and time.
##
## Envelope, in table coordinates: under the glass pane at 0.335 m and
## within 0.2 m of the vertical centre axis. Over the centre dome, where no
## ball rolls, a toy may come down to the dome itself; elsewhere it must
## clear the top of a ball rolling on the board beneath it by 8 mm.

const ENVELOPE_RADIUS := 0.2
const BALL_CLEARANCE := 0.008
## The centre dome (Table._build_centre): a 0.05 m sphere sunk 0.02 m.
const DOME_RADIUS := 0.05
const DOME_SINK := 0.02
const GLASS_PANE := 0.335


## True when a point in table coordinates is somewhere a toy may draw.
## Points are single precision, so the limits allow a tenth of a millimetre.
static func allows(p: Vector3) -> bool:
	const E := 0.0001
	var r := Vector2(p.x, p.z).length()
	if p.y > GLASS_PANE + E or r > ENVELOPE_RADIUS + E:
		return false
	var dome := TableGeometry.surface_point(Vector2.ZERO, -DOME_SINK)
	# A ball touching the dome is centred this far from the axis.
	var over_dome := DOME_RADIUS + TableGeometry.BALL_RADIUS
	if r < over_dome:
		return p.y >= dome.y - E or p.distance_to(dome) <= DOME_RADIUS + E
	var ball_top := TableGeometry.surface_height(p.x, p.z) + 2.0 * TableGeometry.BALL_RADIUS
	return p.y >= ball_top + BALL_CLEARANCE - E


func build() -> void:
	pass


func set_progress(_stage: int, _elapsed_since_event: float) -> void:
	pass
