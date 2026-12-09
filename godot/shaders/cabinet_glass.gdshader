shader_type spatial;
render_mode unshaded, cull_back, shadows_disabled;
uniform sampler2D room_light : filter_linear_mipmap, repeat_enable;

varying vec3 surface;
void vertex() {
	surface = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec3 eye = normalize(CAMERA_POSITION_WORLD - surface);
	vec3 ray = reflect(-eye, vec3(0.0, 1.0, 0.0));
	vec2 uv = vec2(fract(atan(ray.x, -ray.z) / TAU + 1.0), acos(clamp(ray.y, -1.0, 1.0)) / PI);
	// Uncoated soda-lime glass reflects about four percent at normal
	// incidence. Bound direct window glare so a rolling ball stays visible.
	ALBEDO = min(textureLod(room_light, uv, 0.0).rgb, vec3(1.7));
	ALPHA = 0.04 + 0.96 * pow(1.0 - max(eye.y, 0.0), 5.0);
}
