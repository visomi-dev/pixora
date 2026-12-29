uniform sampler2D image;
uniform int mode;
uniform bool premultiply;
in vec2 texCoord;
in vec4 tint;
out vec4 color;
void main() {
	if (mode == 1) {
		vec4 texel = texture(image, texCoord);
		color = vec4(texel.rgb * tint.rgb * tint.a, texel.a * tint.a);
	} else {
		color = tint;
		if (mode == 2) color.a *= texture(image, texCoord).r;
		if (premultiply) color.rgb *= color.a;
	}
}
