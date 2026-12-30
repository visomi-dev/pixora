package pixora

@(private)
Box :: struct {
	min, max: Vec2,
	valid: bool,
}

// Returns the subtree's axis-aligned bounds in the object's own coordinates, including its mask.
object_local_bounds :: proc(obj: ^Object) -> Rect {
	return box_rect(object_bounds(obj, IDENTITY, obj))
}

// Returns the subtree's axis-aligned bounds in world coordinates, including its masks.
object_world_bounds :: proc(obj: ^Object) -> Rect {
	if !obj.visible || obj.first_mask_user != nil { return {} }

	bounds := object_bounds(obj, object_world_transform(obj), nil)

	for parent := obj.parent; parent != nil; parent = parent.parent {
		if !parent.visible || parent.first_mask_user != nil { return {} }

		if parent.mask != nil { bounds = mask_bounds(bounds, parent.mask, object_world_transform(parent), nil) }
	}

	return box_rect(bounds)
}

@(private)
object_bounds :: proc(obj: ^Object, affine: Affine, local_root: ^Object) -> Box {
	bounds := object_content_box(obj, affine)

	for child := obj.first_child; child != nil; child = child.next {
		if child.visible && child.first_mask_user == nil {
			child_matrix := affine_compose(affine, object_transform(child))

			box_add_box(&bounds, object_bounds(child, child_matrix, local_root))
		}
	}

	return mask_bounds(bounds, obj.mask, affine, local_root)
}

@(private)
object_content_box :: proc(obj: ^Object, affine: Affine) -> Box {
	if obj.kind == .Graphics { return graphics_bounds(&obj.graphics, affine) }

	return rect_box(object_content_rect(obj), affine)
}

@(private)
object_content_rect :: proc(obj: ^Object) -> Rect {
	#partial switch obj.kind {
	case .Sprite:
		quad, ok := sprite_quad(&obj.sprite)

		if ok {
			lo := vec_min(quad.start, quad.end)

			return {lo, vec_max(quad.end, quad.start) - lo}
		}
	case .Text:
		text := object_text(obj)

		if text.value == "" { return {} }

		size := text_measure(&text)
		stroke := max(text.stroke_width, 0)
		padding := Vec2{stroke, stroke}

		return {-text.anchor * size - padding / 2, size + padding}
	}

	return {}
}

@(private)
mask_bounds :: proc(bounds: Box, mask: Mask, affine: Affine, root: ^Object) -> Box {
	switch value in mask {
	case Rect:
		return box_intersection(bounds, rect_box(value, affine))
	case ^Object:
		relative, ok := transform_relative_to(value, root)

		if !ok || !mask_visible(value) { return {} }

		return box_intersection(bounds, graphics_bounds(&value.graphics, relative))
	}

	return bounds
}

@(private)
transform_relative_to :: proc(obj, root: ^Object) -> (Affine, bool) {
	if obj == root { return IDENTITY, true }

	if obj != nil {
		parent, ok := transform_relative_to(obj.parent, root)

		return affine_compose(parent, object_transform(obj)), ok
	}

	return affine_inverse(object_world_transform(root))
}

@(private)
graphics_bounds :: proc(g: ^Graphics, affine: Affine) -> Box {
	bounds: Box

	for index in g.indices { box_add_point(&bounds, affine_point(affine, g.vertices[index].position)) }

	return bounds
}

@(private)
box_add_point :: proc(box: ^Box, point: Vec2) {
	if !box.valid {
		box^ = {point, point, true}

		return
	}

	box.min = vec_min(box.min, point)
	box.max = vec_max(box.max, point)
}

@(private)
box_add_box :: proc(box: ^Box, other: Box) {
	if !other.valid { return }

	box_add_point(box, other.min)
	box_add_point(box, other.max)
}

@(private)
rect_box :: proc(rect: Rect, affine: Affine) -> Box {
	if rect.size.x <= 0 || rect.size.y <= 0 { return {} }

	a, b := rect.origin, rect.origin + rect.size
	box: Box

	box_add_point(&box, affine_point(affine, a))
	box_add_point(&box, affine_point(affine, {b.x, a.y}))
	box_add_point(&box, affine_point(affine, b))
	box_add_point(&box, affine_point(affine, {a.x, b.y}))

	return box
}

@(private)
box_intersection :: proc(a, b: Box) -> Box {
	if !a.valid || !b.valid { return {} }

	lo, hi := vec_max(a.min, b.min), vec_min(a.max, b.max)

	if lo.x >= hi.x || lo.y >= hi.y { return {} }

	return {lo, hi, true}
}

@(private)
box_rect :: proc(box: Box) -> Rect {
	if !box.valid { return {} }

	return {box.min, box.max - box.min}
}

@(private)
vec_min :: proc(a, b: Vec2) -> Vec2 {
	return {min(a.x, b.x), min(a.y, b.y)}
}

@(private)
vec_max :: proc(a, b: Vec2) -> Vec2 {
	return {max(a.x, b.x), max(a.y, b.y)}
}
