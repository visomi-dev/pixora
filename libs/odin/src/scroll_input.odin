package pixora

import "core:math"

@(private)
scroll_begin :: proc(object, root: ^Object, event: Pointer_Event) -> (^Object, bool) {
	target: ^Object
	coasting := false

	for node := object; node != nil; node = node.parent {
		list := node.scroll

		if list == nil { continue }

		if list.drag.active { return nil, false }

		if list.velocity != 0 {
			coasting = true
			list.velocity = 0
		}

		if target == nil && list.max_position > 0 { target = node }
	}

	if target == nil || !pointer_in_route(target, root) { return nil, false }

	list := target.scroll
	point, _ := object_to_local(target, Vec2(event.position))

	list.drag = {
		active = true,
		claimed = coasting,
		id = event.id,
		start = event.position,
		previous_y = point.y,
	}
	scroll_record(&list.drag, {point.y, event.time_ms}, false)

	return target, coasting
}

@(private)
scroll_drag :: proc(object: ^Object, event: Pointer_Event) -> bool {
	list := object.scroll
	drag := &list.drag

	if !drag.active || drag.id != event.id { return false }

	if event.phase == .Cancel {
		drag^ = {}

		return false
	}

	if event.phase != .Move && event.phase != .Up { return false }

	point, ok := object_to_local(object, Vec2(event.position))

	if !ok {
		drag^ = {}

		return false
	}

	claimed := scroll_claim(drag, event, point.y)

	if drag.claimed {
		amount := drag.previous_y - point.y

		drag.previous_y = point.y
		scroll_position(list, list.position + amount)
		scroll_record(drag, {point.y, event.time_ms}, amount != 0)
	}

	if event.phase == .Up {
		scroll_finish(list, event.time_ms)
		drag^ = {}
	}

	return claimed
}

@(private)
scroll_claim :: proc(drag: ^Scroll_Drag, event: Pointer_Event, y: f32) -> bool {
	if drag.claimed || event.phase != .Move { return false }

	delta := event.position - drag.start
	distance := gesture_distance(drag.start, event.position)

	if distance <= 4 { return false }

	if abs(delta.x) >= abs(delta.y) {
		drag^ = {}

		return false
	}

	drag.claimed = true
	drag.previous_y += (y - drag.previous_y) * f32(4 / distance)

	if drag.count > 0 { drag.samples[0].y = drag.previous_y }

	return true
}

@(private)
scroll_record :: proc(drag: ^Scroll_Drag, sample: Scroll_Sample, moved: bool) {
	if math.is_nan(sample.time) || math.is_inf(sample.time) {
		drag.count, drag.last_motion = 0, -max(f64)

		return
	}

	last := drag.count - 1

	if last >= 0 && sample.time < drag.samples[last].time {
		drag.count, drag.last_motion, last = 0, -max(f64), -1
	}

	if moved { drag.last_motion = sample.time }

	if last >= 0 && sample.time == drag.samples[last].time {
		drag.samples[last] = sample

		return
	}

	if drag.count == len(drag.samples) {
		copy(drag.samples[:len(drag.samples) - 1], drag.samples[1:])
		drag.count -= 1
	}

	drag.samples[drag.count] = sample
	drag.count += 1
}

@(private)
scroll_finish :: proc(list: ^Scroll_List, time: f64) {
	drag := &list.drag

	if !drag.claimed || drag.count < 2 || time - drag.last_motion >= 100 { return }

	last := drag.samples[drag.count - 1]
	start := max(drag.samples[0].time, time - 100)

	if !(time > start) { return }

	for next, i in drag.samples[1:drag.count] {
		if next.time >= start {
			previous := drag.samples[i]
			y := previous.y + (next.y - previous.y) * f32((start - previous.time) / (next.time - previous.time))
			velocity := (y - last.y) / f32(time - start)

			if layout_number(velocity) && abs(velocity) > 0.01 {
				list.velocity = velocity
				object_redraw(list.track)
			}

			return
		}
	}
}

@(private)
scroll_wheel :: proc(root: ^Object, wheel: Wheel_Event, sequence: u64) {
	object := scroll_wheel_hit(root, wheel, sequence)

	for node := object; node != nil; node = node.parent {
		if list := node.scroll; list != nil && scroll_shift(list, scroll_wheel_delta(list, wheel)) { return }
	}
}

@(private)
scroll_wheel_hit :: proc(root: ^Object, wheel: Wheel_Event, sequence: u64) -> ^Object {
	if root == nil || !wheel.inside || wheel.control || !(abs(wheel.delta.y) > abs(wheel.delta.x)) { return nil }

	return object_hit_test_at(root, {Vec2(wheel.position), .Interaction, sequence})
}

@(private)
Scroll_Wheel_Preview :: struct {
	stage: Scope,
	frame: u64,
	position: f32,
}

// Tests surface coordinates against the latest UI frame and reserves movement for this wheel
// sample. Hosts use the result to cancel native page scrolling before queuing the same sample.
ui_preview_wheel :: proc(ui: ^Ui, sample: Wheel_Event) -> bool {
	if ui.wheel_regions == 0 { return false }

	wheel, ok := wheel_in_placement(ui.viewport.placement, sample)

	if !ok { return false }

	object := scroll_wheel_hit(pointer_live(ui.wheel_route), wheel, max(u64))

	for node := object; node != nil; node = node.parent {
		if list := node.scroll; list != nil && scroll_preview_shift(ui, list, wheel) { return true }
	}

	return false
}

@(private)
scroll_preview_shift :: proc(ui: ^Ui, list: ^Scroll_List, wheel: Wheel_Event) -> bool {
	preview := &list.wheel_preview
	stage, frame := ui.stage.scope, ui.wheel_frame

	if preview.stage != stage || preview.frame != frame { preview^ = {stage, frame, list.position} }

	next := scroll_destination(list, preview.position, scroll_wheel_delta(list, wheel))

	if next == preview.position { return false }

	preview.position = next

	return true
}

@(private)
scroll_wheel_delta :: proc(list: ^Scroll_List, wheel: Wheel_Event) -> f32 {
	if wheel.pages { return f32(wheel.delta.y) * list.window.size.y }

	direction := object_world_transform(list.panel.object).down
	scale := length(direction)

	return f32(wheel.delta.y) / scale if scale > 0 else 0
}

@(private)
scroll_key :: proc(list: ^Scroll_List, key: Key_Event, region: bool) -> bool {
	page := list.window.size.y * 0.9

	#partial switch key.key {
	case .Up:
		return scroll_shift(list, -40)
	case .Down:
		return scroll_shift(list, 40)
	case .Page_Up:
		return scroll_shift(list, -page)
	case .Page_Down:
		return scroll_shift(list, page)
	case .Home:
		return scroll_shift(list, -list.position)
	case .End:
		return scroll_shift(list, list.max_position - list.position)
	case .Space:
		return region && scroll_shift(list, -page if .Shift in key.modifiers else page)
	}

	return false
}
