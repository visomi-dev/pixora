#+build !js

package pixora

import "core:testing"

import "../test_support"

@(private)
Input_Probe :: struct {
	app: App(int),
	t: ^testing.T,
	submits: int,
	keys: [dynamic]Key_Event,
	gestures: [dynamic]Gesture,
	routes: [3]^Scene,
	key_calls: [3]int,
	last_update: bool,
}

@(private)
input_test_setup :: proc(p: ^Input_Probe, t: ^testing.T, options := App_Options{initial = {size = {320, 240}}}) {
	p.t = t
	testing.expect(t, app_create(&p.app, options))
}

@(private)
input_test_close :: proc(p: ^Input_Probe) {
	app_destroy(&p.app)
	delete(p.keys)
	delete(p.gestures)
}

@(private)
input_tick :: proc(p: ^Input_Probe, now: f64, hidden := false) {
	app_input_time(&p.app, now)

	result := app_run(&p.app, {0, hidden}, p, proc(p: ^Input_Probe, _: App_Render) -> bool {
		p.submits += 1

		return true
	})

	testing.expect_value(p.t, result.scene_error, "")
}

@(private)
input_test_pointer :: proc(p: ^Input_Probe, event: Pointer_Event) {
	sample := event

	sample.inside = true
	app_queue_input(&p.app, sample)
}

@(private)
observe_keys :: proc(p: ^Input_Probe, notice: Input_Notice) -> string {
	event := notice.(Key_Event)
	view := &p.app.input.view

	append(&p.keys, event)
	testing.expect_value(p.t, key_held(view, event.key), event.down)

	if event.key == .A && event.down { app_queue_input(&p.app, Key_Event{key = .B, down = true}) }

	return ""
}

@(test)
keyboard_edges_are_ordered_and_input_alone_keeps_the_frame_idle :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	probe: Input_Probe

	input_test_setup(&probe, t)
	defer input_test_close(&probe)

	app := &probe.app
	view := &app.input.view
	scope := create_child(app.scope)

	input_on(view, .Key, scope, &probe, observe_keys)
	input_tick(&probe, 0)
	app_queue_input(app, Key_Event{key = .A, down = true})
	app_queue_input(app, Key_Event{key = .A, down = true})
	app_queue_input(app, Key_Event{key = .A, down = true, repeat = true})
	app_queue_input(app, Key_Event{key = .A})
	testing.expect(t, !key_held(view, .A) && len(probe.keys) == 0)
	input_tick(&probe, 16)
	testing.expect(t, !key_held(view, .A) && key_pressed(view, .A) && key_released(view, .A))
	testing.expect(t, !key_held(view, .B))
	testing.expect_value(t, len(probe.keys), 2)
	input_tick(&probe, 32)
	testing.expect(t, !key_pressed(view, .A) && !key_released(view, .A) && key_held(view, .B))
	dispose(scope)
	app_queue_input(app, Input_Reset{})
	app_queue_input(app, Key_Event{key = .B})
	input_tick(&probe, 48)
	testing.expect(t, !key_held(view, .B) && !key_released(view, .B))
	testing.expect_value(t, len(probe.keys), 3)
	testing.expect_value(t, probe.submits, 1)
}

@(private)
setup_input_scene :: proc(p: ^Input_Probe, scene: ^Scene, index: int) -> string {
	p.routes[index] = scene
	input_on(&scene.input, .Key, scene.scope, &p.key_calls[index], proc(count: ^int, _: Input_Notice) -> string {
		count^ += 1

		return ""
	})
	scene_on_update(scene, p, input_scene_update)

	return ""
}

@(private)
input_scene_update :: proc(p: ^Input_Probe, _: f64) -> string {
	p.last_update = key_held(&p.app.input.view, .Right)

	return ""
}

@(test)
modal_routes_only_to_the_top_and_invalidates_captured_events :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe

	input_test_setup(&p, t)
	defer input_test_close(&p)

	app := &p.app

	scene_register(&app.scenes, "scene", &p, setup_input_scene)
	scene_go_to(&app.scenes, "scene", 0)
	input_tick(&p, 0)
	scene_push(&app.scenes, "scene", 1)
	input_tick(&p, 16)
	app_queue_input(app, Key_Event{key = .Right, down = true})
	input_test_pointer(&p, {phase = .Down, id = 1, position = {20, 20}, time_ms = 30})
	input_tick(&p, 32)
	testing.expect(t, p.last_update && key_held(&p.routes[0].input, .Right) && key_held(&p.routes[1].input, .Right))
	testing.expect(t, gesture_touching(&p.routes[0].input))
	app_queue_input(app, Key_Event{key = .A, down = true})
	scene_push(&app.scenes, "scene", 2, modal = true)
	input_tick(&p, 48)
	testing.expect(t, !key_held(&app.input.view, .Right) && !key_held(&p.routes[0].input, .Right))
	testing.expect(t, !gesture_touching(&p.routes[0].input))
	testing.expect_value(t, p.key_calls, [3]int{1, 1, 0})
	app_queue_input(app, Key_Event{key = .B, down = true})
	input_tick(&p, 64)
	testing.expect(t, key_held(&p.routes[2].input, .B))
	scene_push(&app.scenes, "scene", 1)
	input_tick(&p, 80)
	testing.expect(t, !key_held(&p.routes[2].input, .B))
	app_queue_input(app, Key_Event{key = .C, down = true})
	input_tick(&p, 96)
	testing.expect_value(t, p.key_calls, [3]int{1, 2, 1})
	testing.expect(t, key_held(&p.routes[1].input, .C))
	scene_pop(&app.scenes)
	input_tick(&p, 112)
	scene_pop(&app.scenes)
	input_tick(&p, 128)
	app_queue_input(app, Key_Event{key = .Right, down = true})
	input_tick(&p, 144)
	testing.expect(t, p.last_update && key_held(&p.routes[0].input, .Right))
	input_tick(&p, 160, hidden = true)
	testing.expect(t, !key_held(&p.routes[0].input, .Right))
}

@(test)
motion_requires_grant_and_drops_stale_sessions :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe

	input_test_setup(&p, t)
	defer input_test_close(&p)

	device := &p.app.input.motion
	reading := Motion_Event{.Rotation_Rate, {1, nil, 3}}

	testing.expect_value(t, peek(device.permission), Motion_Permission.Unavailable)
	testing.expect(t, !motion_start(device))
	app_queue_input(&p.app, Motion_Permission.Prompt)
	input_tick(&p, 0)
	testing.expect(t, !motion_start(device))
	app_queue_input(&p.app, Motion_Permission.Denied)
	input_tick(&p, 16)
	testing.expect_value(t, peek(device.permission), Motion_Permission.Denied)
	testing.expect(t, !motion_start(device))
	app_queue_input(&p.app, Motion_Permission.Granted)
	input_tick(&p, 32)
	testing.expect(t, motion_start(device) && motion_start(device))
	app_queue_input(&p.app, reading)
	testing.expect_value(t, device.readings[.Rotation_Rate], Motion_Vector{})
	input_tick(&p, 48)
	testing.expect_value(t, device.readings[.Rotation_Rate], reading.axes)
	app_queue_input(&p.app, Motion_Event{.Rotation_Rate, {4, 5, 6}})
	motion_stop(device)
	testing.expect(t, motion_start(device))
	input_tick(&p, 64)
	testing.expect_value(t, device.readings[.Rotation_Rate], reading.axes)
	app_destroy(&p.app)
	motion_stop(device)
	testing.expect(t, !motion_start(device))
}

@(test)
activation_key_releases_reach_input_after_button_focus :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	button: Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	button_create(&button, game.app.root, {panel = {size = {60, 30}}}, &game, ui_test_activate)
	ui_test_frame(&game)
	id := ui_controls(&game.app.ui)[0].id

	for key in ([3]Key_Code{.Space, .Enter, .Numpad_Enter}) {
		app_queue_input(&game.app, Ui_Event{.Blur, id})
		app_queue_input(&game.app, Key_Event{key = key, down = true})
		ui_test_frame(&game)
		testing.expect(t, key_held(&game.app.input.view, key))
		app_queue_input(&game.app, Ui_Event{.Focus, id})
		app_queue_input(&game.app, Key_Event{key = key})
		ui_test_frame(&game)
		testing.expectf(t, !key_held(&game.app.input.view, key), "%v remained held", key)
		testing.expectf(t, key_released(&game.app.input.view, key), "%v release was dropped", key)
	}

	testing.expect_value(t, game.taps, 0)
}

@(test)
space_held_before_tab_focus_can_be_released_without_activation :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	button: Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	button_create(&button, game.app.root, {panel = {size = {60, 30}}}, &game, ui_test_activate)
	ui_test_frame(&game)
	app_queue_input(&game.app, Key_Event{key = .Space, down = true})
	ui_test_frame(&game)
	testing.expect(t, key_held(&game.app.input.view, .Space))
	ui_test_key(&game, .Tab)
	testing.expect(t, button.focused)
	app_queue_input(&game.app, Key_Event{key = .Space})
	ui_test_frame(&game)
	testing.expect(t, !key_held(&game.app.input.view, .Space))
	testing.expect(t, key_released(&game.app.input.view, .Space))
	testing.expect_value(t, game.taps, 0)
}
