package pixora

import "core:math"

// The recognized single-contact and two-contact gestures.
Gesture_Kind :: enum {
	Tap,
	Long_Press,
	Swipe_Left,
	Swipe_Right,
	Swipe_Up,
	Swipe_Down,
	Pinch,
	Spread,
}

// A logical viewport sample. Swipes set signed velocity in units/ms. Pinch and spread set scale.
Gesture :: struct {
	kind: Gesture_Kind,
	position: [2]f64,
	velocity, scale: f64,
}

@(private)
Gesture_Contact :: struct {
	id: i32,
	start, current: [2]f64,
	time_ms: f64,
	consumed: bool,
}

@(private)
SWIPE_DISTANCE :: 50

@(private)
HOLD_MS :: 500

// Reports whether the view has one or more tracked contacts.
gesture_touching :: proc(view: ^Input_View) -> bool { return len(view.contacts) > 0 }

// Borrows the latest result by value. Reset or cancellation clears it.
gesture_latest :: proc(view: ^Input_View) -> Maybe(Gesture) { return view.last_gesture }

@(private)
gesture_distance :: proc(a, b: [2]f64) -> f64 {
	delta := a - b

	return math.sqrt(delta.x * delta.x + delta.y * delta.y)
}

@(private)
gesture_emit :: proc(view: ^Input_View, event: Gesture, report: ^string) {
	view.last_gesture = event
	store_scene_error(report, event_emit(&view.events, .Gesture, event))
}

@(private)
gesture_update_pair :: proc(view: ^Input_View) {
	view.initial_distance = 0
	view.previous_scale = 1

	if len(view.contacts) == 2 {
		view.initial_distance = gesture_distance(view.contacts[0].current, view.contacts[1].current)
	}
}

@(private)
gesture_pointer :: proc(view: ^Input_View, event: Pointer_Event, report: ^string) {
	if event.phase != .Cancel { gesture_hold(view, event.time_ms, report) }

	if !view.active { return }

	index := gesture_find(view.contacts[:], event.id)

	switch event.phase {
	case .Down:
		if event.inside && index < 0 { gesture_down(view, event) }
	case .Move:
		if index >= 0 { gesture_move(view, index, event.position, report) }
	case .Up:
		if index >= 0 { gesture_up(view, index, event, report) }
	case .Cancel:
		if index >= 0 {
			ordered_remove(&view.contacts, index)
			gesture_update_pair(view)
			view.last_gesture = nil
		}
	case .Leave:
	}
}

@(private)
gesture_find :: proc(contacts: []Gesture_Contact, id: i32) -> int {
	for contact, i in contacts {
		if contact.id == id { return i }
	}

	return -1
}

@(private)
gesture_down :: proc(view: ^Input_View, event: Pointer_Event) {
	append(&view.contacts, Gesture_Contact{event.id, event.position, event.position, event.time_ms, false})

	if len(view.contacts) > 1 {
		for &contact in view.contacts { contact.consumed = true }
	}

	gesture_update_pair(view)
}

@(private)
gesture_move :: proc(view: ^Input_View, index: int, position: [2]f64, report: ^string) {
	view.contacts[index].current = position

	if len(view.contacts) != 2 { return }

	first, second := view.contacts[0].current, view.contacts[1].current
	distance := gesture_distance(first, second)

	if view.initial_distance == 0 {
		view.initial_distance = distance

		return
	}

	scale := distance / view.initial_distance

	if abs(scale - view.previous_scale) <= 0.1 { return }

	view.previous_scale = scale
	gesture_emit(view, {.Spread if scale > 1 else .Pinch, (first + second) / 2, 0, scale}, report)
}

@(private)
gesture_up :: proc(view: ^Input_View, index: int, event: Pointer_Event, report: ^string) {
	contact := view.contacts[index]

	ordered_remove(&view.contacts, index)
	gesture_update_pair(view)

	if contact.consumed { return }

	elapsed := event.time_ms - contact.time_ms

	if gesture_distance(contact.start, event.position) >= SWIPE_DISTANCE {
		gesture_emit(view, gesture_swipe(contact.start, event.position, elapsed), report)
	} else if elapsed < 200 {
		gesture_emit(view, {.Tap, event.position, 0, 0}, report)
	} else if elapsed >= HOLD_MS {
		gesture_emit(view, {.Long_Press, event.position, 0, 0}, report)
	}
}

@(private)
gesture_swipe :: proc(start, position: [2]f64, elapsed: f64) -> Gesture {
	delta := position - start
	speed := gesture_distance(start, position) / clamp(elapsed, 1, 100)

	if abs(delta.x) > abs(delta.y) {
		if delta.x > 0 { return {.Swipe_Right, position, speed, 0} }

		return {.Swipe_Left, position, -speed, 0}
	}

	if delta.y > 0 { return {.Swipe_Down, position, speed, 0} }

	return {.Swipe_Up, position, -speed, 0}
}

@(private)
gesture_hold :: proc(view: ^Input_View, now: f64, report: ^string) {
	if len(view.contacts) != 1 { return }

	contact := &view.contacts[0]

	if contact.consumed || now - contact.time_ms < HOLD_MS { return }

	if gesture_distance(contact.start, contact.current) >= SWIPE_DISTANCE { return }

	contact.consumed = true
	gesture_emit(view, {.Long_Press, contact.current, 0, 0}, report)
}
