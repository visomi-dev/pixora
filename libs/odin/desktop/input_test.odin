package desktop

import "core:testing"
import sdl "vendor:sdl3"

import px "pixora:src"

@(test)
finger_ids_follow_device_and_finger_pairs :: proc(t: ^testing.T) {
	input: Window_Input

	window_input_size(&input, {420, 740}, window_scale(1, 1), {420, 740})
	defer delete(input.fingers)

	expect_finger(t, &input, {.FINGER_DOWN, 7, 21, 1, .Down, true})
	expect_finger(t, &input, {.FINGER_DOWN, 8, 21, 2, .Down, true})
	expect_finger(t, &input, {.FINGER_DOWN, 7, 22, 3, .Down, true})
	expect_finger(t, &input, {.FINGER_DOWN, 8, 21, 0, .Down, false})
	expect_finger(t, &input, {.FINGER_MOTION, 8, 21, 2, .Move, true})
	expect_finger(t, &input, {.FINGER_CANCELED, 7, 21, 1, .Cancel, true})
	expect_finger(t, &input, {.FINGER_UP, 7, 22, 3, .Up, true})
	expect_finger(t, &input, {.FINGER_MOTION, 7, 21, 0, .Move, false})
	expect_finger(t, &input, {.FINGER_UP, 7, 22, 0, .Up, false})
	expect_finger(t, &input, {.FINGER_DOWN, 10, 30, 1, .Down, true})
	expect_finger(t, &input, {.FINGER_DOWN, 10, 31, 3, .Down, true})
	expect_finger(t, &input, {.FINGER_UP, 8, 21, 2, .Up, true})
	testing.expect_value(t, len(input.fingers), 3)
}

@(test)
ignores_synthetic_touches_and_zero_sized_viewports :: proc(t: ^testing.T) {
	input: Window_Input

	window_input_size(&input, {420, 740}, window_scale(1, 1), {420, 740})
	defer delete(input.fingers)

	expect_finger(t, &input, {.FINGER_DOWN, sdl.MOUSE_TOUCHID, 21, 0, .Down, false})
	window_input_size(&input, {0, 740}, window_scale(1, 1), {420, 740})
	expect_finger(t, &input, {.FINGER_DOWN, 7, 21, 0, .Down, false})
	testing.expect_value(t, len(input.fingers), 0)
}

@(private)
Finger_Case :: struct {
	event: sdl.EventType,
	device: sdl.TouchID,
	finger: sdl.FingerID,
	id: i32,
	phase: px.Pointer_Phase,
	accepted: bool,
}

@(private)
expect_finger :: proc(t: ^testing.T, input: ^Window_Input, sample: Finger_Case, loc := #caller_location) {
	event := sdl.TouchFingerEvent {
		type = sample.event,
		touchID = sample.device,
		fingerID = sample.finger,
	}
	id, phase, accepted := map_finger(input, event)

	testing.expect_value(t, accepted, sample.accepted, loc = loc)
	testing.expect_value(t, id, sample.id, loc = loc)
	testing.expect_value(t, phase, sample.phase, loc = loc)
}

@(test)
resize_fits_and_maps_through_letterboxing :: proc(t: ^testing.T) {
	wide, tall: Window_Input

	window_input_size(&wide, {1260, 740}, window_scale(1, 1), {420, 740})
	window_input_size(&tall, {840, 1680}, window_scale(1, 1), {420, 740})
	testing.expect_value(t, wide.size, [2]f64{1260, 740})
	testing.expect_value(t, wide.placement.scale, 1)
	testing.expect_value(t, wide.placement.offset, [2]f64{420, 0})
	expect_placement(t, wide.placement, {630, 370}, {210, 370})
	expect_placement(t, wide.placement, {400, 0}, {-20, 0})
	testing.expect_value(t, tall.size, [2]f64{840, 1680})
	testing.expect_value(t, tall.placement.scale, 2)
	testing.expect_value(t, tall.placement.offset, [2]f64{0, 100})
	expect_placement(t, tall.placement, {840, 1580}, {420, 740})
	testing.expect_value(t, px.viewport_placement({420, 0}, {420, 740}).scale, 0)
}

@(private)
expect_placement :: proc(t: ^testing.T, placement: px.Viewport_Placement, surface, logical: [2]f64) {
	event, ok := px.pointer_in_placement(placement, {position = surface})

	testing.expect(t, ok)
	testing.expect_value(t, event.position, logical)
}

@(test)
maps_supported_scancodes :: proc(t: ^testing.T) {
	keys := [?]struct {
		scancode: sdl.Scancode,
		key: px.Key_Code,
	} {
		{.LEFT, .Left},
		{.RIGHT, .Right},
		{.A, .A},
		{.D, .D},
		{.SPACE, .Space},
		{.ESCAPE, .Escape},
		{.P, .P},
		{.RETURN, .Enter},
		{.I, .I},
		{.SELECT, .Select},
	}

	for expected in keys {
		event := window_key({scancode = expected.scancode, down = true})

		testing.expect(t, event.down)
		testing.expect_value(t, event.key, expected.key)
	}
	testing.expect_value(t, window_key({scancode = .TAB}).key, px.Key_Code.Tab)
}

@(test)
keeps_modifier_state_on_both_key_edges :: proc(t: ^testing.T) {
	modifiers := [?]sdl.Keymod{sdl.KMOD_ALT, sdl.KMOD_CTRL, sdl.KMOD_GUI, sdl.KMOD_SHIFT}

	for modifier, i in modifiers {
		for down in ([]bool{true, false}) {
			event := window_key({scancode = .SPACE, mod = modifier, down = down})

			testing.expect_value(t, event.down, down)
			testing.expect_value(t, event.key, px.Key_Code.Space)
			testing.expect(t, px.Key_Modifier(i) in event.modifiers)
		}
	}
}

@(test)
sensor_readings_match_browser_units_and_axis_order :: proc(t: ^testing.T) {
	sensor: sdl.Sensor
	devices := Sensors {
		gyroscope = &sensor,
		gyro_id = 1,
	}
	reading, ok := sensor_sample(&devices, {which = 1, data = {0, 0, 1, 0, 0, 0}})

	testing.expect(t, ok)
	testing.expect_value(t, reading.kind, px.Motion_Kind.Rotation_Rate)
	testing.expect(t, abs(reading.axes[0].? - 57.29578) < 0.001)
	testing.expect_value(t, reading.axes[1], Maybe(f32)(0))
	testing.expect_value(t, reading.axes[2], Maybe(f32)(0))
}

@(test)
pointer_positions_follow_window_scale_changes :: proc(t: ^testing.T) {
	cases := [?]struct {
		density, display: f32,
		width: i32,
	}{{1, 1, 400}, {1, 1.5, 600}, {1, 2, 800}, {2, 2, 400}, {2, 0, 400}}
	input: Window_Input
	defer delete(input.fingers)

	for sample in cases {
		width := sample.width
		coord := f32(width) / 4
		scale := window_scale(sample.density, sample.display)

		window_input_size(&input, {width, width / 2}, scale, {200, 200})

		// The 200-point square content starts 100 points into the 400-point window.
		mouse: sdl.Event

		mouse.motion = {
			type = .MOUSE_MOTION,
			x = coord,
			y = coord,
		}

		pointer, ok := window_pointer(&input, &mouse)

		testing.expect(t, ok)
		testing.expect_value(t, pointer.position, [2]f64{0, 100})

		pen: sdl.Event

		pen.ptouch = {
			type = .PEN_DOWN,
			which = 1,
			x = coord,
			y = coord,
			down = true,
		}
		pointer, ok = window_pointer(&input, &pen)

		testing.expect(t, ok)
		testing.expect_value(t, pointer.position, [2]f64{0, 100})

		pointer, ok = window_touch(&input, {type = .FINGER_DOWN, touchID = 1, fingerID = 1, x = 0.25, y = 0.5})

		testing.expect(t, ok)
		testing.expect_value(t, pointer.position, [2]f64{0, 100})

		clear(&input.fingers)

		wheel, wheel_ok := window_wheel(&input, {mouse_x = coord, mouse_y = coord, y = -1})

		testing.expect(t, wheel_ok)
		testing.expect_value(t, wheel.position, [2]f64{0, 100})
		testing.expect_value(t, wheel.delta, [2]f64{0, 40})
	}
}

@(test)
safe_window_fit_maps_touch_and_pixels_with_the_same_asymmetric_insets :: proc(t: ^testing.T) {
	input: Window_Input
	safe := px.Rect{{30, 10}, {360, 250}}

	window_input_size(&input, {420, 300}, window_scale(1, 1), {200, 200}, safe)
	defer delete(input.fingers)

	viewport := window_pixel_viewport(&input, input.placement, {840, 600})

	testing.expect_value(t, viewport, px.App_Pixel_Viewport{{170, 80}, {500, 500}})

	touch := sdl.TouchFingerEvent {
		type = .FINGER_DOWN,
		touchID = 1,
		fingerID = 2,
		x = 0.5,
		y = 0.5,
	}
	sample, ok := window_touch(&input, touch)

	testing.expect(t, ok && sample.inside)
	testing.expect_value(t, sample.position, [2]f64{100, 112})
}

@(test)
android_queue_keeps_lifecycle_events_and_discards_suspended_input :: proc(t: ^testing.T) {
	for kind in ([?]sdl.EventType{.KEY_DOWN, .MOUSE_WHEEL, .FINGER_UP, .SENSOR_UPDATE}) {
		event := sdl.Event {
			type = kind,
		}

		testing.expect(t, !android_keep_queued_event(nil, &event))
	}

	for kind in ([?]sdl.EventType{.QUIT, .WINDOW_PIXEL_SIZE_CHANGED, .RENDER_DEVICE_RESET}) {
		event := sdl.Event {
			type = kind,
		}

		testing.expect(t, android_keep_queued_event(nil, &event))
	}
}
