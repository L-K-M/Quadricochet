shader_type sky;
// The room above the machine, only ever seen in reflections: a dark
// arcade ceiling carrying rows of bright strip lights. Chrome, steel and
// the balls mirror the tubes as long recognisable streaks, the way a real
// pinball machine reads the room it stands in.

uniform vec3 ceiling_color : source_color = vec3(0.23, 0.235, 0.25);
uniform vec3 strip_color : source_color = vec3(1.0, 0.95, 0.85);
uniform float strip_energy = 3.8;
uniform float ceiling_height = 2.6;
uniform vec3 floor_color : source_color = vec3(0.016, 0.015, 0.014);

// One fluorescent tube running along x: a bright core with soft edges,
// fading out a little before the end caps.
float tube(vec2 p, float zc, float half_len, float half_w) {
	float across = 1.0 - smoothstep(half_w * 0.45, half_w, abs(p.y - zc));
	float along = 1.0 - smoothstep(half_len * 0.88, half_len, abs(p.x));
	float caps = 1.0 - 0.3 * smoothstep(half_len * 0.6, half_len * 0.98, abs(p.x));
	return across * along * caps;
}

void sky() {
	if (EYEDIR.y > 0.002) {
		// Intersect the view direction with the virtual ceiling plane so
		// the tubes have a real shape and spacing in reflections.
		float t = ceiling_height / EYEDIR.y;
		vec2 p = EYEDIR.xz * t;
		// Dark ceiling, dimming farther from overhead.
		float dist = length(p);
		vec3 base = ceiling_color * (0.5 + 0.5 * exp(-dist * 0.3));
		// Broad bounce from the room beside the cabinet models a soft
		// second highlight on the curved ball between direct tube images.
		float bounce = smoothstep(0.12, 0.8, dot(EYEDIR, normalize(vec3(-0.8, 0.3, 0.5))));
		base += vec3(0.42, 0.45, 0.50) * bounce;
		// Three parallel rows of twin-tube strips.
		float s = 0.0;
		s = max(s, tube(p, -1.05, 2.3, 0.13));
		s = max(s, tube(p, -1.05 + 0.17, 2.3, 0.13));
		s = max(s, tube(p, 0.0, 2.3, 0.13));
		s = max(s, tube(p, 0.17, 2.3, 0.13));
		s = max(s, tube(p, 1.05, 2.3, 0.13));
		s = max(s, tube(p, 1.05 + 0.17, 2.3, 0.13));
		COLOR = base + strip_color * (s * strip_energy);
	} else {
		COLOR = floor_color;
	}
}
