package pixora

@(private)
frame_push_mask :: proc(frame: ^Frame, mask: Mask, t: Draw_State) -> Draw_Command {
	first := len(frame.indices)

	switch value in mask {
	case Rect:
		if value.size.x > 0 && value.size.y > 0 {
			mesh_quad(frame, t.affine, {start = value.origin, end = value.origin + value.size}, {})
		}
	case ^Object:
		if mask_visible(value) {
			transform := DRAW_ROOT

			transform.affine = affine_compose(t.placement, object_world_transform(value))
			mesh_graphics(frame, &value.graphics, transform)
		}
	}

	command := Draw_Command {
		first = first,
		count = len(frame.indices) - first,
		kind = .Mask_Push,
	}

	append(&frame.commands, command)

	return command
}

@(private)
frame_begin_layer :: proc(frame: ^Frame, filters: []Filter) -> int {
	start := len(frame.commands)

	append(&frame.commands, Draw_Command{first = len(frame.layers), kind = .Layer_Begin})
	append(&frame.layers, Frame_Layer{filters = filters})

	return start
}

@(private)
frame_end_layer :: proc(frame: ^Frame, start: int) {
	layer_index := frame.commands[start].first
	layer := &frame.layers[layer_index]
	cursor := start + 1
	box := frame_span_bounds(frame, &cursor)
	padding: f32

	for filter in layer.filters {
		if strength, ok := filter.(Blur_Filter); ok {
			if f32(strength) > 0 &&
			   f32(strength) <= max(f32) / 4 { padding = min(padding + 2 * f32(strength), max(f32) / 4) }
		}
	}

	if box.valid {
		layer.bounds = {box.min - Vec2{padding, padding}, box.max - box.min + Vec2{2 * padding, 2 * padding}}
	}

	frame.commands[start].count = len(frame.commands) - start + 1
	append(&frame.commands, Draw_Command{first = layer_index, kind = .Layer_End})
}

@(private)
frame_span_bounds :: proc(frame: ^Frame, cursor: ^int) -> Box {
	bounds: Box

	for cursor^ < len(frame.commands) {
		command := frame.commands[cursor^]

		cursor^ += 1
		switch command.kind {
		case .Draw:
			box_add_box(&bounds, frame_index_bounds(frame, command))
		case .Mask_Push:
			content := frame_span_bounds(frame, cursor)

			box_add_box(&bounds, box_intersection(frame_index_bounds(frame, command), content))
		case .Mask_Pop, .Layer_End:
			return bounds
		case .Layer_Begin:
			box_add_box(&bounds, rect_box(frame.layers[command.first].bounds, IDENTITY))
			cursor^ += command.count - 1
		}
	}

	return bounds
}

@(private)
frame_index_bounds :: proc(frame: ^Frame, cmd: Draw_Command) -> Box {
	bounds: Box

	for index in frame.indices[cmd.first:cmd.first + cmd.count] {
		box_add_point(&bounds, frame.vertices[index].position)
	}

	return bounds
}
