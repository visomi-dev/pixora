package desktop

import "core:fmt"
import gl "vendor:OpenGL"

import px "pixora:src"

@(private)
VERTEX_SHADER :: #load("../shaders/mesh.vert", string)

@(private)
FRAGMENT_SHADER :: #load("../shaders/mesh.frag", string)

@(private)
Renderer :: struct {
	program, vao, vertices, indices: u32,
	mode, premultiply, projection: i32,
	blend: px.Blend_Mode,
	rgba: bool,
	effects: Render_Effects,
	textures: map[^px.Texture]Gpu_Texture,
}

@(private)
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

	r.effects.version = version
	r.effects.precision = "precision highp float;\n" if es else ""
	r.program = link_program(version, precision, cstring(VERTEX_SHADER), cstring(FRAGMENT_SHADER))

	if r.program == 0 { return false }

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
	r.projection = gl.GetUniformLocation(r.program, "projection")
	gl.Uniform1i(gl.GetUniformLocation(r.program, "image"), 0)
	r.mode = gl.GetUniformLocation(r.program, "mode")
	gl.ActiveTexture(gl.TEXTURE0)
	gl.Enable(gl.BLEND)
	r.premultiply = gl.GetUniformLocation(r.program, "premultiply")
	set_blend(r, .Normal)
	gl.PixelStorei(gl.UNPACK_ALIGNMENT, 1)

	return true
}

@(private)
link_program :: proc(version, precision, vertex_source, fragment_source: cstring) -> u32 {
	vertex := compile_shader(gl.VERTEX_SHADER, {version, "", vertex_source})

	if vertex == 0 { return 0 }

	defer gl.DeleteShader(vertex)

	fragment := compile_shader(gl.FRAGMENT_SHADER, {version, precision, fragment_source})

	if fragment == 0 { return 0 }

	defer gl.DeleteShader(fragment)

	program := gl.CreateProgram()

	gl.AttachShader(program, vertex)
	gl.AttachShader(program, fragment)
	gl.LinkProgram(program)
	gl.DetachShader(program, vertex)
	gl.DetachShader(program, fragment)
	linked: i32

	gl.GetProgramiv(program, gl.LINK_STATUS, &linked)

	if linked == 0 {
		log: [2048]byte
		length: i32

		gl.GetProgramInfoLog(program, len(log), &length, raw_data(log[:]))
		fmt.eprintf("Could not link the frame shaders: %s\n", log[:length])
		gl.DeleteProgram(program)

		return 0
	}

	return program
}

@(private)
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
		fmt.eprintf("Could not compile a frame shader: %s\n", log[:length])
		gl.DeleteShader(shader)

		return 0
	}

	return shader
}

@(private)
renderer_destroy :: proc(r: ^Renderer, context_current := true) {
	if context_current {
		gl.UseProgram(0)
		gl.DeleteBuffers(1, &r.indices)
		gl.DeleteBuffers(1, &r.vertices)
		gl.DeleteVertexArrays(1, &r.vao)

		if r.program != 0 { gl.DeleteProgram(r.program) }
	}

	destroy_effects(&r.effects, context_current)
	release_renderer_textures(r, context_current)
	r^ = {}
}

@(private)
renderer_draw :: proc(r: ^Renderer, render: px.App_Render, pixels: px.App_Pixel_Viewport) {
	offset, size := pixels.offset, pixels.size
	color := render.background
	frame := render.frame
	logical := px.Vec2(render.logical_size)

	r.effects.logical = logical
	gl.Uniform2f(r.projection, 2 / logical.x, -2 / logical.y)
	gl.ClearColor(f32((color >> 16) & 255) / 255, f32((color >> 8) & 255) / 255, f32(color & 255) / 255, 1)
	gl.Clear(gl.COLOR_BUFFER_BIT)
	gl.Viewport(offset.x, offset.y, size.x, size.y)
	gl.BufferData(gl.ARRAY_BUFFER, len(frame.vertices) * size_of(px.Vertex), raw_data(frame.vertices), gl.DYNAMIC_DRAW)
	gl.BufferData(gl.ELEMENT_ARRAY_BUFFER, len(frame.indices) * size_of(u32), raw_data(frame.indices), gl.DYNAMIC_DRAW)
	r.effects.offset, r.effects.size = offset, size
	r.effects.stencil_cleared = false
	for command in frame.commands {
		draw_command(r, frame, command)
	}
}

@(private)
draw_command :: proc(r: ^Renderer, frame: ^px.Frame, command: px.Draw_Command) {
	switch command.kind {
	case .Draw:
		rgba := command.texture != nil && command.texture.format != .Alpha

		if command.blend != r.blend || rgba != r.rgba {
			r.rgba = rgba
			set_blend(r, command.blend)
		}

		bind_texture(r, command.texture)
		draw_indices(command)
	case .Mask_Push, .Mask_Pop:
		draw_mask(r, command)
	case .Layer_Begin:
		begin_layer(r)
	case .Layer_End:
		end_layer(r, &frame.layers[command.first])
	}
}

@(private)
draw_indices :: proc(command: px.Draw_Command) {
	gl.DrawElements(gl.TRIANGLES, i32(command.count), gl.UNSIGNED_INT, rawptr(uintptr(command.first * size_of(u32))))
}

@(private)
set_blend :: proc(r: ^Renderer, mode: px.Blend_Mode) {
	r.blend = mode
	gl.Uniform1i(r.premultiply, i32(mode != .Normal))
	switch mode {
	case .Normal, .Inherit:
		source: u32 = gl.ONE if r.rgba else gl.SRC_ALPHA

		gl.BlendFuncSeparate(source, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	case .Add:
		gl.BlendFunc(gl.ONE, gl.ONE)
	case .Multiply:
		gl.BlendFuncSeparate(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	case .Screen:
		gl.BlendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_COLOR, gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	}
}

@(private)
bind_texture :: proc(r: ^Renderer, texture: ^px.Texture) {
	if texture == nil {
		gl.Uniform1i(r.mode, 0)

		return
	}

	rgba := texture.format != .Alpha

	gl.Uniform1i(r.mode, 1 if rgba else 2)
	entry, exists := r.textures[texture]

	if exists {
		gl.BindTexture(gl.TEXTURE_2D, entry.handle)

		if entry.revision == texture.revision { return }
	} else {
		entry.release = watch_texture(r, texture)
		gl.GenTextures(1, &entry.handle)
		gl.BindTexture(gl.TEXTURE_2D, entry.handle)
		gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
		gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
		gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
		gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
	}

	pixels := texture.pixels
	converted: []u8

	defer delete(converted)

	if texture.format == .Rgba {
		converted = make([]u8, len(pixels))
		px.premultiply_rgba(converted, pixels)
		pixels = converted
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
		raw_data(pixels),
	)
	entry.revision = texture.revision
	r.textures[texture] = entry
}
