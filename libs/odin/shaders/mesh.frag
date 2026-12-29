uniform sampler2D image;
uniform int mode;
uniform bool premultiply;
in vec2 texCoord;
in vec4 tint;
out vec4 color;
void main() {
	color = tint;
	if (mode == 1) {
		color *= texture(image, texCoord);
	} else if (mode == 2) {
		color.a *= texture(image, texCoord).r;
	}
	if (premultiply) color.rgb *= color.a;
}
