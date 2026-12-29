package pixora

import "base:runtime"

Vec2 :: [2]f32
Color :: u32

Texture_Format :: enum {RGBA, Alpha}

Texture :: struct {
	width, height: int,
	format: Texture_Format,
	pixels: []u8,
	revision: u32,
}

Sprite :: struct {
	texture: ^Texture,
	size: Vec2,
}

Object_Kind :: enum {Container, Graphics, Sprite, Text}

Object :: struct {
	scope: Scope,
	kind: Object_Kind,
	x, y, scale, alpha: f32,
	visible: bool,
	graphics: Graphics,
	sprite: Sprite,
	text: Text,
	first_child, last_child: ^Object,
	previous, next, parent: ^Object,
	allocator: runtime.Allocator,
}

object_create :: proc(owner: Scope, kind: Object_Kind = .Container, parent: ^Object = nil) -> ^Object {
	allocator := context.allocator
	obj := new(Object, allocator)
	obj^ = {
		scope = create_child(parent.scope if parent != nil else owner),
		kind = kind, scale = 1, alpha = 1, visible = true,
		parent = parent, allocator = allocator,
	}
	obj.graphics.allocator = allocator
	if parent != nil {
		obj.previous = parent.last_child
		if obj.previous != nil {
			obj.previous.next = obj
		} else {
			parent.first_child = obj
		}
		parent.last_child = obj
	}
	on_destroy(obj.scope, obj, release_object)
	return obj
}

object_add :: proc(parent: ^Object, kind: Object_Kind = .Container) -> ^Object {
	return object_create({}, kind, parent)
}

destroy :: proc(obj: ^Object) {
	dispose(obj.scope)
}

@(private)
release_object :: proc(obj: ^Object) {
	if obj.parent != nil {
		if obj.previous != nil {
			obj.previous.next = obj.next
		} else {
			obj.parent.first_child = obj.next
		}
		if obj.next != nil {
			obj.next.previous = obj.previous
		} else {
			obj.parent.last_child = obj.previous
		}
	}
	delete(obj.graphics.vertices)
	delete(obj.graphics.indices)
	delete(obj.graphics.points)
	delete(obj.graphics.paths)
	delete(obj.graphics.polygon)
	free(obj, obj.allocator)
}

Binding :: struct($T, $Source: typeid) {
	property: ^T,
	source: Source,
	allocator: runtime.Allocator,
}

bind :: proc {
	bind_signal,
	bind_computed,
}

bind_signal :: proc(obj: ^Object, property: ^$T, source: Signal($S)) -> Effect {
	return bind_property(obj, property, source)
}

bind_computed :: proc(obj: ^Object, property: ^$T, source: Computed($S)) -> Effect {
	return bind_property(obj, property, source)
}

@(private)
bind_property :: proc(obj: ^Object, property: ^$T, source: $Source) -> Effect {
	binding := new(Binding(T, Source), obj.allocator)
	binding^ = {property, source, obj.allocator}
	on_destroy(obj.scope, binding, proc(b: ^Binding(T, Source)) {free(b, b.allocator)})
	return effect(obj.scope, binding, proc(b: ^Binding(T, Source)) {b.property^ = T(get(b.source))})
}

draw :: proc {draw_with_data, draw_raw}

draw_with_data :: proc(obj: ^Object, data: ^$D, callback: proc(data: ^D, graphics: ^Graphics)) {
	draw_raw(obj, data, transmute(proc(rawptr, ^Graphics))callback)
}

draw_raw :: proc(obj: ^Object, data: rawptr, callback: proc(rawptr, ^Graphics)) {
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
