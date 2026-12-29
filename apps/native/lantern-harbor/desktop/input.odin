package main

import sdl "vendor:sdl3"

import harbor "../src"

Finger :: struct {
	device: sdl.TouchID,
	id: sdl.FingerID,
}

Input :: struct {
	app: ^harbor.App,
	cursor: ^sdl.Cursor,
	viewport: Fit,
	fingers: [dynamic]Finger,
}

handle_event :: proc(input: ^Input, event: ^sdl.Event) -> bool {
	#partial switch event.type {
	case .QUIT, .WINDOW_CLOSE_REQUESTED:
		return false
	case .WINDOW_RESIZED:
		input_resize(input, event.window.data1, event.window.data2)
	case .WINDOW_FOCUS_LOST, .WINDOW_HIDDEN, .WINDOW_MINIMIZED:
		harbor.app_blur(input.app)
		clear(&input.fingers)
		_ = sdl.SetCursor(sdl.GetDefaultCursor())
	case .WINDOW_MOUSE_LEAVE:
		send_pointer(input, .Leave, 0, {})
	case .MOUSE_MOTION:
		mouse := event.motion

		if mouse.which != sdl.TOUCH_MOUSEID {
			send_pointer(input, .Move, 0, {f64(mouse.x), f64(mouse.y)})
		}
	case .MOUSE_BUTTON_DOWN, .MOUSE_BUTTON_UP:
		mouse := event.button

		if mouse.which != sdl.TOUCH_MOUSEID && mouse.button == sdl.BUTTON_LEFT {
			send_pointer(input, .Down if mouse.down else .Up, 0, {f64(mouse.x), f64(mouse.y)})
		}
	case .FINGER_DOWN, .FINGER_MOTION, .FINGER_UP, .FINGER_CANCELED:
		handle_finger(input, event.tfinger)
	case .KEY_DOWN, .KEY_UP:
		handle_key(input.app, event.key)
	}

	return true
}

input_resize :: proc(input: ^Input, width, height: i32) {
	input.viewport = fit(width, height)
	harbor.app_touch_size(input.app, f32(input.viewport.scale))
}

send_pointer :: proc(input: ^Input, phase: harbor.Pointer_Phase, id: i32, window_pos: [2]f64) {
	view := input.viewport

	if view.scale <= 0 { return }

	pos := (window_pos - view.offset) / view.scale
	device: harbor.Pointer_Device = .Mouse if id == 0 else .Touch
	hover := harbor.app_pointer(input.app, {phase, id, pos.x, pos.y, device})

	_ = sdl.SetCursor(input.cursor if hover else sdl.GetDefaultCursor())
}

handle_finger :: proc(input: ^Input, event: sdl.TouchFingerEvent) {
	if event.touchID == sdl.MOUSE_TOUCHID { return }

	finger := Finger{event.touchID, event.fingerID}
	slot, available := find_finger(input.fingers[:], finger)

	phase: harbor.Pointer_Phase

	#partial switch event.type {
	case .FINGER_DOWN:
		if slot >= 0 || input.viewport.scale <= 0 { return }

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
	}

	if slot < 0 { return }

	// Each active SDL device/finger pair has a stable game ID. Mouse uses zero.
	pos := [2]f64{f64(event.x), f64(event.y)} * input.viewport.size

	send_pointer(input, phase, i32(slot + 1), pos)

	if phase == .Up || phase == .Cancel {
		input.fingers[slot] = {}
	}
}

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

handle_key :: proc(app: ^harbor.App, event: sdl.KeyboardEvent) {
	if event.down && (event.mod & (sdl.KMOD_ALT | sdl.KMOD_CTRL | sdl.KMOD_GUI)) != {} { return }

	key: harbor.Key

	#partial switch event.scancode {
	case .LEFT:
		key = .Left
	case .RIGHT:
		key = .Right
	case .A:
		key = .A
	case .D:
		key = .D
	case .SPACE:
		key = .Space
	case .ESCAPE:
		key = .Escape
	case .P:
		key = .P
	case .RETURN:
		key = .Enter
	case .I:
		key = .I
	case:
		return
	}
	harbor.app_key(app, key, event.down, event.repeat)
}
