class_name Designs
extends RefCounted
## The tables the cabinet can be set up with, in selector order.


static func all() -> Array[TableDesign]:
	return [
		SalvageDesign.new(), JaguarDesign.new(), ColossusDesign.new(), ManorDesign.new(),
		ObservatoryDesign.new(), JaguarDesign.new(TableDesign.Layout.CENTRE),
		ExpressDesign.new(), ManorDesign.new(TableDesign.Layout.CENTRE),
	]


static func by_id(p_id: StringName) -> TableDesign:
	for design in all():
		if design.id() == p_id:
			return design
	return SalvageDesign.new()
