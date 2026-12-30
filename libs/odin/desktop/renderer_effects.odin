package desktop

import "core:math"
import gl "vendor:OpenGL"

import px "pixora:src"

@(private)
LAYER_VERTEX :: #load("../shaders/layer.vert", string)

@(private)
LAYER_FRAGMENT :: #load("../shaders/layer.frag", string)

@(private)
Surface :: struct {
	fbo, image, stencil: u32,
	size: [2]i32,
	parent_mask_depth: int,
}

@(private)
Render_Effects :: struct {
	version, precision: cstring,
	program: u32,
	operation, opacity, coefficients, step_size, blur_bounds: i32,
	surfaces: [dynamic]Surface,
	scratch: Surface,
	offset, size: [2]i32,
	logical: px.Vec2,
	depth, mask_depth: int,
	stencil_cleared: bool,
}

@(private)
destroy_effects :: proc(e: ^Render_Effects, context_current: bool) {
	if context_current {
		for &surface in e.surfaces { destroy_surface(&surface) }
		destroy_surface(&e.scratch)

		if e.program != 0 { gl.DeleteProgram(e.program) }
	}

	delete(e.surfaces)
}

@(private)
destroy_surface :: proc(surface: ^Surface) {
	if surface.fbo == 0 { return }

	gl.DeleteFramebuffers(1, &surface.fbo)
	gl.DeleteTextures(1, &surface.image)

	if surface.stencil != 0 { gl.DeleteRenderbuffers(1, &surface.stencil) }
}

@(private)
mask_test :: proc(depth: int) {
	if depth == 0 {
		gl.Disable(gl.STENCIL_TEST)

		return
	}

	gl.Enable(gl.STENCIL_TEST)
	gl.StencilFunc(gl.EQUAL if depth <= 255 else gl.NEVER, i32(min(depth, 255)), 255)
	gl.StencilOp(gl.KEEP, gl.KEEP, gl.KEEP)
}

@(private)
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

@(private)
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

@(private)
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

@(private)
use_layer_program :: proc(e: ^Render_Effects) -> bool {
	if e.program != 0 {
		gl.UseProgram(e.program)

		return true
	}

	e.program = link_program(e.version, e.precision, cstring(LAYER_VERTEX), cstring(LAYER_FRAGMENT))

	if e.program == 0 { return false }

	gl.UseProgram(e.program)
	gl.Uniform1i(gl.GetUniformLocation(e.program, "image"), 0)
	e.operation = gl.GetUniformLocation(e.program, "operation")
	e.opacity = gl.GetUniformLocation(e.program, "opacity")
	e.coefficients = gl.GetUniformLocation(e.program, "coefficients[0]")
	e.step_size = gl.GetUniformLocation(e.program, "stepSize")
	e.blur_bounds = gl.GetUniformLocation(e.program, "blurBounds")

	return true
}

@(private)
layer_pixels :: proc(bounds: px.Rect, size: [2]i32, logical: px.Vec2) -> [4]i32 {
	scale := px.Vec2{f32(size.x) / logical.x, f32(size.y) / logical.y}
	lo, hi := bounds.origin * scale, (bounds.origin + bounds.size) * scale
	x0 := i32(math.floor(clamp(lo.x, 0, f32(size.x))))
	y0 := i32(math.floor(clamp(lo.y, 0, f32(size.y))))
	x1 := i32(math.ceil(clamp(hi.x, 0, f32(size.x))))
	y1 := i32(math.ceil(clamp(hi.y, 0, f32(size.y))))

	return {x0, size.y - y1, x1, size.y - y0}
}

@(private)
layer_scissor :: proc(bounds: px.Rect, size, offset: [2]i32, logical: px.Vec2) {
	pixels := layer_pixels(bounds, size, logical)

	gl.Enable(gl.SCISSOR_TEST)
	gl.Scissor(offset.x + pixels.x, offset.y + pixels.y, pixels.z - pixels.x, pixels.w - pixels.y)
}

@(private)
filter_pass :: proc(e: ^Render_Effects, source, target: ^Surface, bounds: px.Rect, operation: i32) {
	bind_surface(target, e.size, target.stencil != 0)
	gl.ClearBufferfv(gl.COLOR, 0, raw_data([]f32{0, 0, 0, 0}))
	layer_scissor(bounds, e.size, {}, e.logical)
	gl.BindTexture(gl.TEXTURE_2D, source.image)
	gl.Uniform1i(e.operation, operation)
	gl.DrawArrays(gl.TRIANGLES, 0, 3)
	gl.Disable(gl.SCISSOR_TEST)
}

@(private)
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
			filter_blur(e, input, output, layer.bounds, px.blur_steps(value))
			continue
		}
		input, output = output, input
	}
	gl.Enable(gl.BLEND)

	return input
}

@(private)
filter_blur :: proc(e: ^Render_Effects, source, target: ^Surface, bounds: px.Rect, steps: [4]f32) {
	if steps[0] == 0 { return }

	pixels := ([4]f32)(layer_pixels(bounds, e.size, e.logical))
	size := [4]f32{f32(e.size.x), f32(e.size.y), f32(e.size.x), f32(e.size.y)}
	clamp_uv := (pixels + [4]f32{0.5, 0.5, -0.5, -0.5}) / size
	input, output := source, target

	gl.Uniform4fv(e.blur_bounds, 1, &clamp_uv.x)

	for axis in 0 ..< 2 {
		for spacing in steps {
			step: px.Vec2

			step[axis] = spacing / e.logical[axis]
			gl.Uniform2f(e.step_size, step.x, step.y)
			filter_pass(e, input, output, bounds, 3)
			input, output = output, input
		}
	}
}

@(private)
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

	layer_scissor(layer.bounds, e.size, offset, e.logical)
	gl.BlendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
	gl.Uniform1i(e.operation, 0)
	gl.BindTexture(gl.TEXTURE_2D, source.image)
	gl.DrawArrays(gl.TRIANGLES, 0, 3)
	gl.Disable(gl.SCISSOR_TEST)
	gl.UseProgram(r.program)
	set_blend(r, r.blend)
}
