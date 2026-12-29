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
	capture, hover: Pointer_Ref,
}

@(private)
pointer_route_event :: proc(router: ^Pointer_Router, event: Pointer_Event, sequence: u64, report: ^string) {
	root := pointer_live(router.root)

	if sequence < router.since || root == nil { return }

	hit: Pointer_Ref

	if event.inside && event.phase != .Leave && event.phase != .Cancel {
		hit = pointer_ref(object_hit_test_at(root, {Vec2(event.position), .Interaction, sequence}))
	}

	index := pointer_track(router, event.id)
	track := &router.tracks[index]
	captured := pointer_live(track.capture)

	if captured != nil && !pointer_in_route(captured, root) {
		pointer_cancel(captured, event.id, report)
		track.capture = {}
	}

	if event.device != .Touch { pointer_hover(track, hit, event, report) }

	pointer_contact(track, hit, event, report)

	if pointer_live(track.capture) == nil && pointer_live(track.hover) == nil { ordered_remove(&router.tracks, index) }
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
		if hover := pointer_live(track.hover); hover != nil { hover.pointer_target.hovering = 0 }
	}

	for track in router.tracks {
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
			hover.pointer_target.hovering = 0
			track.hover = {}
		}
	}

	for &track in router.tracks {
		captured := pointer_live(track.capture)

		if captured != nil && !pointer_in_route(captured, pointer_live(router.root)) {
			track.capture = {}
			pointer_cancel_target(captured.pointer_target, report)
		}
	}

	for i := len(router.tracks) - 1; i >= 0; i -= 1 {
		track := router.tracks[i]

		if pointer_live(track.capture) == nil && pointer_live(track.hover) == nil {
			ordered_remove(&router.tracks, i)
		}
	}
}
