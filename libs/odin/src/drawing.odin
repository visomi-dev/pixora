package pixora

import "base:runtime"

// An XY pair in drawing coordinates.
Vec2 :: [2]f32
// An RGB color packed as 0xRRGGBB. Drawing calls accept alpha separately.
Color :: u32

// Describes whether the renderer reads four color channels or an alpha mask.
Texture_Format :: enum {
	Rgba,
	Alpha,
}

// Pixel data and a revision counter that lets renderers detect updates.
Texture :: struct {
	width, height: int,
	format: Texture_Format,
	pixels: []u8,
	revision: u32,
}

// A textured quad whose zero size uses the texture dimensions.
Sprite :: struct {
	texture: ^Texture,
	size: Vec2,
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
	visible: bool,
	graphics: Graphics,
	sprite: Sprite,
	text: Text,
	frame_draw_data: rawptr,
	frame_draw_callback: proc(_: rawptr, _: ^Frame_Draw),
	first_child, last_child: ^Object,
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
		alpha = 1,
		visible = true,
		parent = parent,
		allocator = allocator,
	}
	obj.graphics.allocator = allocator

	if parent != nil {
		obj.previous = parent.last_child

		if obj.previous == nil {
			parent.first_child = obj
		} else {
			obj.previous.next = obj
		}

		parent.last_child = obj
	}

	on_destroy(obj.scope, obj, release_object)

	return obj
}

// Appends a child whose lifetime is tied to its parent.
object_add :: proc(parent: ^Object, kind: Object_Kind = .Container) -> ^Object {
	return object_create({}, kind, parent)
}

// Disposes the node, its children and its registered drawing effects.
destroy :: proc(obj: ^Object) {
	dispose(obj.scope)
}

@(private)
release_object :: proc(obj: ^Object) {
	if obj.parent != nil {
		if obj.previous == nil {
			obj.parent.first_child = obj.next
		} else {
			obj.previous.next = obj.next
		}

		if obj.next == nil {
			obj.parent.last_child = obj.previous
		} else {
			obj.next.previous = obj.previous
		}
	}

	graphics_destroy(&obj.graphics)
	free(obj, obj.allocator)
}

// Stores the destination and source for a property update owned by the scene node.
Binding :: struct($T, $Source: typeid) {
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

	binding^ = {property, source, obj.allocator}
	on_destroy(obj.scope, binding, proc(b: ^Binding(T, Source)) { free(b, b.allocator) })

	return effect(obj.scope, binding, proc(b: ^Binding(T, Source)) { b.property^ = T(get(b.source)) })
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
	obj.graphics.effect = effect(obj.scope, &obj.graphics, redraw)
}

@(private)
redraw :: proc(g: ^Graphics) {
	clear(&g.vertices)
	clear(&g.indices)
	clear(&g.paths)
	clear(&g.points)
	g.styled = false
	g.callback(g.data, g)
}
