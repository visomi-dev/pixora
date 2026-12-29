package pixora


// Position, texture coordinates and normalized color used by the renderer.
Vertex :: struct {
	position, uv: Vec2,
	color: [4]f32,
}

// A contiguous index span drawn with one texture, or with vertex colors alone.
Draw_Command :: struct {
	texture: ^Texture,
	first, count: int,
}

// Reusable geometry buffers and the glyph atlas used to assemble draw commands.
Frame :: struct {
	vertices: [dynamic]Vertex,
	indices: [dynamic]u32,
	commands: [dynamic]Draw_Command,
	atlas: Atlas,
}

// Prepares an empty frame using the supplied allocator for its buffers.
frame_init :: proc(frame: ^Frame, allocator := context.allocator) {
	frame^ = {}
	frame.vertices = make([dynamic]Vertex, allocator)
	frame.indices = make([dynamic]u32, allocator)
	frame.commands = make([dynamic]Draw_Command, allocator)
	atlas_init(&frame.atlas, allocator)
}

// Releases geometry buffers and atlas textures owned by the frame.
frame_destroy :: proc(frame: ^Frame) {
	delete(frame.vertices)
	delete(frame.indices)
	delete(frame.commands)
	atlas_destroy(&frame.atlas)
	frame^ = {}
}

// Accumulated position, uniform scale and opacity during scene traversal.
Transform :: struct {
	position: Vec2,
	scale, alpha: f32,
}

// Reuses frame storage while collecting visible geometry in scene order.
frame_build :: proc(frame: ^Frame, root: ^Object, device_scale: f32) {
	clear(&frame.vertices)
	clear(&frame.indices)
	clear(&frame.commands)
	raster_scale := max(device_scale, 0.01)

	if raster_scale != frame.atlas.device_scale {
		atlas_reset(&frame.atlas)
		frame.atlas.device_scale = raster_scale
	}

	frame_visit(frame, root, {{}, 1, 1})
}

@(private)
frame_visit :: proc(frame: ^Frame, obj: ^Object, parent: Transform) {
	if !obj.visible || obj.alpha <= 0 || obj.scale == 0 {return}

	t := Transform{
		parent.position + Vec2{obj.x, obj.y} * parent.scale,
		parent.scale * obj.scale,
		parent.alpha * obj.alpha,
	}

	switch obj.kind {
	case .Container:
	case .Graphics:
		g := &obj.graphics

		if len(g.indices) > 0 {
			first := len(frame.indices)
			base := u32(len(frame.vertices))

			for v in g.vertices {
				vertex := v

				vertex.position = t.position + vertex.position * t.scale
				vertex.color[3] *= t.alpha
				append(&frame.vertices, vertex)
			}
			for i in g.indices {append(&frame.indices, base + i)}
			add_command(frame, nil, first)
		}
	case .Sprite:
		sprite := obj.sprite

		if sprite.texture != nil {
			size := sprite.size

			if size == (Vec2{}) {size = {f32(sprite.texture.width), f32(sprite.texture.height)}}

			add_quad(frame, t, sprite.texture, Quad{end = size, uv1 = {1, 1}}, 0xffffff)
		}
	case .Text:
		frame_text(frame, &obj.text, t)
	}

	for child := obj.first_child; child != nil; child = child.next {
		frame_visit(frame, child, t)
	}
}

@(private)
vertex_color :: proc(color: Color, alpha: f32) -> [4]f32 {
	return {f32((color >> 16) & 255) / 255, f32((color >> 8) & 255) / 255, f32(color & 255) / 255, alpha}
}

@(private)
add_command :: proc(f: ^Frame, texture: ^Texture, first: int) {
	count := len(f.indices) - first

	if len(f.commands) > 0 {
		last := &f.commands[len(f.commands) - 1]

		if last.texture == texture {
			last.count += count

			return
		}
	}

	append(&f.commands, Draw_Command{texture, first, count})
}

@(private)
Quad :: struct {
	start, end, uv0, uv1: Vec2,
}

@(private)
add_quad :: proc(f: ^Frame, t: Transform, texture: ^Texture, quad: Quad, color: Color) {
	start, end, uv0, uv1 := quad.start, quad.end, quad.uv0, quad.uv1
	a := t.position + start * t.scale
	b := t.position + end * t.scale
	rgba := vertex_color(color, t.alpha)
	base := u32(len(f.vertices))

	append(&f.vertices,
		Vertex{a, uv0, rgba},
		Vertex{{b.x, a.y}, {uv1.x, uv0.y}, rgba},
		Vertex{b, uv1, rgba},
		Vertex{{a.x, b.y}, {uv0.x, uv1.y}, rgba},
	)
	first := len(f.indices)

	append(&f.indices, base, base + 1, base + 2, base, base + 2, base + 3)
	add_command(f, texture, first)
}
