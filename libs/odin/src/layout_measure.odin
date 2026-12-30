package pixora

@(private)
Layout_Axes :: [2]Maybe(f32)

@(private)
layout_number :: proc(value: f32) -> bool {
	return abs(value) <= max(f32)
}

@(private)
layout_insets_valid :: proc(insets: Insets) -> bool {
	for value in ([4]f32{insets.top, insets.right, insets.bottom, insets.left}) {
		if !(value >= 0 && value <= max(f32)) { return false }
	}

	return true
}

@(private)
layout_bounds_valid :: proc(bounds: Layout_Bounds) -> bool {
	if rect, fixed := bounds.(Rect); fixed {
		return layout_number(rect.origin.x) && layout_number(rect.origin.y) && layout_size_valid(rect.size)
	}

	return true
}

@(private)
layout_size_valid :: proc(size: Vec2) -> bool {
	return size.x >= 0 && size.y >= 0 && layout_number(size.x) && layout_number(size.y)
}

@(private)
layout_options_valid :: proc(options: Layout_Options) -> bool {
	return(
		layout_length_valid(options.width) &&
		layout_length_valid(options.height) &&
		layout_insets_valid(options.padding.? or_else {}) &&
		layout_insets_valid(options.margin) &&
		options.gap >= 0 &&
		layout_number(options.gap) &&
		layout_number(options.offset.x) &&
		layout_number(options.offset.y) \
	)
}

@(private)
layout_length_valid :: proc(size: Layout_Length) -> bool {
	switch value in size {
	case f32:
		return value >= 0 && layout_number(value)
	case Percent:
		return value >= 0 && layout_number(f32(value))
	}

	return true
}

@(private)
layout_insets :: proc(value: Insets) -> (start, end: Vec2) {
	return {value.left, value.top}, {value.right, value.bottom}
}

@(private)
layout_padding :: proc(node: ^Layout_Node) -> Insets {
	if padding, specified := node.options.padding.?; specified { return padding }

	if node.object.layout_box != nil { return node.object.layout_box.padding }

	return {}
}

@(private)
layout_axis :: proc(length: Layout_Length, available: Maybe(f32)) -> (Maybe(f32), Layout_Error) {
	switch size in length {
	case f32:
		return size, .None
	case Percent:
		room, known := available.?

		if !known { return nil, .Intrinsic_Parent }

		value := room * (f32(size) / 100)

		if !layout_number(value) { return nil, .Invalid_Options }

		return value, .None
	}

	return nil, .None
}

@(private)
layout_child_axes :: proc(node: ^Layout_Node, available: Layout_Axes) -> (axes: Layout_Axes, error: Layout_Error) {
	axes.x, error = layout_axis(node.options.width, available.x)

	if error != .None { return }

	axes.y, error = layout_axis(node.options.height, available.y)

	return
}

@(private)
layout_measure :: proc(node: ^Layout_Node, axes: Layout_Axes) -> Layout_Error {
	left, right := layout_insets(layout_padding(node))
	padding := left + right
	available: Layout_Axes

	for axis in 0 ..< 2 {
		if size, known := axes[axis].?; known { available[axis] = max(0, size - padding[axis]) }
	}

	stack, error := layout_measure_children(node, available)

	if error != .None { return error }

	if node.parent != nil { node.measure = layout_intrinsic(node, axes) }

	size := vec_max(node.measure.size, stack + padding)

	for axis in 0 ..< 2 {
		if value, known := axes[axis].?; known { size[axis] = value }
	}

	if !layout_size_valid(size) { return .Invalid_Options }

	node.pending = {{}, size}
	layout_position_children(node, stack, vec_max({}, size - padding))

	return .None
}

@(private)
layout_measure_children :: proc(node: ^Layout_Node, available: Layout_Axes) -> (Vec2, Layout_Error) {
	stack: Vec2
	main := layout_main_axis(node.options.direction)

	for child := node.first; child != nil; child = child.next {
		axes, error := layout_child_axes(child, available)

		if error != .None { return {}, error }

		error = layout_measure(child, axes)

		if error != .None { return {}, error }

		size := layout_outer_size(child)
		maximum := vec_max(stack, size)

		if main >= 0 {
			gap := 0 if child == node.first else node.options.gap

			maximum[main] = stack[main] + size[main] + gap
		}

		stack = maximum
	}

	return stack, .None
}

@(private)
layout_outer_size :: proc(node: ^Layout_Node) -> Vec2 {
	start, end := layout_insets(node.options.margin)

	return node.pending.size + start + end
}

@(private)
layout_main_axis :: proc(direction: Layout_Direction) -> int {
	switch direction {
	case .Row:
		return 0
	case .Column:
		return 1
	case .Anchor:
		return -1
	}

	return -1
}

@(private)
layout_fraction :: proc(align: Layout_Align) -> f32 {
	switch align {
	case .Center:
		return 0.5
	case .End:
		return 1
	case .Inherit, .Start:
		return 0
	}

	return 0
}

@(private)
layout_position_children :: proc(node: ^Layout_Node, stack, content: Vec2) {
	main := layout_main_axis(node.options.direction)
	cursor: f32

	if main >= 0 { cursor = (content[main] - stack[main]) * layout_fraction(node.options.justify) }

	for child := node.first; child != nil; child = child.next {
		outer := layout_outer_size(child)
		margin, _ := layout_insets(child.options.margin)
		origin: Vec2

		for axis in 0 ..< 2 { origin[axis] = layout_cross(node, child, content[axis] - outer[axis], axis) }

		if main >= 0 {
			origin[main] = cursor
			cursor += outer[main] + node.options.gap
		}

		child.pending.origin = origin + margin + child.options.offset
	}
}

@(private)
layout_cross :: proc(parent, child: ^Layout_Node, room: f32, axis: int) -> f32 {
	align := child.options.anchor[axis]

	if align == .Inherit { align = parent.options.align }

	return room * layout_fraction(align)
}

@(private)
layout_intrinsic :: proc(node: ^Layout_Node, axes: Layout_Axes) -> Rect {
	object := node.object
	bounds: Rect

	if object.layout_box != nil {
		bounds.size = object.layout_box.size
	} else if object.kind == .Text {
		bounds = layout_measure_text(node, axes)
	} else if node.first != nil && (object.kind == .Sprite || object.kind == .Graphics) {
		own := object_content_box(object, IDENTITY)

		bounds = box_rect(mask_bounds(own, object.mask, IDENTITY, object))
	} else if object.kind != .Container || node.first == nil {
		bounds = object_local_bounds(object)
	}

	bounds.origin -= object.pivot

	return bounds
}

@(private)
layout_place :: proc(node: ^Layout_Node, origin: Layout_Origin) {
	object := node.object
	box, logical := layout_snap_box(node, origin)

	if node.rect != box {
		node.rect = box
		node.root.runtime.changed = true
	}

	if node.parent != nil {
		placement := origin.mount + box.origin - node.measure.origin

		if placement != object.layout_offset {
			object.layout_offset = placement
			object_redraw(object)
		}

		if object.label != nil {
			label_apply(object.label, node.text)
		} else if object.kind == .Text && node.text_wrap_width != node.text.wrap_width {
			node.text_wrap_width = node.text.wrap_width
			object_redraw(object)
		}
	}

	// A host that already occupies an outer slot keeps that box allocation.
	if node.parent != nil || object.layout_item == nil { layout_apply_box(object, box.size) }

	padding, _ := layout_insets(layout_padding(node))
	mount := padding + (box.origin if node.parent == nil else node.measure.origin + object.pivot)
	children := Layout_Origin{logical + padding, layout_snap_point(node.root.snap, logical) + padding, mount}

	for child := node.first; child != nil; child = child.next { layout_place(child, children) }
}

@(private)
layout_apply_box :: proc(object: ^Object, size: Maybe(Vec2)) {
	if box := object.layout_box; box != nil && box.apply != nil { box.apply(box.data, size) }
}

@(private)
Layout_Text_Input :: struct {
	axes: Layout_Axes,
	style: Label_Style,
	stamp: Text_Stamp,
	font, fallback: u64,
}

@(private)
layout_measure_text :: proc(node: ^Layout_Node, axes: Layout_Axes) -> Rect {
	label := node.object.label
	style := Label_Style {
		text = node.object.text,
	}

	if label != nil { style = label.style }

	input := Layout_Text_Input {
		axes,
		label_style_attributes(style),
		node.observed.text_stamp,
		node.observed.font,
		node.observed.fallback,
	}

	if node.text_input != input {
		node.text_input = input
		node.text = label_measure(style, axes, label != nil)
		node.text_measurement = label_bounds(&node.text)
	}

	node.text.value = style.text.value

	return node.text_measurement
}
