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
## Envelope, in table coordinates: everything stays within 0.15 m of the
## vertical centre axis and between y = 0.195 m and the glass at 0.33 m,
## except an optional stem of radius 0.02 m standing on the centre dome
## from y = 0.165 m.

const ENVELOPE_RADIUS := 0.15
const ENVELOPE_FLOOR := 0.195
const STEM_RADIUS := 0.02
const STEM_FLOOR := 0.165
const GLASS_UNDERSIDE := 0.329


func build() -> void:
	pass


func set_progress(_stage: int, _elapsed_since_event: float) -> void:
	pass
