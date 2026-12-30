package pixora

// Position, texture coordinates and normalized straight color used by the renderer.
Vertex :: struct {
	position, uv: Vec2,
	color: [4]f32,
}

// Identifies indexed draws, paired stencil geometry, and paired offscreen layers.
Command_Kind :: enum u8 {
	Draw,
	Mask_Push,
	Mask_Pop,
	Layer_Begin,
	Layer_End,
}

// An index span for draws and masks. For layers, first selects an entry in Frame.layers.
Draw_Command :: struct {
	texture: ^Texture,
	first, count: int,
	kind: Command_Kind,
	blend: Blend_Mode,
}

// Frame-space extent and ordered effects for one isolated subtree.
Frame_Layer :: struct {
	bounds: Rect,
	filters: []Filter,
}

// Reusable geometry buffers, draw commands and glyph storage.
Frame :: struct {
	vertices: [dynamic]Vertex,
	indices: [dynamic]u32,
	commands: [dynamic]Draw_Command,
	layers: [dynamic]Frame_Layer,
	atlas: Atlas,
	build: u64,
	approximate_text: bool,
}

// Prepares an empty frame using the supplied allocator for its buffers.
frame_init :: proc(frame: ^Frame, allocator := context.allocator) {
	frame^ = {}
	frame.vertices = make([dynamic]Vertex, allocator)
	frame.indices = make([dynamic]u32, allocator)
	frame.commands = make([dynamic]Draw_Command, allocator)
	frame.layers.allocator = allocator
	atlas_init(&frame.atlas, allocator)
}

// Releases geometry buffers and atlas textures owned by the frame.
frame_destroy :: proc(frame: ^Frame) {
	delete(frame.vertices)
	delete(frame.indices)
	delete(frame.commands)
	delete(frame.layers)
	atlas_destroy(&frame.atlas)
	frame^ = {}
}

// A uniform placement relative to a Frame_Draw node. The node itself supports a full affine transform.
Transform :: struct {
	position: Vec2,
	scale, alpha: f32,
}

@(private)
Draw_State :: struct {
	affine, placement: Affine,
	alpha, text_scale: f32,
	tint: Color,
	blend: Blend_Mode,
}

@(private)
DRAW_ROOT :: Draw_State{IDENTITY, IDENTITY, 1, 1, 0xffffff, .Normal}

// Borrows the frame and inherited draw state for the duration of a frame_draw callback.
Frame_Draw :: struct {
	frame: ^Frame,
	state: Draw_State,
}

// Appends a prebuilt mesh with a local transform, in callback order. The mesh remains caller-owned.
frame_place_graphics :: proc(draw: ^Frame_Draw, graphics: ^Graphics, local: Transform) {
	if local.alpha <= 0 || local.scale == 0 { return }

	t := draw.state

	t.affine = affine_compose(t.affine, {{local.scale, 0}, {0, local.scale}, local.position})
	t.alpha *= local.alpha
	frame_graphics(draw.frame, graphics, t)
}

// Traverses a detached subtree outside the current traversal. Its lifetime stays with its owning scope.
frame_place_object :: proc(draw: ^Frame_Draw, root: ^Object) {
	assert(root.parent == nil)
	t := draw.state

	t.placement = t.affine
	frame_visit(draw.frame, root, t)
}

// Reuses frame storage while collecting visible geometry in scene order.
frame_build :: proc(frame: ^Frame, root: ^Object, device_scale: f32) {
	clear(&frame.vertices)
	clear(&frame.indices)
	clear(&frame.commands)
	clear(&frame.layers)
	frame.build += 1
	frame.approximate_text = false
	atlas_begin_frame(&frame.atlas, max(device_scale, 0.01))
	guard: Scope_Borrow

	scope_borrow_all(&guard)
	defer scope_return(&guard)

	frame_visit(frame, root, DRAW_ROOT)
}

@(private)
frame_visit :: proc(frame: ^Frame, obj: ^Object, parent: Draw_State) {
	if !object_drawable(obj) { return }

	t := Draw_State {
		affine = affine_compose(parent.affine, object_transform(obj)),
		placement = parent.placement,
		alpha = clamp(parent.alpha * obj.alpha, 0, 1),
		text_scale = parent.text_scale * abs(obj.scale),
		tint = multiply_tint(parent.tint, obj.tint),
		blend = parent.blend if obj.blend == .Inherit else obj.blend,
	}
	mask: Draw_Command
	layer_start := -1

	if obj.mask != nil { mask = frame_push_mask(frame, obj.mask, t) }

	if len(obj.filters) > 0 { layer_start = frame_begin_layer(frame, obj.filters) }

	frame_object(frame, obj, t)
	for child := obj.first_child; child != nil; child = child.next {
		frame_visit(frame, child, t)
	}

	if layer_start >= 0 { frame_end_layer(frame, layer_start) }

	if obj.mask == nil { return }

	mask.kind = .Mask_Pop
	append(&frame.commands, mask)
}

@(private)
frame_object :: proc(frame: ^Frame, obj: ^Object, t: Draw_State) {
	switch obj.kind {
	case .Container:
	case .Graphics:
		frame_graphics(frame, &obj.graphics, t)
	case .Sprite:
		quad, ok := sprite_quad(&obj.sprite)

		if ok { add_quad(frame, t, obj.sprite.texture, quad, 0xffffff) }
	case .Text:
		frame_text(frame, obj, t)
	case .Frame_Draw:
		if obj.frame_draw_callback != nil {
			draw := Frame_Draw{frame, t}

			obj.frame_draw_callback(obj.frame_draw_data, &draw)
		}
	}
}

@(private)
frame_graphics :: proc(frame: ^Frame, graphics: ^Graphics, t: Draw_State) {
	if len(graphics.indices) == 0 { return }

	first := mesh_graphics(frame, graphics, t)

	add_command(frame, nil, first, t.blend)
}

@(private)
mesh_graphics :: proc(frame: ^Frame, graphics: ^Graphics, t: Draw_State) -> int {
	first := len(frame.indices)
	base := u32(len(frame.vertices))
	color := vertex_color(t.tint, t.alpha)

	for vertex in graphics.vertices {
		transformed := vertex

		transformed.position = affine_point(t.affine, vertex.position)
		transformed.color *= color
		append(&frame.vertices, transformed)
	}
	for index in graphics.indices { append(&frame.indices, base + index) }

	return first
}

@(private)
multiply_tint :: proc(a, b: Color) -> Color {
	if a == 0xffffff { return b }

	if b == 0xffffff { return a }

	r := ((a >> 16) & 255) * ((b >> 16) & 255) / 255
	g := ((a >> 8) & 255) * ((b >> 8) & 255) / 255
	blue := (a & 255) * (b & 255) / 255

	return (r << 16) | (g << 8) | blue
}

@(private)
vertex_color :: proc(color: Color, alpha: f32) -> [4]f32 {
	return {f32((color >> 16) & 255) / 255, f32((color >> 8) & 255) / 255, f32(color & 255) / 255, alpha}
}

@(private)
add_command :: proc(f: ^Frame, texture: ^Texture, first: int, blend: Blend_Mode) {
	count := len(f.indices) - first

	if len(f.commands) > 0 {
		last := &f.commands[len(f.commands) - 1]

		if last.kind == .Draw && last.texture == texture && last.blend == blend {
			last.count += count

			return
		}
	}

	append(&f.commands, Draw_Command{texture = texture, first = first, count = count, blend = blend})
}

@(private)
Quad :: struct {
	start, end, uv0, uv1: Vec2,
}

@(private)
sprite_quad :: proc(sprite: ^Sprite) -> (Quad, bool) {
	texture := sprite.texture

	if texture == nil || texture.width <= 0 || texture.height <= 0 { return {}, false }

	dimensions := Vec2{f32(texture.width), f32(texture.height)}
	source := sprite.source

	if source == (Rect{}) { source.size = dimensions }

	end := source.origin + source.size

	if source.origin.x < 0 || source.origin.y < 0 || end.x > dimensions.x || end.y > dimensions.y {
		return {}, false
	}

	if !(source.size.x > 0 && source.size.y > 0) { return {}, false }

	size := source.size if sprite.size == (Vec2{}) else sprite.size
	start := -size * sprite.anchor

	return {start, start + size, source.origin / dimensions, end / dimensions}, true
}

@(private)
add_quad :: proc(f: ^Frame, t: Draw_State, texture: ^Texture, quad: Quad, color: Color) {
	rgba := vertex_color(color, t.alpha) * vertex_color(t.tint, 1)
	first := mesh_quad(f, t.affine, quad, rgba)

	add_command(f, texture, first, t.blend)
}

@(private)
mesh_quad :: proc(f: ^Frame, affine: Affine, quad: Quad, rgba: [4]f32) -> int {
	a, b, uv0, uv1 := quad.start, quad.end, quad.uv0, quad.uv1
	base := u32(len(f.vertices))
	first := len(f.indices)

	append(
		&f.vertices,
		Vertex{affine_point(affine, a), uv0, rgba},
		Vertex{affine_point(affine, {b.x, a.y}), {uv1.x, uv0.y}, rgba},
		Vertex{affine_point(affine, b), uv1, rgba},
		Vertex{affine_point(affine, {a.x, b.y}), {uv0.x, uv1.y}, rgba},
	)
	append(&f.indices, base, base + 1, base + 2, base, base + 2, base + 3)

	return first
}
