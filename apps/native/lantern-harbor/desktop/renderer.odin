package main

import "core:fmt"
import gl "vendor:OpenGL"

import px "pixora:src"

import harbor "../src"

VERTEX_SHADER :: `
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
}`

FRAGMENT_SHADER :: `
uniform sampler2D image;
uniform int mode;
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
}`

Gpu_Texture :: struct {
	handle, revision: u32,
}

Renderer :: struct {
	program, vao, vertices, indices: u32,
	mode: i32,
	textures: map[^px.Texture]Gpu_Texture,
}

renderer_init :: proc(r: ^Renderer, get_proc: gl.Set_Proc_Address_Type, es: bool) -> bool {
	version: cstring = "#version 330 core\n"
	precision: cstring = ""

	if es {
		gl.load_gles_up_to(3, 0, get_proc)
		version = "#version 300 es\n"
		precision = "precision mediump float;\n"
	} else {
		gl.load_up_to(3, 3, get_proc)
	}

	vertex := compile_shader(gl.VERTEX_SHADER, {version, "", VERTEX_SHADER})

	if vertex == 0 { return false }

	defer gl.DeleteShader(vertex)
	fragment := compile_shader(gl.FRAGMENT_SHADER, {version, precision, FRAGMENT_SHADER})

	if fragment == 0 { return false }

	defer gl.DeleteShader(fragment)

	r.program = gl.CreateProgram()
	gl.AttachShader(r.program, vertex)
	gl.AttachShader(r.program, fragment)
	gl.LinkProgram(r.program)
	gl.DetachShader(r.program, vertex)
	gl.DetachShader(r.program, fragment)
	linked: i32

	gl.GetProgramiv(r.program, gl.LINK_STATUS, &linked)

	if linked == 0 {
		log: [2048]byte
		length: i32

		gl.GetProgramInfoLog(r.program, len(log), &length, raw_data(log[:]))
		fmt.eprintf("Could not link the patrol shaders: %s\n", log[:length])

		return false
	}

	gl.GenVertexArrays(1, &r.vao)
	gl.BindVertexArray(r.vao)
	gl.GenBuffers(1, &r.vertices)
	gl.GenBuffers(1, &r.indices)
	gl.BindBuffer(gl.ARRAY_BUFFER, r.vertices)
	gl.BindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.indices)
	stride := i32(size_of(px.Vertex))

	gl.EnableVertexAttribArray(0)
	gl.VertexAttribPointer(0, 2, gl.FLOAT, false, stride, offset_of(px.Vertex, position))
	gl.EnableVertexAttribArray(1)
	gl.VertexAttribPointer(1, 2, gl.FLOAT, false, stride, offset_of(px.Vertex, uv))
	gl.EnableVertexAttribArray(2)
	gl.VertexAttribPointer(2, 4, gl.FLOAT, false, stride, offset_of(px.Vertex, color))

	gl.UseProgram(r.program)
	gl.Uniform2f(gl.GetUniformLocation(r.program, "projection"), 2.0 / harbor.WIDTH, -2.0 / harbor.HEIGHT)
	gl.Uniform1i(gl.GetUniformLocation(r.program, "image"), 0)
	r.mode = gl.GetUniformLocation(r.program, "mode")
	gl.ActiveTexture(gl.TEXTURE0)
	gl.Enable(gl.BLEND)
	gl.BlendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)
	gl.PixelStorei(gl.UNPACK_ALIGNMENT, 1)
	gl.ClearColor(7.0 / 255, 15.0 / 255, 28.0 / 255, 1)

	return true
}

compile_shader :: proc(kind: u32, source: [3]cstring) -> u32 {
	shader := gl.CreateShader(kind)
	parts := source

	gl.ShaderSource(shader, len(parts), raw_data(parts[:]), nil)
	gl.CompileShader(shader)
	compiled: i32

	gl.GetShaderiv(shader, gl.COMPILE_STATUS, &compiled)

	if compiled == 0 {
		log: [2048]byte
		length: i32

		gl.GetShaderInfoLog(shader, len(log), &length, raw_data(log[:]))
		fmt.eprintf("Could not compile a patrol shader: %s\n", log[:length])
		gl.DeleteShader(shader)

		return 0
	}

	return shader
}

renderer_destroy :: proc(r: ^Renderer) {
	gl.UseProgram(0)
	for _, &texture in r.textures { gl.DeleteTextures(1, &texture.handle) }
	delete(r.textures)
	gl.DeleteBuffers(1, &r.indices)
	gl.DeleteBuffers(1, &r.vertices)
	gl.DeleteVertexArrays(1, &r.vao)

	if r.program != 0 { gl.DeleteProgram(r.program) }
}

renderer_draw :: proc(r: ^Renderer, frame: ^px.Frame, offset, size: [2]i32) {
	gl.Clear(gl.COLOR_BUFFER_BIT)
	gl.Viewport(offset.x, offset.y, size.x, size.y)
	gl.BufferData(gl.ARRAY_BUFFER, len(frame.vertices) * size_of(px.Vertex), raw_data(frame.vertices), gl.DYNAMIC_DRAW)
	gl.BufferData(gl.ELEMENT_ARRAY_BUFFER, len(frame.indices) * size_of(u32), raw_data(frame.indices), gl.DYNAMIC_DRAW)
	for command in frame.commands {
		bind_texture(r, command.texture)
		gl.DrawElements(gl.TRIANGLES, i32(command.count), gl.UNSIGNED_INT, rawptr(uintptr(command.first * size_of(u32))))
	}
}

bind_texture :: proc(r: ^Renderer, texture: ^px.Texture) {
	if texture == nil {
		gl.Uniform1i(r.mode, 0)

		return
	}

	rgba := texture.format == .Rgba

	gl.Uniform1i(r.mode, 1 if rgba else 2)
	entry, exists := r.textures[texture]

	if exists {
		gl.BindTexture(gl.TEXTURE_2D, entry.handle)

		if entry.revision == texture.revision { return }
	} else {
		gl.GenTextures(1, &entry.handle)
		gl.BindTexture(gl.TEXTURE_2D, entry.handle)
		gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
		gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
		gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
		gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
	}

	gl.TexImage2D(
		gl.TEXTURE_2D,
		0,
		gl.RGBA8 if rgba else gl.R8,
		i32(texture.width),
		i32(texture.height),
		0,
		gl.RGBA if rgba else gl.RED,
		gl.UNSIGNED_BYTE,
		raw_data(texture.pixels),
	)
	entry.revision = texture.revision
	r.textures[texture] = entry
}
