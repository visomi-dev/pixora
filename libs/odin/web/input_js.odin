#+build js

package web

import "core:math"

import px "pixora:src"

foreign import browser "pixora"

@(private)
Web_Input_Kind :: enum {
	Key = 1,
	Pointer,
	Reset,
	Motion,
	Permission,
	Wheel,
	Control,
}

foreign browser {
	@(private)
	next_input :: proc "c" (words: ^[9]f64) -> bool ---

	@(private)
	input_time :: proc "c" () -> f64 ---

	@(private)
	sync_motion :: proc "c" (active: bool, session: f64) ---

	@(private)
	pointer_cursor :: proc "c" (show: bool) ---
}

@(private)
drain_input :: proc(app: ^px.App($Payload)) {
	motion := &app.input.motion

	sync_motion(motion.active, f64(px.motion_session(motion)))
	px.app_input_time(app, input_time())

	words: [9]f64

	for next_input(&words) {
		dispatch_input(app, words)
	}
}

@(private)
dispatch_input :: proc(app: ^px.App($Payload), words: [9]f64) {
	kind := Web_Input_Kind(words[0])

	switch kind {
	case .Key:
		px.app_queue_input(
			app,
			px.Key_Event {
				key = px.Key_Code(words[2]),
				down = words[1] != 0,
				repeat = words[4] != 0,
				modifiers = transmute(bit_set[px.Key_Modifier])u8(words[3]),
			},
		)
	case .Pointer:
		sample := px.Pointer_Event {
			phase = px.Pointer_Phase(words[1]),
			id = i32(words[2]),
			position = {words[3], words[4]},
			device = px.Pointer_Device(words[5]),
			time_ms = words[6],
		}
		placement := px.viewport_placement({words[7], words[8]}, app.viewport.design)

		if event, ok := px.pointer_in_placement(placement, sample); ok { px.app_queue_input(app, event) }
	case .Reset:
		px.app_queue_input(app, px.Input_Reset{})
	case .Motion:
		if words[2] == f64(px.motion_session(&app.input.motion)) {
			px.app_queue_input(app, web_motion(px.Motion_Kind(words[1]), {words[3], words[4], words[5]}))
		}
	case .Permission:
		px.app_queue_input(app, px.Motion_Permission(words[1]))
	case .Wheel:
		placement := px.viewport_placement({words[7], words[8]}, app.viewport.design)
		sample := px.Wheel_Event {
			position = {words[3], words[4]},
			delta = {words[5], words[6]},
			pages = words[1] != 0,
			control = words[2] != 0,
		}

		if event, ok := px.wheel_in_placement(placement, sample); ok { px.app_queue_input(app, event) }
	case .Control:
		id := (u64(words[3]) << 32) | u64(words[2])

		px.app_queue_input(app, px.Ui_Event{px.Ui_Event_Kind(words[1]), id})
	}
}

@(private)
web_motion :: proc(kind: px.Motion_Kind, values: [3]f64) -> px.Motion_Event {
	sample := px.Motion_Event {
		kind = kind,
	}

	for value, i in values {
		if !math.is_nan(value) && !math.is_inf(value) { sample.axes[i] = f32(value) }
	}

	return sample
}
