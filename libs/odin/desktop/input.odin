package desktop

import sdl "vendor:sdl3"

import px "pixora:src"

@(private)
Finger :: struct {
	device: sdl.TouchID,
	id: sdl.FingerID,
}

@(private)
Window_Input :: struct {
	placement: px.Viewport_Placement,
	size, surface, origin: [2]f64,
	points_per_coord: f64,
	fingers: [dynamic]Finger,
	mouse: [2]f64,
}

@(private)
window_input_size :: proc(
	input: ^Window_Input,
	size: [2]i32,
	scale: Window_Scale,
	design: [2]f64,
	safe: Maybe(px.Rect) = nil,
) {
	input.points_per_coord = scale.points_per_coord
	input.surface = [2]f64{f64(max(0, size.x)), f64(max(0, size.y))} * scale.points_per_coord
	input.size, input.origin = input.surface, {}

	if bounds, ok := safe.?; ok {
		input.size = ([2]f64)(bounds.size)
		input.origin = ([2]f64)(bounds.origin)
	}

	input.placement = px.viewport_placement(input.size, design)
}

@(private)
window_input_event :: proc(host: ^Host($D, $Payload), event: ^sdl.Event) {
	#partial switch event.type {
	case .WINDOW_RESIZED:
		size := [2]i32{event.window.data1, event.window.data2}

		window_measure_input(host, size, read_window_scale(host.window))
	case .WINDOW_DISPLAY_SCALE_CHANGED, .WINDOW_SAFE_AREA_CHANGED:
		size: [2]i32

		if sdl.GetWindowSize(host.window, &size.x, &size.y) {
			window_measure_input(host, size, read_window_scale(host.window))
		}
	case .WINDOW_FOCUS_LOST, .WINDOW_HIDDEN, .WINDOW_MINIMIZED:
		clear(&host.input.fingers)
		px.app_queue_input(host.app, px.Input_Reset{})
	case .KEY_DOWN, .KEY_UP:
		px.app_queue_input(host.app, window_key(event.key))
	case .MOUSE_WHEEL:
		if sample, ok := window_wheel(&host.input, event.wheel); ok { px.app_queue_input(host.app, sample) }
	case .SENSOR_UPDATE:
		if host.app.input.motion.active {
			if sample, ok := sensor_sample(&host.sensors, event.sensor); ok { px.app_queue_input(host.app, sample) }
		}
	case:
		if sample, ok := window_pointer(&host.input, event); ok { px.app_queue_input(host.app, sample) }
	}
}

@(private)
window_key :: proc(event: sdl.KeyboardEvent) -> px.Key_Event {
	result := px.Key_Event {
		key = px.Key_Code(event.scancode),
		down = event.down,
		repeat = event.repeat,
	}

	if event.mod & sdl.KMOD_ALT != {} { result.modifiers += {.Alt} }

	if event.mod & sdl.KMOD_CTRL != {} { result.modifiers += {.Control} }

	if event.mod & sdl.KMOD_GUI != {} { result.modifiers += {.Meta} }

	if event.mod & sdl.KMOD_SHIFT != {} { result.modifiers += {.Shift} }

	return result
}

@(private)
window_pointer :: proc(input: ^Window_Input, event: ^sdl.Event) -> (px.Pointer_Event, bool) {
	#partial switch event.type {
	case .FINGER_DOWN, .FINGER_MOTION, .FINGER_UP, .FINGER_CANCELED:
		return window_touch(input, event.tfinger)
	case .MOUSE_MOTION, .MOUSE_BUTTON_DOWN, .MOUSE_BUTTON_UP, .WINDOW_MOUSE_LEAVE:
		return window_mouse(input, event)
	case .PEN_MOTION:
		pen := event.pmotion

		return window_pen(input, .Move, pen.which, {f64(pen.x), f64(pen.y)}, pen.timestamp)
	case .PEN_DOWN, .PEN_UP:
		pen := event.ptouch

		return window_pen(input, .Down if pen.down else .Up, pen.which, {f64(pen.x), f64(pen.y)}, pen.timestamp)
	case .PEN_PROXIMITY_OUT:
		pen := event.pproximity

		return window_pen(input, .Cancel, pen.which, {}, pen.timestamp)
	}

	return {}, false
}

@(private)
window_pen :: proc(
	input: ^Window_Input,
	phase: px.Pointer_Phase,
	id: sdl.PenID,
	pos: [2]f64,
	ns: u64,
) -> (
	px.Pointer_Event,
	bool,
) {
	return px.pointer_in_placement(
		input.placement,
		{phase, -i32(id), pos * input.points_per_coord - input.origin, .Pen, f64(ns) / 1e6, false},
	)
}

@(private)
window_mouse :: proc(input: ^Window_Input, event: ^sdl.Event) -> (px.Pointer_Event, bool) {
	phase: px.Pointer_Phase = .Leave

	#partial switch event.type {
	case .MOUSE_MOTION:
		mouse := event.motion

		if mouse.which == sdl.TOUCH_MOUSEID || mouse.which == sdl.PEN_MOUSEID { return {}, false }

		input.mouse = {f64(mouse.x), f64(mouse.y)}
		phase = .Move
	case .MOUSE_BUTTON_DOWN, .MOUSE_BUTTON_UP:
		mouse := event.button

		if !primary_mouse(mouse) { return {}, false }

		input.mouse = {f64(mouse.x), f64(mouse.y)}
		phase = .Down if mouse.down else .Up
	}

	return px.pointer_in_placement(
		input.placement,
		{phase, 0, input.mouse * input.points_per_coord - input.origin, .Mouse, f64(event.common.timestamp) / 1e6, false},
	)
}

@(private)
primary_mouse :: proc(mouse: sdl.MouseButtonEvent) -> bool {
	return mouse.which != sdl.TOUCH_MOUSEID && mouse.which != sdl.PEN_MOUSEID && mouse.button == sdl.BUTTON_LEFT
}

@(private)
window_touch :: proc(input: ^Window_Input, event: sdl.TouchFingerEvent) -> (px.Pointer_Event, bool) {
	id, phase, ok := map_finger(input, event)

	if !ok { return {}, false }

	pos := [2]f64{f64(event.x), f64(event.y)} * input.surface - input.origin

	return px.pointer_in_placement(input.placement, {phase, id, pos, .Touch, f64(event.timestamp) / 1e6, false})
}

@(private)
map_finger :: proc(input: ^Window_Input, event: sdl.TouchFingerEvent) -> (id: i32, phase: px.Pointer_Phase, ok: bool) {
	if event.touchID == sdl.MOUSE_TOUCHID || event.touchID == sdl.PEN_TOUCHID { return }

	finger := Finger{event.touchID, event.fingerID}
	slot, available := find_finger(input.fingers[:], finger)

	#partial switch event.type {
	case .FINGER_DOWN:
		if slot >= 0 || input.placement.scale <= 0 { return }

		slot = available

		if slot < 0 {
			slot = len(input.fingers)
			append(&input.fingers, finger)
		} else {
			input.fingers[slot] = finger
		}

		phase = .Down
	case .FINGER_MOTION:
		phase = .Move
	case .FINGER_UP:
		phase = .Up
	case .FINGER_CANCELED:
		phase = .Cancel
	case:
		return
	}

	if slot < 0 { return }

	if phase == .Up || phase == .Cancel { input.fingers[slot] = {} }

	return i32(slot + 1), phase, true
}

@(private)
find_finger :: proc(fingers: []Finger, finger: Finger) -> (slot, available: int) {
	slot, available = -1, -1

	for active, i in fingers {
		if active == finger {
			slot = i
			break
		}

		if active.device == 0 && available < 0 { available = i }
	}

	return
}

@(private)
window_wheel :: proc(input: ^Window_Input, event: sdl.MouseWheelEvent) -> (px.Wheel_Event, bool) {
	// SDL has applied the user's scroll direction. One wheel unit scrolls 40 logical points.
	sample := px.Wheel_Event {
		position = [2]f64{f64(event.mouse_x), f64(event.mouse_y)} * input.points_per_coord - input.origin,
		delta = [2]f64{f64(event.x), f64(event.y)} * -40,
		control = sdl.GetModState() & sdl.KMOD_CTRL != {},
	}

	return px.wheel_in_placement(input.placement, sample)
}

@(private)
android_keep_queued_event :: proc "c" (_: rawptr, event: ^sdl.Event) -> bool {
	#partial switch event.type {
	case .KEY_DOWN,
	     .KEY_UP,
	     .MOUSE_MOTION,
	     .MOUSE_BUTTON_DOWN,
	     .MOUSE_BUTTON_UP,
	     .MOUSE_WHEEL,
	     .FINGER_DOWN,
	     .FINGER_MOTION,
	     .FINGER_UP,
	     .FINGER_CANCELED,
	     .PEN_MOTION,
	     .PEN_DOWN,
	     .PEN_UP,
	     .PEN_PROXIMITY_OUT,
	     .SENSOR_UPDATE:
		return false
	}

	return true
}
