shader_type spatial;
// Cream pop-bumper cap with a red starburst, as in the concept art.

uniform vec3 cream : source_color = vec3(0.93, 0.88, 0.76);
uniform vec3 burst : source_color = vec3(0.55, 0.055, 0.035);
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
	float aa = max(0.01, fwidth(r));
	float in_burst = smoothstep(0.27 - aa, 0.27 + aa, r)
		* (1.0 - smoothstep(ray_len - aa, ray_len + aa, r));
	float hub = 1.0 - step(0.16, r);
	float edge_band = smoothstep(0.94, 0.97, r);
	vec3 col = mix(cream, burst, max(in_burst, edge_band));
	col = mix(col, vec3(0.8), hub);
	float bevel = 1.0 - smoothstep(0.61, 1.0, r);
	ALBEDO = col * (0.58 + bevel * 0.42);
	// Fine concentric flutes in the clear outer lens catch the room lights.
	float rim = smoothstep(0.79, 1.0, r);
	ROUGHNESS = mix(0.25, 0.26 + 0.12 * cos(r * 120.0), rim);
	CLEARCOAT = 0.68;
	CLEARCOAT_ROUGHNESS = 0.14;
	// The lamp under the translucent cap shows through the cream.
	EMISSION = cream * glow * glow * (1.0 - in_burst) * 0.44;
	BACKLIGHT = vec3(0.4) * glow;
}
