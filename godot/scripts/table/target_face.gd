class_name TargetFace
extends StaticBody3D
## Forwards a ball contact on one target face to the bank that owns it
## (a DropTargetBank or a StandupBank), with the face's index.


func ball_hit(ball: Ball) -> void:
	get_meta("bank").target_hit(get_meta("index"), ball)
