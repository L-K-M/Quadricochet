class_name TargetFace
extends StaticBody3D
## Forwards a ball contact on one drop target face to its bank.


func ball_hit(ball: Ball) -> void:
	var bank: DropTargetBank = get_meta("bank")
	bank.target_hit(get_meta("index"), ball)
