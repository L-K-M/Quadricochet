shader_type spatial;
// Cream pop-bumper cap with a red starburst, as in the concept art.

uniform vec3 cream : source_color = vec3(0.93, 0.88, 0.76);
uniform vec3 burst : source_color = vec3(0.72, 0.08, 0.07);
uniform float glow = 0.25;

varying vec3 local_pos;

void vertex() {
	local_pos = VERTEX;
}

void fragment() {
	vec2 p = local_pos.xz / 0.034;
	float r = length(p);
	float ang = atan(p.y, p.x);
	// Sixteen sharp rays between two radii.
	float rays = abs(fract(ang / (TAU / 16.0)) - 0.5) * 2.0;
	float ray_len = mix(0.42, 0.92, rays);
	float in_burst = step(0.28, r) * (1.0 - step(ray_len, r));
	float hub = 1.0 - step(0.16, r);
	float edge_band = smoothstep(0.94, 0.97, r);
	vec3 col = mix(cream, burst, max(in_burst, edge_band));
	col = mix(col, vec3(0.8), hub);
	ALBEDO = col;
	ROUGHNESS = 0.25;
	CLEARCOAT = 0.6;
	// The lamp under the translucent cap shows through the cream.
	EMISSION = cream * glow * (1.0 - in_burst) * 0.6;
	BACKLIGHT = vec3(0.4) * glow;
}
