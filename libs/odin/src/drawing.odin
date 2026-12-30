package pixora

import "base:runtime"

// An XY pair in drawing coordinates.
Vec2 :: [2]f32
// An RGB color packed as 0xRRGGBB. Drawing calls accept alpha separately.
Color :: u32

// Describes whether the renderer reads four color channels or an alpha mask.
Texture_Format :: enum {
	Rgba, // Straight RGBA8 supplied by the caller.
	Alpha, // Single-channel coverage.
	Premultiplied_Rgba, // RGBA8 whose RGB channels already include alpha.
}

// Pixel data and a revision counter that lets renderers detect updates.
Texture :: struct {
	width, height: int,
	format: Texture_Format,
	pixels: []u8,
	revision: u32,
	lifetime: Scope, // Managed textures notify backend caches before releasing the pixels.
}

// Copies straight RGBA8 pixels into an equally sized destination, which may be the source.
premultiply_rgba :: proc(destination, source: []u8) {
	assert(len(destination) == len(source) && len(source) % 4 == 0)

	for i := 0; i < len(source); i += 4 {
		alpha := u16(source[i + 3])

		for channel in i ..< i + 3 {
			destination[channel] = u8((u16(source[channel]) * alpha + 127) / 255)
		}

		destination[i + 3] = u8(alpha)
	}
}

// A textured quad whose zero size uses the texture dimensions.
Sprite :: struct {
	texture: ^Texture,
	size, anchor: Vec2,
	source: Rect,
}

// Selects the payload interpreted during scene traversal.
Object_Kind :: enum {
	Container,
	Graphics,
	Sprite,
	Text,
	Frame_Draw,
}

// A scope-owned scene node with an ordered list of children.
Object :: struct {
	scope: Scope,
	kind: Object_Kind,
	x, y, scale, alpha: f32,
	rotation: f32,
	scale_axes, skew, pivot: Vec2,
	tint: Color,
	blend: Blend_Mode,
	filters: []Filter,
	mask: Mask,
	first_mask_user, previous_mask_user, next_mask_user: ^Object,
	visible: bool,
	interaction: Interaction,
	hit_circle: Maybe(Hit_Circle),
	hit_rect: Maybe(Rect),
	layout_item, layout_root: ^Layout_Node,
	layout_offset: Vec2,
	layout_scale: Maybe(f32),
	layout_box: ^Layout_Box,
	label: ^Label,
	button: ^Button,
	scroll: ^Scroll_List,
	first_ui_child, last_ui_child, ui_previous, ui_next: ^Object,
	ui_linked: bool,
	pointer_target: ^Pointer_Target,
	input_blocked: bool,
	input_since: u64,
	graphics: Graphics,
	sprite: Sprite,
	text: Text,
	text_raster: Text_Raster_Sample,
	frame_draw_data: rawptr,
	frame_draw_callback: proc(_: rawptr, _: ^Frame_Draw),
	first_child, last_child: ^Object,
	redraw_pending: ^bool,
	previous, next, parent: ^Object,
	allocator: runtime.Allocator,
}

// Sets the callback used for a Frame_Draw node. The caller owns the data and keeps it alive through traversal.
frame_draw :: proc(obj: ^Object, data: ^$D, callback: proc(data: ^D, draw: ^Frame_Draw)) {
	assert(obj.kind == .Frame_Draw)
	obj.frame_draw_data = data
	obj.frame_draw_callback = transmute(proc(_: rawptr, _: ^Frame_Draw))callback
}

// Allocates a node owned by the supplied scope or by its parent when attached.
object_create :: proc(owner: Scope, kind: Object_Kind = .Container, parent: ^Object = nil) -> ^Object {
	allocator := context.allocator
	obj := new(Object, allocator)

	obj^ = {
		scope = create_child(owner if parent == nil else parent.scope),
		kind = kind,
		scale = 1,
		scale_axes = {1, 1},
		tint = 0xffffff,
		alpha = 1,
		visible = true,
		allocator = allocator,
	}
	obj.graphics.allocator = allocator

	if parent != nil {
		link_object(obj, parent, nil)
		object_redraw(obj)
	}

	on_destroy(obj.scope, obj, release_object)

	return obj
}

// Appends a child whose lifetime is tied to its parent.
object_add :: proc(parent: ^Object, kind: Object_Kind = .Container) -> ^Object {
	return object_create({}, kind, parent)
}

// Disposes the node, its children and its drawing effects after any notification borrowing it completes.
destroy :: proc(obj: ^Object) {
	dispose(obj.scope)
}

@(private)
release_object :: proc(obj: ^Object) {
	object_redraw(obj)
	unlink_object(obj)
	object_set_mask(obj, nil)

	for obj.first_mask_user != nil { object_set_mask(obj.first_mask_user, nil) }

	graphics_destroy(&obj.graphics)
	free(obj, obj.allocator)
}

@(private)
object_redraw :: proc(obj: ^Object) {
	object_redraw_ancestors(obj)

	for user := obj.first_mask_user; user != nil; user = user.next_mask_user { object_redraw_ancestors(user) }
}

@(private)
object_redraw_ancestors :: proc(obj: ^Object) {
	for node := obj; node != nil; node = node.parent {
		if node.redraw_pending != nil { node.redraw_pending^ = true }
	}
}

// Stores the destination and source for a property update owned by the scene node.
Binding :: struct($T, $Source: typeid) {
	object: ^Object,
	property: ^T,
	source: Source,
	allocator: runtime.Allocator,
}

// Keeps an object property in sync with a signal or computed value.
bind :: proc {
	bind_signal,
	bind_computed,
}

// Updates an object property when the source signal changes.
bind_signal :: proc(obj: ^Object, property: ^$T, source: Signal($S)) -> Effect {
	return bind_property(obj, property, source)
}

// Updates an object property when the computed result changes.
bind_computed :: proc(obj: ^Object, property: ^$T, source: Computed($S)) -> Effect {
	return bind_property(obj, property, source)
}

@(private)
bind_property :: proc(obj: ^Object, property: ^$T, source: $Source) -> Effect {
	binding := new(Binding(T, Source), obj.allocator)

	binding^ = {obj, property, source, obj.allocator}
	on_destroy(obj.scope, binding, proc(b: ^Binding(T, Source)) { free(b, b.allocator) })

	return effect(obj.scope, binding, proc(b: ^Binding(T, Source)) {
		b.property^ = T(get(b.source))
		object_redraw(b.object)
	})
}

// Registers a reactive callback that rebuilds the graphics when its dependencies change.
draw :: proc {
	draw_with_data,
	draw_raw,
}

// Registers a drawing callback with typed caller-owned data.
draw_with_data :: proc(obj: ^Object, data: ^$D, callback: proc(data: ^D, graphics: ^Graphics)) {
	draw_raw(obj, data, transmute(proc(_: rawptr, _: ^Graphics))callback)
}

// Replaces the current drawing effect with a callback that accepts an opaque pointer.
draw_raw :: proc(obj: ^Object, data: rawptr, callback: proc(_: rawptr, _: ^Graphics)) {
	assert(obj.kind == .Graphics)
	obj.graphics.data = data
	obj.graphics.callback = callback
	stop(obj.graphics.effect)
	obj.graphics.effect = effect(obj.scope, obj, redraw)
}

@(private)
redraw :: proc(obj: ^Object) {
	g := &obj.graphics

	clear(&g.vertices)
	clear(&g.indices)
	clear(&g.paths)
	clear(&g.points)
	g.styled = false
	g.callback(g.data, g)

	if obj.layout_box == nil { layout_object_changed(obj) }

	object_redraw(obj)
}
