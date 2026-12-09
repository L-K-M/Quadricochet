shader_type spatial;
#include "res://shaders/cabinet_rays.gdshaderinc"

varying vec3 surface;
varying vec3 normal_world;

void vertex() {
	surface = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	normal_world = MODEL_NORMAL_MATRIX * NORMAL;
}

void fragment() {
	vec3 ray = reflect(normalize(surface - CAMERA_POSITION_WORLD), normalize(normal_world));
	// The traced bounce supplies the mirror image. The PBR lobe adds real
	// cabinet bulbs and a softer image of the hardware from the local probe.
	EMISSION = reflected_cabinet(surface, ray) * vec3(0.84, 0.86, 0.89);
	ALBEDO = vec3(0.34, 0.35, 0.37);
	METALLIC = 1.0;
	ROUGHNESS = 0.075;
}
