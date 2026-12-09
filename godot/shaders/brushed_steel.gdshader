shader_type spatial;

// The long grain runs parallel to the rail. Project in cabinet space so
// joins and batched parts keep a consistent brushing direction.
uniform vec2 playfield_half;
varying vec2 cabinet;

void vertex() {
	cabinet = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xz;
}

float fibres(vec2 p) {
	vec2 cell = floor(p);
	vec2 f = smoothstep(vec2(0.0), vec2(1.0), fract(p));
	vec4 n = dot(cell, vec2(57.0, 11.0)) + vec4(0.0, 57.0, 11.0, 68.0);
	vec4 h = fract(sin(n) * 15731.74);
	return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y);
}

void fragment() {
	vec2 p = abs(cabinet);
	vec2 grain = p.y - playfield_half.y > p.x - playfield_half.x ? p : p.yx;
	float satin = fibres(grain * vec2(6.0, 350.0));
	float hairline = fibres(grain * vec2(3.0, 680.0));
	float finish = 0.65 * satin + 0.35 * hairline;
	ALBEDO = mix(vec3(0.28, 0.29, 0.31), vec3(0.58, 0.59, 0.6), finish);
	METALLIC = 0.94;
	ROUGHNESS = mix(0.24, 0.47, finish);
}
