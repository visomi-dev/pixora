package main

import "core:testing"
import sdl "vendor:sdl3"

import harbor "../src"

@(test)
finger_ids_follow_device_and_finger_pairs :: proc(t: ^testing.T) {
	input := Input {
		viewport = fit(420, 740),
	}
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
	input := Input {
		viewport = fit(420, 740),
	}
	defer delete(input.fingers)

	expect_finger(t, &input, {.FINGER_DOWN, sdl.MOUSE_TOUCHID, 21, 0, .Down, false})
	input.viewport = fit(0, 740)
	expect_finger(t, &input, {.FINGER_DOWN, 7, 21, 0, .Down, false})
	testing.expect_value(t, len(input.fingers), 0)
}

Finger_Case :: struct {
	event: sdl.EventType,
	device: sdl.TouchID,
	finger: sdl.FingerID,
	id: i32,
	phase: harbor.Pointer_Phase,
	accepted: bool,
}

expect_finger :: proc(t: ^testing.T, input: ^Input, sample: Finger_Case, loc := #caller_location) {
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
	wide := fit(1260, 740)
	tall := fit(840, 1680)

	testing.expect_value(t, wide.size, [2]f64{1260, 740})
	testing.expect_value(t, wide.scale, 1)
	testing.expect_value(t, wide.offset, [2]f64{420, 0})
	testing.expect_value(t, fit_position(wide, {630, 370}), [2]f64{210, 370})
	testing.expect_value(t, fit_position(wide, {400, 0}), [2]f64{-20, 0})
	testing.expect_value(t, tall.size, [2]f64{840, 1680})
	testing.expect_value(t, tall.scale, 2)
	testing.expect_value(t, tall.offset, [2]f64{0, 100})
	testing.expect_value(t, fit_position(tall, {840, 1580}), [2]f64{420, 740})
	testing.expect_value(t, fit(420, 0).scale, 0)
}

@(test)
maps_supported_scancodes :: proc(t: ^testing.T) {
	keys := [?]struct {
		scancode: sdl.Scancode,
		key: harbor.Key,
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
	}

	for expected in keys {
		key, ok := map_key({scancode = expected.scancode, down = true})

		testing.expect(t, ok)
		testing.expect_value(t, key, expected.key)
	}
	_, unknown := map_key({scancode = .TAB, down = true})

	testing.expect(t, !unknown)
}

@(test)
blocks_shortcut_presses_but_keeps_key_releases :: proc(t: ^testing.T) {
	modifiers := [?]sdl.Keymod{sdl.KMOD_ALT, sdl.KMOD_CTRL, sdl.KMOD_GUI}

	for modifier in modifiers {
		_, down := map_key({scancode = .SPACE, mod = modifier, down = true})
		key, up := map_key({scancode = .SPACE, mod = modifier})

		testing.expect(t, !down && up)
		testing.expect_value(t, key, harbor.Key.Space)
	}
	_, shift := map_key({scancode = .SPACE, mod = sdl.KMOD_SHIFT, down = true})

	testing.expect(t, shift)
}
