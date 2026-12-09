// Equirectangular radiance in linear light. The same orientation lights the
// metal fittings and appears through the low-iron cover glass.
uniform sampler2D room_light : filter_linear_mipmap, repeat_enable;
uniform sampler2D printed_ink : source_color, filter_linear_mipmap_anisotropic, repeat_disable;
uniform vec2 board_half = vec2(1.2, 0.675);
uniform float board_pitch = 0.11394;
uniform float ridge_radius = 0.12;

vec3 room_radiance(vec3 ray) {
	vec2 uv = vec2(fract(atan(ray.x, -ray.z) / TAU + 1.0), acos(clamp(ray.y, -1.0, 1.0)) / PI);
	// A polished 27 mm ball subtends only a few pixels on the Deck.
	// Prefilter small workshop details while retaining broad window highlights.
	return textureLod(room_light, uv, 2.0).rgb;
}

vec3 ink_at(vec2 point) {
	return texture(printed_ink, 0.5 + point / (2.0 * board_half)).rgb;
}

// Intersect a secondary ray with the rounded, pitched plywood. Newton
// refinement uses the slope of the same crown that generates the mesh.
vec3 reflected_cabinet(vec3 origin, vec3 ray) {
	vec3 light = room_radiance(ray);
	if (ray.y < -0.02) {
		float t = 0.0;
		for (int i = 0; i < 4; i++) {
			vec3 p = origin + ray * t;
			float radius = sqrt(p.x * p.x + ridge_radius * ridge_radius);
			float height = board_pitch * (board_half.x + ridge_radius - radius);
			float slope = ray.y + board_pitch * p.x * ray.x / radius;
			if (slope >= -0.001) { break; }
			t += (height - p.y) / slope;
		}
		vec2 p = origin.xz + ray.xz * t;
		if (t > 0.0 && all(lessThan(abs(p), board_half))) {
			light = textureLod(printed_ink, 0.5 + p / (2.0 * board_half), 2.0).rgb * 0.32 + vec3(0.012, 0.016, 0.018);
		}
	}
	return light;
}
