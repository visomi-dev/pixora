package pixora

import "core:math"

// The app and each scene own independent keyboard and gesture state.
Input_View :: struct {
	events: Event_Bus(Input_Channel, Input_Notice),
	active: bool,
	since: u64,
	keys: [256]bit_set[Key_State],
	contacts: [dynamic]Gesture_Contact,
	last_gesture: Maybe(Gesture),
	initial_distance, previous_scale: f64,
}

@(private)
Key_State :: enum {
	Held,
	Pressed,
	Released,
}

// App-owned input. Use view for app-wide shortcuts and scene.input for scene-local input.
Input :: struct {
	view: Input_View,
	motion: Device_Motion,
	pointer: Pointer_Router,
	pending, frame: [dynamic]Queued_Input,
	sequence: u64,
	time_ms: f64,
	host_time: Maybe(f64),
}

@(private)
Queued_Input :: struct {
	event: Input_Event,
	sequence, motion_session: u64,
}

// Registers a synchronous notification. The view remains alive through delivery and the listener's
// scope remains alive through its callback. App close and scene transitions settle at frame boundaries.
input_on :: proc(
	view: ^Input_View,
	channel: Input_Channel,
	owner: Scope,
	data: ^$D,
	handler: proc(data: ^D, notice: Input_Notice) -> string,
) -> Event_Subscription {
	return event_on(&view.events, channel, owner, data, handler)
}

// True after a key goes down and until it goes up or the view loses input.
key_held :: proc(view: ^Input_View, key: Key_Code) -> bool { return input_key_state(view, key, .Held) }

// True for the frame in which a non-repeated key press was delivered.
key_pressed :: proc(view: ^Input_View, key: Key_Code) -> bool { return input_key_state(view, key, .Pressed) }

// True for the frame in which a held key was released. Blur clears state silently.
key_released :: proc(view: ^Input_View, key: Key_Code) -> bool { return input_key_state(view, key, .Released) }

@(private)
input_key_state :: proc(view: ^Input_View, key: Key_Code, state: Key_State) -> bool {
	return key != .Unknown && int(key) < len(view.keys) && state in view.keys[int(key)]
}

// Queues an event for the next input phase. Events queued during delivery wait for the following frame.
app_queue_input :: proc(app: ^App($Payload), event: Input_Event) {
	if app.closed || disposed(app.scope) { return }

	if _, sensor := event.(Motion_Event); sensor && !app.input.motion.active { return }

	app.input.sequence += 1
	append(&app.input.pending, Queued_Input{event, app.input.sequence, app.input.motion.session})
}

// Supplies the host clock in milliseconds, in the same time base as pointer events.
app_input_time :: proc(app: ^App($Payload), now_ms: f64) {
	app.input.host_time = now_ms
}

@(private)
input_view_init :: proc(view: ^Input_View, owner: Scope) {
	view.contacts.allocator = context.allocator
	event_bus_init(&view.events, owner)
	on_destroy(owner, view, proc(input: ^Input_View) {
		delete(input.contacts)
		input.contacts = nil
		input.active = false
	})
}

@(private)
input_activate :: proc(view: ^Input_View, active: bool, input: ^Input, report: ^string) {
	if view.active == active { return }

	view.active = active
	view.since = input.sequence + 1

	if !active { input_reset(view, report) }
}

@(private)
input_reset :: proc(view: ^Input_View, report: ^string) {
	view.keys = {}
	clear(&view.contacts)
	gesture_update_pair(view)
	view.last_gesture = nil
	store_scene_error(report, event_emit(&view.events, .Reset, Input_Reset{}))
}

@(private)
input_clear_edges :: proc(view: ^Input_View) {
	for &state in view.keys { state &= {.Held} }
}

@(private)
input_deliver :: proc(view: ^Input_View, event: Queued_Input, report: ^string) {
	if !view.active || event.sequence < view.since { return }

	#partial switch value in event.event {
	case Key_Event:
		input_key(view, value, report)
	case Pointer_Event:
		store_scene_error(report, event_emit(&view.events, .Pointer, value))

		if view.active { gesture_pointer(view, value, report) }
	case Input_Reset:
		input_reset(view, report)
	}
}

@(private)
input_key :: proc(view: ^Input_View, event: Key_Event, report: ^string) {
	key := int(event.key)

	if key == 0 || key >= len(view.keys) || event.repeat { return }

	state := &view.keys[key]

	if (.Held in state^) == event.down { return }

	if event.down {
		state^ += {.Held, .Pressed}
	} else {
		state^ -= {.Held}
		state^ += {.Released}
	}

	store_scene_error(report, event_emit(&view.events, .Key, event))
}

@(private)
app_input_flush :: proc(app: ^App($Payload), tick: App_Tick, lost_visibility: bool, report: ^string) {
	input := &app.input

	input_clock(input, tick.elapsed_ms)

	input.pending, input.frame = input.frame, input.pending
	defer clear(&input.frame)

	input_clear_edges(&input.view)
	for entry in app.scenes.entries { input_clear_edges(&entry.scene.input) }

	if lost_visibility { app_input_reset(app, report) }

	for event in input.frame {
		// The previous event can close a scene. Route this one without it.
		scene_reap(&app.scenes, report)

		if app.closed { return }

		_ = batch()

		app_input_deliver(app, event, tick.hidden, report)
	}

	if tick.hidden || app.closed { return }

	gesture_hold(&input.view, input.time_ms, report)
	for entry in app.scenes.entries {
		if app.closed { return }

		gesture_hold(&entry.scene.input, input.time_ms, report)
	}
}

@(private)
input_clock :: proc(input: ^Input, elapsed_ms: f64) {
	now, sampled := input.host_time.?

	input.host_time = nil

	if !sampled { now = input.time_ms + max(0, elapsed_ms) }

	if !math.is_nan(now) && !math.is_inf(now) { input.time_ms = max(now, input.time_ms) }
}

@(private)
app_input_deliver :: proc(app: ^App($Payload), event: Queued_Input, hidden: bool, report: ^string) {
	input := &app.input

	#partial switch value in event.event {
	case Motion_Event:
		motion_publish(&input.motion, value, event.motion_session)

		return
	case Motion_Permission:
		motion_set_permission(&input.motion, value)

		return
	}

	if hidden { return }

	#partial switch value in event.event {
	case Pointer_Event:
		ui_pointer_focus(&app.ui, app_ui_route(app), value, event.sequence)
		pointer_route_event(&input.pointer, value, event.sequence, report, app_ui_route(app))
	case Wheel_Event:
		scroll_wheel(app_ui_route(app), value, event.sequence)
	case Ui_Event:
		ui_handle(&app.ui, app_ui_route(app), value, event.sequence)
	case Key_Event:
		if ui_key(&app.ui, app_ui_route(app), value, event.sequence) { return }
	case Input_Reset:
		ui_focus(&app.ui, nil, false)
		pointer_reset(&input.pointer, report)
	}

	if app.closed { return }

	input_deliver(&input.view, event, report)
	for entry in app.scenes.entries {
		if app.closed { return }

		input_deliver(&entry.scene.input, event, report)
	}
}

@(private)
app_input_reset :: proc(app: ^App($Payload), report: ^string) {
	_ = batch()

	ui_focus(&app.ui, nil, false)
	pointer_reset(&app.input.pointer, report)

	if app.input.view.active { input_reset(&app.input.view, report) }

	for entry in app.scenes.entries {
		if entry.scene.input.active { input_reset(&entry.scene.input, report) }
	}
}
