shader_type spatial;
#include "res://shaders/cabinet_rays.gdshaderinc"

// World-space centres and radii for one-bounce mirror rays and contact shading.
uniform vec4 live_balls[12];
uniform int ball_count = 0;
uniform sampler2D fixed_visibility : hint_default_white, filter_linear_mipmap, repeat_disable;
// Navy lacquered playfield with cream silkscreen pinstripes, after
// assets/source/concepts/concept-machine-v3.png. Drawn from world xz so the
// art stays sharp at any resolution and lines up with the table geometry.

uniform vec3 lacquer : source_color = vec3(0.055, 0.085, 0.165);
uniform vec3 lacquer_light : source_color = vec3(0.085, 0.12, 0.22);
uniform vec3 stripe : source_color = vec3(0.90, 0.83, 0.66);
// How strongly each printed ink channel shows through the tinted varnish.
uniform vec3 ink_tint = vec3(0.31, 0.36, 0.40);
uniform float half_width = 1.2;
uniform float half_depth = 0.675;
uniform float pocket_inset = 0.16;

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

// Antialiased line coverage for a signed distance `d` and half width `w`.
float line(float d, float w) {
	float aa = fwidth(d) * 0.75;
	return 1.0 - smoothstep(w - aa, w + aa, abs(d));
}

float ring(vec2 p, float r, float w) {
	return line(length(p) - r, w);
}

// Four-pointed star (astroid-like diamond) used on the axes.
float star(vec2 p, float size) {
	p = abs(p) / size;
	float d = pow(p.x, 0.5) + pow(p.y, 0.5) - 1.0;
	float aa = fwidth(d);
	return 1.0 - smoothstep(-aa, aa, d);
}

void vertex() {
	world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
}

void fragment() {
	vec2 p = world_pos.xz;
	vec2 a = abs(p);
	float lines = 0.0;

	// Centre rosette rings.
	lines = max(lines, ring(p, 0.215, 0.0018));
	lines = max(lines, ring(p, 0.232, 0.0012));
	lines = max(lines, ring(p, 0.36, 0.0018));

	// Axis lines from the rosette toward the cabinet midpoints, with stars.
	float on_x = line(p.y, 0.0014) * step(0.232, a.x) * step(a.x, half_width - 0.12);
	float on_z = line(p.x, 0.0014) * step(0.232, a.y) * step(a.y, half_depth - 0.12);
	lines = max(lines, max(on_x, on_z));
	lines = max(lines, star(vec2(a.x - 0.62, p.y), 0.045));
	lines = max(lines, star(vec2(p.x, a.y - 0.47), 0.04));

	// Quarter arcs sweeping around each corner pocket.
	vec2 corner = vec2(half_width, half_depth);
	vec2 q = a - corner;
	float rq = length(q);
	lines = max(lines, line(rq - 0.82, 0.0018) * step(0.0, -q.x) * step(0.0, -q.y));
	lines = max(lines, line(rq - 0.845, 0.0011) * step(0.0, -q.x) * step(0.0, -q.y));

	// Fine border inside the cabinet rails.
	float border = min(half_width - 0.035 - a.x, half_depth - 0.035 - a.y);
	lines = max(lines, line(border, 0.0012));

	// Lacquer: subtle cloudy depth and fine wear scratches.
	float cloud = noise(p * 6.0) * 0.6 + noise(p * 23.0) * 0.4;
	vec3 printed = ink_at(p);
	// The print sits beneath a blue-tinted varnish. Keep bright ink out
	// of the ball's highlight range at full-table scale.
	vec3 base = mix(lacquer, lacquer_light, cloud * 0.55) * 0.44
		+ printed * ink_tint;
	float scratch = smoothstep(0.985, 1.0, noise(vec2(p.x * 380.0, p.y * 9.0)));
	base += vec3(0.04) * scratch;
	// Cross-direction micro-scratches from decades of wiping the glass
	// and playfield down, fainter than the wear scratches.
	float wipe = smoothstep(0.987, 1.0, noise(vec2(p.x * 11.0, p.y * 330.0)));
	base += vec3(0.018) * wipe;
	// Dust and grime settle along the rails where the ball never reaches.
	float rail_dist = min(half_width - a.x, half_depth - a.y);
	float grime = 1.0 - smoothstep(0.006, 0.05, rail_dist);
	base *= 1.0 - 0.16 * grime * (1.0 - lines);
	// Ball traffic burnishes the open lanes to a slightly deeper shine.
	float traffic = smoothstep(0.5, 0.8, noise(p * 2.6 + 4.7));
	// Cream ink is slightly worn where the ball runs.
	float wear = 0.85 + 0.15 * noise(p * 40.0);

	ALBEDO = mix(base, stripe * wear, lines * 0.77);
	vec3 normal_world = normalize((INV_VIEW_MATRIX * vec4(NORMAL, 0.0)).xyz);
	vec3 ray = reflect(normalize(world_pos - CAMERA_POSITION_WORLD), normal_world);
	float nearest = 1e6;
	float contact = 1.0;
	vec3 mirror = vec3(0.0);
	for (int i = 0; i < ball_count; i++) {
		vec3 to_ball = live_balls[i].xyz - world_pos;
		float radius = live_balls[i].w;
		if (dot(to_ball, to_ball) > 0.16) { continue; }
		float along = dot(to_ball, ray);
		float perpendicular2 = dot(to_ball - ray * along, to_ball - ray * along);
		float discriminant = radius * radius - perpendicular2;
		float height = dot(to_ball, normal_world);
		if (height <= 0.0) { continue; }
		float spread = max(radius, height * 0.70);
		float radial2 = max(0.0, dot(to_ball, to_ball) - height * height);
		contact = min(contact, 1.0 - 0.52 * exp(-radial2 / (spread * spread))
			* clamp(radius / max(height, radius), 0.0, 1.0));
		if (discriminant <= 0.0) { continue; }
		float t = along - sqrt(discriminant);
		if (t <= 0.0 || t >= nearest) { continue; }
		nearest = t;
		vec3 hit = world_pos + ray * t;
		vec3 n = normalize(hit - live_balls[i].xyz);
		float edge = smoothstep(0.0, 0.22 * radius * radius, discriminant);
		mirror = reflected_cabinet(hit, reflect(ray, n)) * edge;
	}
	float visibility = texture(fixed_visibility, UV).r;
	AO = visibility;
	AO_LIGHT_AFFECT = 0.30;
	ALBEDO *= contact * mix(0.49, 1.0, visibility);
	EMISSION = mirror * 0.10;
	// Glossy, but the room is mirrored dimly so the lacquer stays navy.
	ROUGHNESS = mix(0.32, 0.5, lines) + scratch * 0.2 + wipe * 0.12
		+ grime * 0.18 - traffic * 0.07 * (1.0 - lines);
	SPECULAR = 0.25;
	CLEARCOAT = 0.4;
	CLEARCOAT_ROUGHNESS = 0.11 + 0.1 * cloud - traffic * 0.04 + grime * 0.1;
}
