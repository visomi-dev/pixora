layout(location = 0) in vec2 position;
layout(location = 1) in vec2 uv;
layout(location = 2) in vec4 color;
uniform vec2 projection;
out vec2 texCoord;
out vec4 tint;
void main() {
	gl_Position = vec4(position * projection + vec2(-1.0, 1.0), 0.0, 1.0);
	texCoord = uv;
	tint = color;
}
