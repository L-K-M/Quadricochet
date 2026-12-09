shader_type spatial;

// The mounted shell and its ribs are cast brass with hand-polished areas.
// Cabinet coordinates preserve the pattern across the static mesh batches.
varying vec3 cabinet_pos;
varying float up_normal;
float grain(vec3 cell) {
	cell = fract(cell * 0.1031);
	cell += dot(cell, cell.yzx + 33.33);
	return fract((cell.x + cell.y) * cell.z);
}
float casting(vec3 p) {
	vec3 i = floor(p), f = fract(p);
	f = f * f * (3.0 - 2.0 * f);
	return mix(mix(mix(grain(i), grain(i + vec3(1,0,0)), f.x),
		mix(grain(i + vec3(0,1,0)), grain(i + vec3(1,1,0)), f.x), f.y),
		mix(mix(grain(i + vec3(0,0,1)), grain(i + vec3(1,0,1)), f.x),
		mix(grain(i + vec3(0,1,1)), grain(i + vec3(1,1,1)), f.x), f.y), f.z);
}

void vertex() {
	cabinet_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	up_normal = (MODEL_NORMAL_MATRIX * NORMAL).y;
}

void fragment() {
	float mottling = casting(cabinet_pos * 73.0) * 0.68 + casting(cabinet_pos * 226.0) * 0.32;
	float oxide = smoothstep(0.52, 0.78, mottling);
	float rubbed = smoothstep(0.2, 0.64, up_normal) * (1.0 - oxide);
	vec3 alloy = mix(vec3(0.27, 0.138, 0.043), vec3(0.53, 0.36, 0.14), rubbed);
	ALBEDO = mix(alloy, vec3(0.038, 0.12, 0.098), oxide * 0.70);
	METALLIC = 0.91 - oxide * 0.33;
	ROUGHNESS = 0.26 + oxide * 0.29 + (1.0 - rubbed) * 0.08;
}
