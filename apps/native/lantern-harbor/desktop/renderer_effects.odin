package main

import "core:math"
import gl "vendor:OpenGL"

import px "pixora:src"

import harbor "../src"

LAYER_VERTEX :: `
out vec2 texCoord;
void main() {
	vec2 corner = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
	gl_Position = vec4(corner * 2.0 - 1.0, 0.0, 1.0);
	texCoord = corner;
}`

LAYER_FRAGMENT :: `
uniform sampler2D image;
uniform int operation;
uniform float opacity;
uniform float coefficients[20];
uniform vec2 stepSize;
in vec2 texCoord;
out vec4 color;

vec4 sampleLayer(vec2 uv) {
	if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec4(0.0);
	return texture(image, uv);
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
			+ (sampleLayer(texCoord - stepSize) + sampleLayer(texCoord + stepSize)) * 0.221461
			+ (sampleLayer(texCoord - stepSize * 2.0) + sampleLayer(texCoord + stepSize * 2.0)) * 0.153388;
	} else {
		color = p;
	}
}`

Surface :: struct {
	fbo, image, stencil: u32,
	size: [2]i32,
	parent_mask_depth: int,
}

Render_Effects :: struct {
	version, precision: cstring,
	program: u32,
	operation, opacity, coefficients, step_size: i32,
	surfaces: [dynamic]Surface,
	scratch: Surface,
	offset, size: [2]i32,
	depth, mask_depth: int,
	stencil_cleared: bool,
}

destroy_effects :: proc(e: ^Render_Effects) {
	for &surface in e.surfaces { destroy_surface(&surface) }
	delete(e.surfaces)
	destroy_surface(&e.scratch)

	if e.program != 0 { gl.DeleteProgram(e.program) }
}

destroy_surface :: proc(surface: ^Surface) {
	if surface.fbo == 0 { return }

	gl.DeleteFramebuffers(1, &surface.fbo)
	gl.DeleteTextures(1, &surface.image)

	if surface.stencil != 0 { gl.DeleteRenderbuffers(1, &surface.stencil) }
}

mask_test :: proc(depth: int) {
	if depth == 0 {
		gl.Disable(gl.STENCIL_TEST)

		return
	}

	gl.Enable(gl.STENCIL_TEST)
	gl.StencilFunc(gl.EQUAL if depth <= 255 else gl.NEVER, i32(min(depth, 255)), 255)
	gl.StencilOp(gl.KEEP, gl.KEEP, gl.KEEP)
}

draw_mask :: proc(r: ^Renderer, command: px.Draw_Command) {
	e := &r.effects

	if e.depth == 0 && !e.stencil_cleared {
		gl.Clear(gl.STENCIL_BUFFER_BIT)
		e.stencil_cleared = true
	}

	push := command.kind == .Mask_Push
	next_depth := e.mask_depth + (1 if push else -1)

	if max(e.mask_depth, next_depth) <= 255 {
		gl.Enable(gl.STENCIL_TEST)
		gl.StencilFunc(gl.EQUAL, i32(e.mask_depth), 255)
		gl.StencilOp(gl.KEEP, gl.KEEP, gl.INCR if push else gl.DECR)
		gl.ColorMask(false, false, false, false)
		gl.Uniform1i(r.mode, 0)
		draw_indices(command)
		gl.ColorMask(true, true, true, true)
	}

	e.mask_depth = next_depth
	mask_test(e.mask_depth)
}

bind_surface :: proc(surface: ^Surface, size: [2]i32, stencil: bool) {
	if surface.fbo == 0 {
		gl.GenFramebuffers(1, &surface.fbo)
		gl.GenTextures(1, &surface.image)

		if stencil { gl.GenRenderbuffers(1, &surface.stencil) }
	}

	gl.BindFramebuffer(gl.FRAMEBUFFER, surface.fbo)
	gl.Viewport(0, 0, size.x, size.y)

	if size == surface.size { return }

	surface.size = size
	gl.BindTexture(gl.TEXTURE_2D, surface.image)
	gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
	gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
	gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
	gl.TexParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
	gl.TexImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, size.x, size.y, 0, gl.RGBA, gl.UNSIGNED_BYTE, nil)
	gl.FramebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, surface.image, 0)

	if !stencil { return }

	gl.BindRenderbuffer(gl.RENDERBUFFER, surface.stencil)
	gl.RenderbufferStorage(gl.RENDERBUFFER, gl.DEPTH24_STENCIL8, size.x, size.y)
	gl.FramebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, surface.stencil)
}

begin_layer :: proc(r: ^Renderer) {
	e := &r.effects

	if e.depth == len(e.surfaces) { append(&e.surfaces, Surface{}) }

	target := &e.surfaces[e.depth]

	e.depth += 1
	target.parent_mask_depth = e.mask_depth
	e.mask_depth = 0
	mask_test(0)
	bind_surface(target, e.size, true)
	// Texture-free geometry must also avoid an attachment still bound as a sampler.
	gl.BindTexture(gl.TEXTURE_2D, 0)
	gl.ClearBufferfv(gl.COLOR, 0, raw_data([]f32{0, 0, 0, 0}))
	gl.Clear(gl.STENCIL_BUFFER_BIT)
}

use_layer_program :: proc(e: ^Render_Effects) -> bool {
	if e.program != 0 {
		gl.UseProgram(e.program)

		return true
	}

	e.program = link_program(e.version, e.precision, LAYER_VERTEX, LAYER_FRAGMENT)

	if e.program == 0 { return false }

	gl.UseProgram(e.program)
	gl.Uniform1i(gl.GetUniformLocation(e.program, "image"), 0)
	e.operation = gl.GetUniformLocation(e.program, "operation")
	e.opacity = gl.GetUniformLocation(e.program, "opacity")
	e.coefficients = gl.GetUniformLocation(e.program, "coefficients[0]")
	e.step_size = gl.GetUniformLocation(e.program, "stepSize")

	return true
}

layer_scissor :: proc(bounds: px.Rect, size, offset: [2]i32) {
	scale := px.Vec2{f32(size.x) / harbor.WIDTH, f32(size.y) / harbor.HEIGHT}
	lo, hi := bounds.origin * scale, (bounds.origin + bounds.size) * scale
	x0 := i32(math.floor(clamp(lo.x, 0, f32(size.x))))
	y0 := i32(math.floor(clamp(lo.y, 0, f32(size.y))))
	x1 := i32(math.ceil(clamp(hi.x, 0, f32(size.x))))
	y1 := i32(math.ceil(clamp(hi.y, 0, f32(size.y))))

	gl.Enable(gl.SCISSOR_TEST)
	gl.Scissor(offset.x + x0, offset.y + size.y - y1, x1 - x0, y1 - y0)
}

filter_pass :: proc(e: ^Render_Effects, source, target: ^Surface, bounds: px.Rect, operation: i32) {
	bind_surface(target, e.size, target.stencil != 0)
	gl.ClearBufferfv(gl.COLOR, 0, raw_data([]f32{0, 0, 0, 0}))
	layer_scissor(bounds, e.size, {})
	gl.BindTexture(gl.TEXTURE_2D, source.image)
	gl.Uniform1i(e.operation, operation)
	gl.DrawArrays(gl.TRIANGLES, 0, 3)
	gl.Disable(gl.SCISSOR_TEST)
}

filter_layer :: proc(e: ^Render_Effects, layer: ^px.Frame_Layer, source, target: ^Surface) -> ^Surface {
	input, output := source, target

	gl.Disable(gl.BLEND)
	for filter in layer.filters {
		switch value in filter {
		case nil:
			continue
		case px.Alpha_Filter:
			gl.Uniform1f(e.opacity, clamp(f32(value), 0, 1))
			filter_pass(e, input, output, layer.bounds, 1)
		case px.Color_Matrix:
			rows := value

			gl.Uniform1fv(e.coefficients, 20, &rows[0][0])
			filter_pass(e, input, output, layer.bounds, 2)
		case px.Blur_Filter:
			strength := f32(value)

			if !(strength > 0 && strength <= max(f32) / 4) { continue }

			gl.Uniform2f(e.step_size, strength / harbor.WIDTH, 0)
			filter_pass(e, input, output, layer.bounds, 3)
			gl.Uniform2f(e.step_size, 0, strength / harbor.HEIGHT)
			filter_pass(e, output, input, layer.bounds, 3)
			continue
		}
		input, output = output, input
	}
	gl.Enable(gl.BLEND)

	return input
}

end_layer :: proc(r: ^Renderer, layer: ^px.Frame_Layer) {
	e := &r.effects

	e.depth -= 1
	source := &e.surfaces[e.depth]
	render := layer.bounds.size.x > 0 && layer.bounds.size.y > 0 && use_layer_program(e)

	if render { source = filter_layer(e, layer, source, &e.scratch) }

	offset: [2]i32
	target: u32

	if e.depth == 0 {
		offset = e.offset
	} else {
		target = e.surfaces[e.depth - 1].fbo
	}

	gl.BindFramebuffer(gl.FRAMEBUFFER, target)
	gl.Viewport(offset.x, offset.y, e.size.x, e.size.y)
	e.mask_depth = e.surfaces[e.depth].parent_mask_depth
	mask_test(e.mask_depth)

	if !render { return }

	layer_scissor(layer.bounds, e.size, offset)
	gl.BlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	gl.Uniform1i(e.operation, 0)
	gl.BindTexture(gl.TEXTURE_2D, source.image)
	gl.DrawArrays(gl.TRIANGLES, 0, 3)
	gl.Disable(gl.SCISSOR_TEST)
	gl.UseProgram(r.program)
	set_blend(r, r.blend)
}
