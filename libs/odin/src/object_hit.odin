package pixora

// Returns the topmost visible retained object whose geometry contains a world point, or nil.
// Ancestor masks and visibility apply even when starting the query below the scene root.
object_hit_test :: proc(root: ^Object, point: Vec2) -> ^Object {
	for parent := root.parent; parent != nil; parent = parent.parent {
		if !object_drawable(parent) { return nil }

		if parent.mask != nil && !hit_mask(parent.mask, object_world_transform(parent), point) { return nil }
	}

	return hit_object(root, object_world_transform(root.parent), point)
}

@(private)
object_drawable :: proc(obj: ^Object) -> bool {
	return(
		obj.visible &&
		obj.alpha > 0 &&
		obj.scale != 0 &&
		obj.scale_axes.x != 0 &&
		obj.scale_axes.y != 0 &&
		obj.first_mask_user == nil \
	)
}

@(private)
hit_object :: proc(obj: ^Object, parent: Affine, point: Vec2) -> ^Object {
	if !object_drawable(obj) { return nil }

	affine := affine_compose(parent, object_transform(obj))
	inverse, ok := affine_inverse(affine)

	if !ok || !hit_mask(obj.mask, affine, point) { return nil }

	for child := obj.last_child; child != nil; child = child.previous {
		if hit := hit_object(child, affine, point); hit != nil { return hit }
	}

	local := affine_point(inverse, point)

	if obj.kind == .Graphics {
		if graphics_contains(&obj.graphics, local) { return obj }
	} else if rect_contains(object_content_rect(obj), local) {
		return obj
	}

	return nil
}

@(private)
hit_mask :: proc(mask: Mask, affine: Affine, point: Vec2) -> bool {
	switch value in mask {
	case Rect:
		inverse, ok := affine_inverse(affine)

		return ok && rect_contains(value, affine_point(inverse, point))
	case ^Object:
		local, ok := object_to_local(value, point)

		return ok && mask_visible(value) && graphics_contains(&value.graphics, local)
	}

	return true
}

@(private)
rect_contains :: proc(rect: Rect, point: Vec2) -> bool {
	p := point - rect.origin

	return rect.size.x > 0 && rect.size.y > 0 && 0 <= p.x && p.x < rect.size.x && 0 <= p.y && p.y < rect.size.y
}

@(private)
graphics_contains :: proc(g: ^Graphics, p: Vec2) -> bool {
	for i := 0; i < len(g.indices); i += 3 {
		a := g.vertices[g.indices[i]].position
		b := g.vertices[g.indices[i + 1]].position
		c := g.vertices[g.indices[i + 2]].position
		area := cross(b - a, c - a)

		if area == 0 { continue }

		u := cross(b - a, p - a) / area
		v := cross(c - b, p - b) / area
		w := cross(a - c, p - c) / area

		if u >= 0 && v >= 0 && w >= 0 { return true }
	}

	return false
}
