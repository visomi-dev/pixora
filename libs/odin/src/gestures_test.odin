#+build !js

package pixora

import "core:testing"

import "../test_support"

@(private)
collect_gesture :: proc(p: ^Input_Probe, notice: Input_Notice) -> string {
	append(&p.gestures, notice.(Gesture))

	return ""
}

@(test)
gestures_use_viewport_units_and_event_time :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe

	input_test_setup(&p, t, {viewport = {.Fit, {320, 200}}, initial = {size = {800, 300}}})
	defer input_test_close(&p)

	view := &p.app.input.view

	input_on(view, .Gesture, p.app.scope, &p, collect_gesture)
	testing.expect(t, !gesture_touching(view) && gesture_latest(view) == nil)
	gesture_test_sample(&p, .Down, 1, {100, 100})
	gesture_test_sample(&p, .Up, 1, {310, 150})
	gesture_test_sample(&p, .Down, 2, {310, 150})
	gesture_test_sample(&p, .Up, 2, {310, 150})
	testing.expect_value(t, len(p.gestures), 0)
	input_tick(&p, 16)
	testing.expect_value(t, len(p.gestures), 1)
	testing.expect_value(t, gesture_latest(view), Maybe(Gesture)(Gesture{.Tap, {100, 100}, 0, 0}))

	swipes := [?]struct {
		delta: [2]f64,
		kind: Gesture_Kind,
		sign: f64,
	}{{{120, 0}, .Swipe_Right, 1}, {{-120, 0}, .Swipe_Left, -1}, {{0, 120}, .Swipe_Down, 1}, {{0, -120}, .Swipe_Up, -1}}

	for swipe, i in swipes {
		gesture_test_sample(&p, .Down, 2, {310, 150})
		gesture_test_sample(&p, .Up, 2, {310, 150} + swipe.delta)
		input_tick(&p, f64(32 + i * 16))
		gesture := gesture_latest(view).?

		testing.expect_value(t, gesture.kind, swipe.kind)
		testing.expect_value(t, gesture.velocity, 80 * swipe.sign)
	}
}

@(test)
hold_pinch_and_spread_publish_once_per_threshold_and_cancel_cleanly :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe

	input_test_setup(&p, t, {viewport = {.Fit, {320, 200}}, initial = {size = {800, 300}}})
	defer input_test_close(&p)

	view := &p.app.input.view

	input_on(view, .Gesture, p.app.scope, &p, collect_gesture)
	gesture_test_sample(&p, .Down, 2, {310, 150})
	input_tick(&p, 499)
	testing.expect(t, gesture_touching(view) && gesture_latest(view) == nil)
	input_tick(&p, 500)
	testing.expect_value(t, gesture_latest(view), Maybe(Gesture)(Gesture{.Long_Press, {100, 100}, 0, 0}))
	input_test_pointer(&p, {phase = .Up, id = 2, time_ms = 504, position = {100, 100}})
	input_tick(&p, 510)
	testing.expect(t, !gesture_touching(view))
	testing.expect_value(t, len(p.gestures), 1)
	touch_pair(&p)
	input_tick(&p, 550)
	testing.expect_value(t, len(p.gestures), 3)
	testing.expect_value(t, p.gestures[1], Gesture{.Pinch, {125, 100}, 0, 0.5})
	testing.expect_value(t, p.gestures[2], Gesture{.Spread, {175, 100}, 0, 1.5})
	app_queue_input(&p.app, Pointer_Event{phase = .Cancel, id = 2})
	app_queue_input(&p.app, Pointer_Event{phase = .Cancel, id = 3})
	input_tick(&p, 560)
	testing.expect(t, !gesture_touching(view) && gesture_latest(view) == nil)
}

@(private)
touch_pair :: proc(p: ^Input_Probe) {
	input_test_pointer(p, {phase = .Down, id = 2, position = {100, 100}, time_ms = 515})
	input_test_pointer(p, {phase = .Down, id = 3, position = {200, 100}, time_ms = 516})
	input_test_pointer(p, {phase = .Move, id = 3, position = {195, 100}, time_ms = 517})
	input_test_pointer(p, {phase = .Move, id = 3, position = {150, 100}, time_ms = 518})
	input_test_pointer(p, {phase = .Move, id = 3, position = {250, 100}, time_ms = 519})
}

@(private)
gesture_test_sample :: proc(p: ^Input_Probe, phase: Pointer_Phase, id: i32, surface: [2]f64) {
	event, ok := viewport_pointer(&p.app.viewport, {phase = phase, id = id, position = surface, device = .Touch})

	testing.expect(p.t, ok)
	app_queue_input(&p.app, event)
}
