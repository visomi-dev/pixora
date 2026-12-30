package pixora

// Geometry queries include passive objects. Interaction queries follow the nearest Static ancestor.
Hit_Mode :: enum {
	Geometry,
	Interaction,
}

// Returns the topmost visible retained hit, respecting transforms, masks and the selected hit mode.
object_hit_test :: proc(root: ^Object, point: Vec2, mode: Hit_Mode = .Geometry) -> ^Object {
	return object_hit_test_at(root, {point, mode, max(u64)})
}

@(private)
object_hit_test_at :: proc(root: ^Object, query: Hit_Query) -> ^Object {
	for parent := root.parent; parent != nil; parent = parent.parent {
		if !object_drawable(parent) || hit_blocked(parent, query.mode, query.sequence) { return nil }

		if parent.mask != nil && !hit_mask(parent.mask, object_world_transform(parent), query.point) { return nil }
	}

	return hit_object(root, object_world_transform(root.parent), query, nil)
}

@(private)
Hit_Query :: struct {
	point: Vec2,
	mode: Hit_Mode,
	sequence: u64,
}

@(private)
hit_blocked :: proc(obj: ^Object, mode: Hit_Mode, sequence: u64) -> bool {
	return mode == .Interaction && (obj.input_blocked || obj.input_since > sequence || obj.interaction == .None)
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
hit_object :: proc(obj: ^Object, parent: Affine, query: Hit_Query, interactive: ^Object) -> ^Object {
	if !object_drawable(obj) || hit_blocked(obj, query.mode, query.sequence) { return nil }

	affine := affine_compose(parent, object_transform(obj))
	inverse, ok := affine_inverse(affine)

	if !ok || !hit_mask(obj.mask, affine, query.point) { return nil }

	return hit_local(obj, affine, affine_point(inverse, query.point), query, interactive)
}

@(private)
hit_local :: proc(obj: ^Object, affine: Affine, local: Vec2, query: Hit_Query, interactive: ^Object) -> ^Object {
	circle, has_circle := obj.hit_circle.?
	use_circle := query.mode == .Interaction && has_circle

	if use_circle && !hit_circle(circle, local) { return nil }

	target := obj if query.mode == .Geometry || obj.interaction == .Static else interactive

	for child := obj.last_child; child != nil; child = child.previous {
		if hit := hit_object(child, affine, query, target if query.mode == .Interaction else nil); hit != nil {
			return hit
		}
	}

	if target == nil || use_circle { return target }

	return target if hit_surface(obj, local, query.mode) else nil
}

@(private)
hit_surface :: proc(obj: ^Object, local: Vec2, mode: Hit_Mode) -> bool {
	if rect, given := obj.hit_rect.?; mode == .Interaction && given { return rect_contains(rect, local) }

	if obj.kind == .Graphics { return graphics_contains(&obj.graphics, local) }

	return rect_contains(object_content_rect(obj), local)
}

@(private)
hit_circle :: proc(circle: Hit_Circle, point: Vec2) -> bool {
	offset := point - circle.center

	return circle.radius > 0 && offset.x * offset.x + offset.y * offset.y <= circle.radius * circle.radius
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
