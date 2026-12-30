package pixora

import "base:runtime"

// Passive nodes admit interactive descendants. None prunes the whole branch. Static accepts hits.
Interaction :: enum {
	Passive,
	None,
	Static,
}

// Enter and leave track hover. Start captures a contact until end or cancel. Tap follows end.
Pointer_Notice :: enum {
	Enter,
	Leave,
	Start,
	Move,
	End,
	Cancel,
	Tap,
}

// Samples contain local and viewport coordinates at delivery and the original host timestamp.
Pointer_Sample :: struct {
	phase: Pointer_Notice,
	id: i32,
	device: Pointer_Device,
	local: Vec2,
	viewport: [2]f64,
	time_ms: f64,
}

@(private)
Pointer_Target :: struct {
	owner: Scope,
	events: Event_Bus(Pointer_Notice, Pointer_Sample),
	presses: [dynamic]Pointer_Press,
	allocator: runtime.Allocator,
	hovering: int,
	cancelling: bool,
}

@(private)
Pointer_Press :: struct {
	start: [2]f64,
	last: Pointer_Sample,
	moved: bool,
}

@(private)
Pointer_Ref :: struct {
	object: ^Object,
	scope: Scope,
}

@(private)
pointer_ref :: proc(object: ^Object) -> Pointer_Ref {
	if object == nil { return {} }

	return {object, object.scope}
}

@(private)
pointer_live :: proc(ref: Pointer_Ref) -> ^Object {
	return nil if disposed(ref.scope) else ref.object
}

// Registers object-local pointer input and sets its mode to Static. Every notice keeps the target and its
// owned values alive through delivery. Destroying the target or an ancestor during delivery waits for the
// notice to finish. Teardown cancels remaining captures with their last samples before releasing the target.
// A listener can dispose its own live scope and keep using it through the callback. Keep other dependencies alive.
pointer_on :: proc(
	object: ^Object,
	notice: Pointer_Notice,
	owner: Scope,
	data: ^$D,
	callback: proc(data: ^D, sample: Pointer_Sample) -> string,
) -> Event_Subscription {
	if disposed(owner) || disposed(object.scope) { return {} }

	target := pointer_target(object)

	return event_on(&target.events, notice, owner, data, callback)
}

// Removes a pointer listener before its owner is disposed.
pointer_off :: proc(object: ^Object, subscription: Event_Subscription) {
	if object.pointer_target != nil { event_off(&object.pointer_target.events, subscription) }
}

// Reports whether any mouse or pen hovers over the object.
pointer_hovered :: proc(object: ^Object) -> bool {
	return object.pointer_target != nil && object.pointer_target.hovering > 0
}

// Reports whether any captured pointer is held. A reset clears this before sending cancellation.
pointer_pressed :: proc(object: ^Object) -> bool {
	target := object.pointer_target

	return target != nil && !target.cancelling && len(target.presses) > 0
}

@(private)
pointer_target :: proc(object: ^Object) -> ^Pointer_Target {
	if object.pointer_target != nil { return object.pointer_target }

	target := new(Pointer_Target, object.allocator)

	target.allocator = object.allocator
	target.presses.allocator = target.allocator
	target.owner = object.scope
	scope_before_dispose(object.scope, target, pointer_close)
	on_destroy(object.scope, target, pointer_release)
	event_bus_init(&target.events, object.scope)
	object.pointer_target = target
	object.interaction = .Static

	return target
}

@(private)
pointer_close :: proc(target: ^Pointer_Target) {
	pointer_cancel_target(target, nil)
}

@(private)
pointer_release :: proc(target: ^Pointer_Target) {
	delete(target.presses)
	free(target, target.allocator)
}

@(private)
pointer_cancel_target :: proc(target: ^Pointer_Target, report: ^string) {
	guard: Scope_Borrow

	scope_borrow(&guard, target.owner)
	defer scope_return(&guard)

	target.hovering = 0
	target.cancelling = true

	for press in target.presses {
		sample := press.last

		sample.phase = .Cancel
		pointer_emit(target, sample, report)
	}
	clear(&target.presses)
	target.cancelling = false
}

@(private)
pointer_emit :: proc(target: ^Pointer_Target, sample: Pointer_Sample, report: ^string) {
	error := event_emit(&target.events, sample.phase, sample)

	if report != nil { store_scene_error(report, error) }
}

@(private)
pointer_sample :: proc(object: ^Object, event: Pointer_Event, phase: Pointer_Notice) -> Pointer_Sample {
	local, _ := object_to_local(object, Vec2(event.position))

	return {phase, event.id, event.device, local, event.position, event.time_ms}
}

@(private)
pointer_find_press :: proc(target: ^Pointer_Target, id: i32) -> int {
	for press, i in target.presses {
		if press.last.id == id { return i }
	}

	return -1
}

@(private)
pointer_start :: proc(object: ^Object, event: Pointer_Event, report: ^string) {
	target := object.pointer_target
	sample := pointer_sample(object, event, .Start)

	append(&target.presses, Pointer_Press{sample.viewport, sample, false})
	pointer_emit(target, sample, report)
}

@(private)
pointer_move :: proc(object: ^Object, event: Pointer_Event, report: ^string) {
	target := object.pointer_target
	index := pointer_find_press(target, event.id)

	if index < 0 { return }

	press := &target.presses[index]
	sample := pointer_sample(object, event, .Move)

	press.last = sample
	press.moved = press.moved || gesture_distance(press.start, sample.viewport) > 4
	pointer_emit(target, sample, report)
}

@(private)
pointer_end :: proc(capture: Pointer_Ref, hit: ^Object, event: Pointer_Event, report: ^string) {
	object := pointer_live(capture)

	if object == nil { return }

	target := object.pointer_target
	index := pointer_find_press(target, event.id)

	if index < 0 { return }

	press := target.presses[index]
	sample := pointer_sample(object, event, .End)

	ordered_remove(&target.presses, index)
	pointer_emit(target, sample, report)

	if disposed(capture.scope) || hit != object || press.moved { return }

	if gesture_distance(press.start, sample.viewport) > 4 { return }

	sample.phase = .Tap
	pointer_emit(target, sample, report)
}

@(private)
pointer_cancel :: proc(object: ^Object, id: i32, report: ^string) {
	target := object.pointer_target
	index := pointer_find_press(target, id)

	if index < 0 { return }

	sample := target.presses[index].last

	ordered_remove(&target.presses, index)
	sample.phase = .Cancel
	pointer_emit(target, sample, report)
}
