#+build !js

package pixora

import "core:testing"

import "../test_support"

@(test)
virtual_controls_keep_independent_touch_contacts_and_clamp_travel :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	pad: Virtual_Gamepad

	input_test_setup(&p, t, {initial = {size = {420, 300}}})
	defer input_test_close(&p)

	virtual_gamepad_create(&pad, p.app.root, {100, 60, nil})
	pad.root.x, pad.root.y = 50, 80
	touch_control(&p, .Down, 2, {100, 130})
	touch_control(&p, .Move, 2, {103, 130})
	input_tick(&p, 16)
	testing.expect(t, pad.joystick.direction.axes == {} && pad.joystick.direction.magnitude > 0)
	touch_control(&p, .Move, 2, {170, 130})
	touch_control(&p, .Down, 3, {192, 110})
	touch_control(&p, .Down, 4, {192, 110})
	touch_control(&p, .Down, 5, {261, 110})
	touch_control(&p, .Down, 6, {192, 179})
	touch_control(&p, .Down, 7, {261, 179})
	input_tick(&p, 32)
	testing.expect_value(t, pad.joystick.direction, Joystick_Direction{{1, 0}, 0, 1})

	for name in ([]string{"fire", "jump", "action1", "action2"}) {
		testing.expect(t, virtual_gamepad_pressed(&pad, name))
	}

	touch_control(&p, .Up, 3, {192, 110})
	touch_control(&p, .Cancel, 2, {170, 130})
	input_tick(&p, 48)
	testing.expect(t, virtual_gamepad_pressed(&pad, "fire"))
	testing.expect_value(t, pad.joystick.direction, Joystick_Direction{})
	app_queue_input(&p.app, Input_Reset{})
	input_tick(&p, 64)
	testing.expect(t, !virtual_gamepad_pressed(&pad, "fire"))
}

@(test)
reconfiguring_virtual_buttons_preserves_retained_names :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	pad: Virtual_Gamepad
	button: Virtual_Button
	stick: Virtual_Joystick

	input_test_setup(&p, t, {initial = {size = {420, 300}}})
	defer input_test_close(&p)

	virtual_gamepad_create(&pad, p.app.root)
	virtual_button_create(&button, p.app.root)
	virtual_joystick_create(&stick, p.app.root)
	button.root.x = 250
	stick.root.x = 330

	testing.expect(t, virtual_gamepad_configure(&pad, {{name = "fire"}}))
	touch_control(&p, .Down, 2, {117, 25})
	touch_control(&p, .Down, 3, {275, 25})
	touch_control(&p, .Down, 4, {370, 40})
	touch_control(&p, .Move, 4, {370, 100})
	input_tick(&p, 16)
	testing.expect(t, virtual_gamepad_pressed(&pad, "fire"))
	testing.expect(t, peek(button.pressed))
	testing.expect_value(t, stick.direction.axes, Vec2{0, 1})
	testing.expect(t, !virtual_gamepad_configure(&pad, {{name = "fire"}, {name = "fire"}}))
	testing.expect(t, virtual_gamepad_pressed(&pad, "fire"))
	testing.expect(t, virtual_gamepad_configure(&pad, {{name = "fire"}, {name = "dash"}}))
	touch_control(&p, .Down, 5, {174.5, 25})
	input_tick(&p, 32)
	testing.expect(t, virtual_gamepad_configure(&pad, {{name = "dash", color = Color(0x3f876b)}}))
	testing.expect(t, !virtual_gamepad_pressed(&pad, "fire") && virtual_gamepad_pressed(&pad, "dash"))
	testing.expect(t, virtual_gamepad_configure(&pad, {}))
	testing.expect(t, !virtual_gamepad_pressed(&pad, "dash"))
	virtual_gamepad_destroy(&pad)
	virtual_gamepad_destroy(&pad)
	testing.expect(t, !virtual_gamepad_pressed(&pad, "dash"))
	app_queue_input(&p.app, Input_Reset{})
	input_tick(&p, 48)
	testing.expect(t, !peek(button.pressed))
	testing.expect_value(t, stick.direction, Joystick_Direction{})
}

@(private)
touch_control :: proc(p: ^Input_Probe, phase: Pointer_Phase, id: i32, pos: [2]f64) {
	input_test_pointer(p, {phase = phase, id = id, position = pos, device = .Touch})
}
