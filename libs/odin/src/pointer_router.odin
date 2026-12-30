package pixora

@(private)
Pointer_Router :: struct {
	root: Pointer_Ref,
	tracks: [dynamic]Pointer_Track,
	since: u64,
}

@(private)
Pointer_Track :: struct {
	id: i32,
	capture, hover, scrolling: Pointer_Ref,
}

@(private)
pointer_route_event :: proc(
	router: ^Pointer_Router,
	event: Pointer_Event,
	sequence: u64,
	report: ^string,
	ui_route: ^Object,
) {
	root := pointer_live(router.root)

	if sequence < router.since || root == nil { return }

	hit: Pointer_Ref

	if event.inside && event.phase != .Leave && event.phase != .Cancel {
		hit = pointer_hit(root, ui_route, event, sequence)
	}

	index := pointer_track(router, event.id)
	track := &router.tracks[index]
	captured := pointer_live(track.capture)

	if captured != nil && !pointer_route_allows(captured, root, ui_route) {
		pointer_cancel(captured, event.id, report)
		track.capture = {}
	}

	if event.device != .Touch { pointer_hover(track, hit, event, report) }

	if pointer_scroll(track, pointer_live(hit), ui_route, event, report) { return }

	pointer_contact(track, hit, event, report)

	if pointer_track_idle(track^) { ordered_remove(&router.tracks, index) }
}

@(private)
pointer_track :: proc(router: ^Pointer_Router, id: i32) -> int {
	for track, i in router.tracks {
		if track.id == id { return i }
	}

	index := len(router.tracks)

	append(&router.tracks, Pointer_Track{id = id})

	return index
}

@(private)
pointer_contact :: proc(track: ^Pointer_Track, hit: Pointer_Ref, event: Pointer_Event, report: ^string) {
	captured := pointer_live(track.capture)
	object := pointer_live(hit)

	switch event.phase {
	case .Down:
		if captured == nil && object != nil && object.pointer_target != nil {
			track.capture = hit
			pointer_start(object, event, report)
		}
	case .Move:
		if captured != nil { pointer_move(captured, event, report) }
	case .Up:
		capture := track.capture

		track.capture = {}
		pointer_end(capture, object, event, report)
	case .Cancel:
		track.capture = {}

		if captured != nil { pointer_cancel(captured, event.id, report) }
	case .Leave:
	}
}

@(private)
pointer_hover :: proc(track: ^Pointer_Track, hit: Pointer_Ref, event: Pointer_Event, report: ^string) {
	old := pointer_live(track.hover)
	next := pointer_live(hit)

	if old == next { return }

	track.hover = {}

	if old != nil {
		old.pointer_target.hovering -= 1
		pointer_emit(old.pointer_target, pointer_sample(old, event, .Leave), report)
	}

	next = pointer_live(hit)

	if next == nil || next.pointer_target == nil { return }

	track.hover = hit
	next.pointer_target.hovering += 1
	pointer_emit(next.pointer_target, pointer_sample(next, event, .Enter), report)
}

@(private)
pointer_in_route :: proc(object, root: ^Object) -> bool {
	for node := object; node != nil; node = node.parent {
		if node.input_blocked || node.interaction == .None || !node.visible { return false }

		if node == root { return true }
	}

	return false
}

@(private)
pointer_reset :: proc(router: ^Pointer_Router, report: ^string) {
	for track in router.tracks {
		if hover := pointer_live(track.hover); hover != nil { pointer_clear_hover(hover) }
	}

	for track in router.tracks {
		if scrolling := pointer_live(track.scrolling); scrolling != nil { scrolling.scroll.drag = {} }

		if captured := pointer_live(track.capture); captured != nil {
			pointer_cancel_target(captured.pointer_target, report)
		}
	}

	clear(&router.tracks)
}

@(private)
pointer_prune_route :: proc(router: ^Pointer_Router, report: ^string) {
	for &track in router.tracks {
		hover := pointer_live(track.hover)

		if hover != nil && !pointer_in_route(hover, pointer_live(router.root)) {
			track.hover = {}
			pointer_clear_hover(hover)
		}
	}

	for &track in router.tracks {
		scrolling := pointer_live(track.scrolling)

		if scrolling != nil && !pointer_in_route(scrolling, pointer_live(router.root)) {
			scrolling.scroll.drag = {}
			track.scrolling = {}
		}

		captured := pointer_live(track.capture)

		if captured != nil && !pointer_in_route(captured, pointer_live(router.root)) {
			track.capture = {}
			pointer_cancel_target(captured.pointer_target, report)
		}
	}

	for i := len(router.tracks) - 1; i >= 0; i -= 1 {
		track := router.tracks[i]

		if pointer_track_idle(track) {
			ordered_remove(&router.tracks, i)
		}
	}
}

@(private)
pointer_track_idle :: proc(track: Pointer_Track) -> bool {
	return pointer_live(track.capture) == nil && pointer_live(track.hover) == nil && pointer_live(track.scrolling) == nil
}

@(private)
pointer_scroll :: proc(track: ^Pointer_Track, hit, root: ^Object, event: Pointer_Event, report: ^string) -> bool {
	if event.phase == .Down {
		target, claimed := scroll_begin(hit, root, event)

		track.scrolling = pointer_ref(target)

		return claimed
	}

	object := pointer_live(track.scrolling)

	if object == nil { return false }

	if !pointer_in_route(object, root) {
		object.scroll.drag = {}
		track.scrolling = {}

		return false
	}

	claimed := scroll_drag(object, event)

	if !object.scroll.drag.active { track.scrolling = {} }

	if claimed {
		captured := pointer_live(track.capture)

		track.capture = {}

		if captured != nil { pointer_cancel(captured, event.id, report) }
	}

	return false
}

@(private)
pointer_hit :: proc(root, ui_route: ^Object, event: Pointer_Event, sequence: u64) -> Pointer_Ref {
	object := object_hit_test_at(root, {Vec2(event.position), .Interaction, sequence})

	if object == nil || !pointer_route_allows(object, root, ui_route) { return {} }

	return pointer_ref(object)
}

@(private)
pointer_route_allows :: proc(object, root, ui_route: ^Object) -> bool {
	if object.button != nil || object.scroll != nil { return pointer_in_route(object, ui_route) }

	return pointer_in_route(object, root)
}

@(private)
pointer_clear_hover :: proc(object: ^Object) {
	object.pointer_target.hovering = 0

	button := object.button

	if button == nil { return }

	button_refresh(button, false)
	button_publish(button)
}
