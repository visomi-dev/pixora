uniform sampler2D image;
uniform int operation;
uniform float opacity;
uniform float coefficients[20];
uniform vec2 stepSize;
uniform vec4 blurBounds;
in vec2 texCoord;
out vec4 color;

vec4 sampleLayer(vec2 uv) {
	if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
	return texture(image, uv);
}

vec4 sampleBlur(vec2 uv) {
	return texture(image, clamp(uv, blurBounds.xy, blurBounds.zw));
}

vec4 transformColor(vec4 p) {
	vec4 straight = vec4(p.a > 0.0 ? p.rgb / p.a : vec3(0.0), p.a);
	vec4 result;
	for (int row = 0; row < 4; ++row) {
		int i = row * 5;
		vec4 weights = vec4(coefficients[i], coefficients[i + 1], coefficients[i + 2], coefficients[i + 3]);
		result[row] = dot(straight, weights) + coefficients[i + 4];
	}
	return vec4(result.rgb * result.a, result.a);
}

void main() {
	vec4 p = sampleLayer(texCoord);
	if (operation == 1) {
		color = p * opacity;
	} else if (operation == 2) {
		color = transformColor(p);
	} else if (operation == 3) {
		color = p * 0.250301
			+ (sampleBlur(texCoord - stepSize) + sampleBlur(texCoord + stepSize)) * 0.221461
			+ (sampleBlur(texCoord - stepSize * 2.0) + sampleBlur(texCoord + stepSize * 2.0)) * 0.153388;
	} else {
		color = p;
	}
}
