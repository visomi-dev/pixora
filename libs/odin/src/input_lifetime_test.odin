#+build !js

package pixora

import "core:testing"

import "../test_support"

@(private)
Lifetime_Probe :: struct {
	t: ^testing.T,
	object, child: ^Object,
	scope: Scope,
	readings, cancels: int,
	key: Input_Channel,
}

@(private)
lifetime_read :: proc(probe: ^Lifetime_Probe) {
	testing.expect_value(probe.t, probe.object.scope, probe.scope)
	testing.expect(probe.t, !disposed(probe.scope))
	testing.expect(probe.t, probe.child.parent == probe.object)
	probe.readings += 1
}

@(private)
lifetime_destroy :: proc(probe: ^Lifetime_Probe, _: Pointer_Sample) -> string {
	destroy(probe.object)
	lifetime_read(probe)

	return ""
}

@(private)
lifetime_observe :: proc(probe: ^Lifetime_Probe, sample: Pointer_Sample) -> string {
	lifetime_read(probe)

	if sample.phase == .Cancel {
		testing.expect(probe.t, !pointer_pressed(probe.object))
		testing.expect_value(probe.t, sample.id, i32(1))
		probe.cancels += 1
	}

	return ""
}

@(private)
check_pointer_lifetime :: proc(t: ^testing.T, phase: Pointer_Notice) {
	context.allocator = test_support.heap_allocator(t)

	input: Input_Probe

	input_test_setup(&input, t)
	defer input_test_close(&input)

	object := object_add(input.app.root, .Graphics)
	child := object_add(object)
	probe := Lifetime_Probe {
		t = t,
		object = object,
		child = child,
		scope = object.scope,
	}

	rect(&object.graphics, 10, 10, 40, 40)
	fill(&object.graphics, 0xffffff)
	pointer_on(object, phase, input.app.scope, &probe, lifetime_destroy)
	pointer_on(object, phase, object.scope, &probe, lifetime_observe)

	if phase != .Cancel { pointer_on(object, .Cancel, object.scope, &probe, lifetime_observe) }

	input_test_pointer(&input, {phase = .Down, id = 1, position = {20, 20}, device = .Mouse})
	deliver_pointer_phase(&input, phase)
	input_tick(&input, 16)
	testing.expect(t, disposed(probe.scope))
	cancelled_on_destroy := phase == .Start || phase == .Move || phase == .Leave

	testing.expect_value(t, probe.readings, 3 if cancelled_on_destroy else 2)
	testing.expect_value(t, probe.cancels, 1 if cancelled_on_destroy || phase == .Cancel else 0)
}

@(private)
deliver_pointer_phase :: proc(input: ^Input_Probe, phase: Pointer_Notice) {
	#partial switch phase {
	case .Move:
		input_test_pointer(input, {phase = .Move, id = 1, position = {24, 20}, device = .Mouse})
	case .Leave:
		app_queue_input(&input.app, Pointer_Event{phase = .Leave, id = 1, device = .Mouse})
	case .End, .Tap:
		input_test_pointer(input, {phase = .Up, id = 1, position = {20, 20}, device = .Mouse})
	case .Cancel:
		app_queue_input(&input.app, Input_Reset{})
	}
}

@(test)
pointer_enter_keeps_the_target_alive :: proc(t: ^testing.T) { check_pointer_lifetime(t, .Enter) }

@(test)
pointer_leave_keeps_the_target_alive :: proc(t: ^testing.T) { check_pointer_lifetime(t, .Leave) }

@(test)
pointer_start_keeps_the_target_alive :: proc(t: ^testing.T) { check_pointer_lifetime(t, .Start) }

@(test)
pointer_move_keeps_the_target_alive :: proc(t: ^testing.T) { check_pointer_lifetime(t, .Move) }

@(test)
pointer_end_keeps_the_target_alive :: proc(t: ^testing.T) { check_pointer_lifetime(t, .End) }

@(test)
pointer_tap_keeps_the_target_alive :: proc(t: ^testing.T) { check_pointer_lifetime(t, .Tap) }

@(test)
pointer_cancel_keeps_the_target_alive :: proc(t: ^testing.T) { check_pointer_lifetime(t, .Cancel) }

@(private)
destroy_control :: proc(object: ^Object, _: Pointer_Sample) -> string {
	destroy(object)

	return ""
}

@(test)
virtual_button_can_be_destroyed_by_a_start_listener :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	button: Virtual_Button

	input_test_setup(&p, t)
	defer input_test_close(&p)

	virtual_button_create(&button, p.app.root)
	scope := button.root.scope

	pointer_on(button.root, .Start, p.app.scope, button.root, destroy_control)
	touch_control(&p, .Down, 1, {25, 25})
	input_tick(&p, 16)
	testing.expect(t, disposed(scope))
}

@(test)
virtual_button_can_be_destroyed_by_its_pressed_effect :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	button: Virtual_Button

	input_test_setup(&p, t)
	defer input_test_close(&p)

	virtual_button_create(&button, p.app.root)
	probe := Lifetime_Probe {
		t = t,
		object = button.root,
		child = button.root.first_child,
		scope = button.root.scope,
	}
	Data :: struct {
		probe: ^Lifetime_Probe,
		button: ^Virtual_Button,
	}
	data := Data{&probe, &button}

	effect(button.root.scope, &data, proc(data: ^Data) {
		if !get(data.button.pressed) { return }

		destroy(data.button.root)
		lifetime_read(data.probe)
	})
	touch_control(&p, .Down, 1, {25, 25})
	input_tick(&p, 16)
	testing.expect(t, disposed(probe.scope))
	testing.expect_value(t, probe.readings, 1)
}

@(test)
virtual_joystick_can_be_destroyed_by_a_start_listener :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	stick: Virtual_Joystick

	input_test_setup(&p, t)
	defer input_test_close(&p)

	virtual_joystick_create(&stick, p.app.root)
	scope := stick.root.scope

	pointer_on(stick.root, .Start, p.app.scope, stick.root, destroy_control)
	touch_control(&p, .Down, 1, {44, 40})
	input_tick(&p, 16)
	testing.expect(t, disposed(scope))
	testing.expect_value(t, stick.direction, Joystick_Direction{})
}

@(test)
gamepad_can_be_destroyed_from_its_joystick :: proc(t: ^testing.T) { check_gamepad_lifetime(t, true) }

@(test)
gamepad_can_be_destroyed_from_its_button :: proc(t: ^testing.T) { check_gamepad_lifetime(t, false) }

@(private)
check_gamepad_lifetime :: proc(t: ^testing.T, joystick: bool) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	pad: Virtual_Gamepad

	input_test_setup(&p, t)
	defer input_test_close(&p)

	virtual_gamepad_create(&pad, p.app.root)
	target := pad.root.first_child

	if !joystick { target = target.next }

	pointer_on(target, .Start, p.app.scope, &pad, proc(pad: ^Virtual_Gamepad, _: Pointer_Sample) -> string {
		virtual_gamepad_destroy(pad)

		return ""
	})
	touch_control(&p, .Down, 1, {40, 40} if joystick else {117, 25})
	input_tick(&p, 16)
	testing.expect(t, pad.root == nil)
}

@(test)
bus_owner_heap_storage_survives_its_own_listener :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	root := scope_create()
	defer dispose(root)

	object := object_create(root)
	child := object_add(object)
	probe := Lifetime_Probe {
		t = t,
		object = object,
		child = child,
		scope = object.scope,
	}
	bus := new(Event_Bus(bool, bool))

	on_destroy(object.scope, bus, proc(bus: ^Event_Bus(bool, bool)) { free(bus) })
	event_bus_init(bus, object.scope)
	event_on(bus, true, root, &probe, proc(probe: ^Lifetime_Probe, _: bool) -> string {
		destroy(probe.object)
		lifetime_read(probe)

		return ""
	})
	event_on(bus, true, object.scope, &probe, proc(probe: ^Lifetime_Probe, _: bool) -> string {
		lifetime_read(probe)

		return ""
	})
	event_emit(bus, true, true)
	testing.expect(t, disposed(probe.scope))
	testing.expect_value(t, probe.readings, 2)
}

@(test)
bus_listener_can_destroy_its_own_object_while_the_bus_stays_open :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	root := scope_create()
	defer dispose(root)

	object := object_create(root)
	probe := Lifetime_Probe {
		t = t,
		object = object,
		child = object_add(object),
		scope = object.scope,
	}
	bus: Event_Bus(bool, bool)

	event_bus_init(&bus, root)
	event_on(&bus, true, object.scope, &probe, proc(probe: ^Lifetime_Probe, _: bool) -> string {
		destroy(probe.object)
		lifetime_read(probe)

		return ""
	})
	event_on(&bus, true, root, &probe, proc(probe: ^Lifetime_Probe, _: bool) -> string {
		testing.expect(probe.t, disposed(probe.scope))
		probe.readings += 1

		return ""
	})
	event_emit(&bus, true, true)
	event_emit(&bus, true, true)
	testing.expect_value(t, probe.readings, 3)
}

@(test)
keyboard_listener_can_dispose_its_scene :: proc(t: ^testing.T) { check_scene_input_lifetime(t, .Key) }

@(test)
gesture_listener_can_dispose_its_scene :: proc(t: ^testing.T) { check_scene_input_lifetime(t, .Gesture) }

@(test)
raw_pointer_listener_can_dispose_its_view :: proc(t: ^testing.T) { check_scene_input_lifetime(t, .Pointer) }

@(private)
check_scene_input_lifetime :: proc(t: ^testing.T, channel: Input_Channel) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	probe := Lifetime_Probe {
		t = t,
		key = channel,
	}

	input_test_setup(&p, t)
	defer input_test_close(&p)

	scene_register(&p.app.scenes, "demo", &probe, lifetime_scene_setup)
	scene_go_to(&p.app.scenes, "demo", 0)
	input_tick(&p, 0)

	if channel == .Key {
		app_queue_input(&p.app, Key_Event{key = .A, down = true})
	} else {
		touch_control(&p, .Down, 1, {20, 20})
		touch_control(&p, .Up, 1, {20, 20})
	}

	input_tick(&p, 16)
	testing.expect(t, disposed(probe.scope))
	testing.expect_value(t, probe.readings, 1)
	input_tick(&p, 32)
	testing.expect_value(t, len(scene_stack(&p.app.scenes)), 0)
}

@(private)
lifetime_scene_setup :: proc(probe: ^Lifetime_Probe, scene: ^Scene, hook: int) -> string {
	probe.object, probe.scope = scene.root, scene.scope
	probe.child = object_add(scene.root)

	if hook == 1 {
		scene_on(scene, .Enter, probe, lifetime_scene_hook)
	} else {
		input_on(&scene.input, probe.key, scene.scope, probe, proc(probe: ^Lifetime_Probe, _: Input_Notice) -> string {
			dispose(probe.scope)
			testing.expect(probe.t, probe.child.parent == probe.object)
			probe.readings += 1

			return ""
		})
	}

	return ""
}

@(private)
lifetime_scene_hook :: proc(probe: ^Lifetime_Probe) -> string {
	dispose(probe.scope)
	testing.expect(probe.t, probe.child.parent == probe.object)
	probe.readings += 1

	return ""
}

@(test)
scene_enter_can_dispose_its_scene :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	probe := Lifetime_Probe {
		t = t,
	}

	input_test_setup(&p, t)
	defer input_test_close(&p)

	scene_register(&p.app.scenes, "demo", &probe, lifetime_scene_setup)
	scene_go_to(&p.app.scenes, "demo", 1)
	input_tick(&p, 0)
	testing.expect(t, disposed(probe.scope))
	testing.expect_value(t, probe.readings, 1)
	input_tick(&p, 16)
	testing.expect_value(t, len(scene_stack(&p.app.scenes)), 0)
}

@(test)
scene_storage_survives_removal_during_an_owned_effect :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	overlay: ^Scene

	input_test_setup(&p, t)
	defer input_test_close(&p)

	scene_register(&p.app.scenes, "demo", &overlay, proc(capture: ^^Scene, scene: ^Scene, _: int) -> string {
		capture^ = scene

		return ""
	})
	scene_go_to(&p.app.scenes, "demo", 0)
	input_tick(&p, 0)
	scene_push(&p.app.scenes, "demo", 0)
	input_tick(&p, 16)
	owner := overlay.scope
	Probe :: struct {
		t: ^testing.T,
		input: ^Input_Probe,
		scene: ^Scene,
		owner: Scope,
	}
	probe := Probe{t, &p, overlay, owner}

	effect(owner, &probe, proc(probe: ^Probe) {
		scene_pop(&probe.input.app.scenes)
		input_tick(probe.input, 32)
		testing.expect_value(probe.t, probe.scene.scope, probe.owner)
		testing.expect_value(probe.t, probe.scene.root.scope, probe.scene.root_scope)
	})
	testing.expect(t, disposed(owner))
	testing.expect_value(t, len(scene_stack(&p.app.scenes)), 1)
}
