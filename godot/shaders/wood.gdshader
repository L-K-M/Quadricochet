shader_type spatial;
// Dark stained cabinet wood under a satin lacquer. Procedural grain and
// pores drawn from world position, so the pattern survives the static
// batching merge and stays continuous along each cabinet rail.

uniform vec3 wood_dark : source_color = vec3(0.064, 0.031, 0.020);
uniform vec3 wood_light : source_color = vec3(0.27, 0.14, 0.07);

varying vec3 world_pos;

float hash(vec2 p) {
	p = fract(p * vec2(123.34, 456.21));
	p += dot(p, p + 45.32);
	return fract(p.x * p.y);
}

float noise(vec2 p) {
	vec2 i = floor(p);
	vec2 f = fract(p);
	vec2 u = f * f * (3.0 - 2.0 * f);
	return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x),
		mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	// Grain runs along the rails: the long cabinet sides run along x, the
	// short sides along z. The machine is centred on the origin, so the
	// short-side rails are the fragments out past |x| = 1.19 inboard of
	// the corners.
	float zrail = step(1.19, abs(world_pos.x)) * step(abs(world_pos.z), 0.66);
	float along = mix(world_pos.x, world_pos.z, zrail);
	float across = mix(world_pos.z, world_pos.x, zrail) + world_pos.y;
	across += 0.006 * sin(along * 13.0 + 1.8 * sin(along * 4.0));

	// Long fibrous streaks: slow variation along the grain, fast across it.
	float streak = noise(vec2(along * 4.0, across * 130.0));
	float fine = noise(vec2(along * 11.0 + 31.7, across * 260.0));
	// Broad light-and-dark figure in the veneer.
	float figure = noise(vec2(along * 1.6 + 7.3, across * 9.0));
	float tone = clamp(figure * 0.55 + streak * 0.3 + fine * 0.15, 0.0, 1.0);
	vec3 col = mix(wood_dark, wood_light, tone);
	// Open pores read as short dark ticks in the grain.
	float pore = smoothstep(0.72, 0.95, fine) * 0.35;
	col *= 1.0 - pore;

	// Restrained wear: a few rubbed patches where the stain lightens and
	// the lacquer loses its shine.
	float rub = noise(vec2(along * 1.9 + 13.1, across * 4.0));
	rub = smoothstep(0.62, 0.9, rub);
	col = mix(col, col * 1.25 + vec3(0.03, 0.015, 0.0), rub * 0.5);

	ALBEDO = col;
	ROUGHNESS = 0.42 + pore * 0.2 + rub * 0.18;
	SPECULAR = 0.4;
	CLEARCOAT = 0.16;
	CLEARCOAT_ROUGHNESS = 0.16 + rub * 0.25;
}
