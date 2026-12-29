package pixora

import "core:math"

// A 2D affine matrix expressed as its two basis columns and translation.
Affine :: struct {
	right, down, position: Vec2,
}

@(private)
IDENTITY :: Affine{{1, 0}, {0, 1}, {}}

// Returns the matrix from object coordinates to parent coordinates, using angles in radians.
object_transform :: proc(obj: ^Object) -> Affine {
	s := obj.scale_axes * (obj.scale * (obj.layout_scale.? or_else 1))
	m := Affine {
		right = {s.x, 0},
		down = {0, s.y},
		position = Vec2{obj.x, obj.y} + obj.layout_offset,
	}

	if obj.rotation != 0 || obj.skew != (Vec2{}) {
		x, y := obj.rotation + obj.skew.y, obj.rotation - obj.skew.x

		m.right = {math.cos(x) * s.x, math.sin(x) * s.x}
		m.down = {-math.sin(y) * s.y, math.cos(y) * s.y}
	}

	m.position -= affine_vector(m, obj.pivot)

	return m
}

// Returns the matrix from object coordinates to world coordinates.
object_world_transform :: proc(obj: ^Object) -> Affine {
	if obj == nil { return IDENTITY }

	return affine_compose(object_world_transform(obj.parent), object_transform(obj))
}

// Maps a point in object coordinates to world coordinates.
object_to_world :: proc(obj: ^Object, point: Vec2) -> Vec2 {
	return affine_point(object_world_transform(obj), point)
}

// Maps a world point into object coordinates. A singular transform has no inverse.
object_to_local :: proc(obj: ^Object, point: Vec2) -> (Vec2, bool) {
	inverse, ok := affine_inverse(object_world_transform(obj))

	return affine_point(inverse, point), ok
}

@(private)
affine_vector :: proc(m: Affine, point: Vec2) -> Vec2 {
	return m.right * point.x + m.down * point.y
}

@(private)
affine_point :: proc(m: Affine, point: Vec2) -> Vec2 {
	return m.position + affine_vector(m, point)
}

@(private)
affine_compose :: proc(parent, local: Affine) -> Affine {
	return {affine_vector(parent, local.right), affine_vector(parent, local.down), affine_point(parent, local.position)}
}

@(private)
affine_inverse :: proc(m: Affine) -> (Affine, bool) {
	d := cross(m.right, m.down)

	if d == 0 || !(abs(d) <= max(f32)) { return {}, false }

	inverse := Affine {
		right = {m.down.y, -m.right.y},
		down = {-m.down.x, m.right.x},
	}

	inverse.right /= d
	inverse.down /= d
	inverse.position = -affine_vector(inverse, m.position)

	return inverse, true
}

@(private)
set_object_transform :: proc(obj: ^Object, m: Affine) {
	position := affine_point(m, obj.pivot) - obj.layout_offset

	obj.x, obj.y = position.x, position.y
	right, down := length(m.right), length(m.down)

	if right == 0 {
		obj.scale, obj.rotation = down, math.atan2(-m.down.x, m.down.y)
		obj.scale_axes = {0, 1}
		obj.skew = {}

		if down == 0 { obj.scale_axes = {1, 1} }

		return
	}

	obj.scale = max(right, down)
	obj.rotation = math.atan2(m.right.y, m.right.x)
	remainder := Vec2{m.down.y, -m.down.x}

	if cross(m.right, m.down) < 0 {
		remainder = -remainder
		down = -down
	}

	obj.scale_axes = Vec2{right, down} / obj.scale
	obj.skew = {math.atan2(cross(remainder, m.right), remainder.x * m.right.x + remainder.y * m.right.y), 0}
}
