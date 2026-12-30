package pixora

import "base:runtime"

// Result of registering a scene or finishing a queued change.
Scene_Status :: enum {
	Pending,
	Succeeded,
	Closed,
	Duplicate,
	Unregistered,
	Missing_Base,
	Setup_Failed,
	Prepare_Failed,
	Attach_Failed,
}

// Optional caller-owned receipt. Keep it alive until the transition finishes or the manager closes.
Scene_Result :: struct {
	status: Scene_Status,
	error: string,
}

// A typed scene stack owned by an app. A game can use a union for its different scene payloads.
Scene_Manager :: struct($Payload: typeid) {
	owner: Scope,
	root: ^Object,
	input: ^Input,
	definitions: map[string]Scene_Definition(Payload),
	queue: [dynamic]Scene_Request(Payload),
	head: int,
	candidate: ^Scene_Entry,
	entries: [dynamic]^Scene_Entry,
	keys: [dynamic]string,
	closed, reap_pending: bool,
}

@(private)
Scene_Definition :: struct($Payload: typeid) {
	key: string,
	data: rawptr,
	setup: proc(data: rawptr, scene: ^Scene, payload: Payload) -> string,
}

@(private)
Scene_Change :: enum {
	Replace,
	Push,
	Pop,
}

@(private)
Scene_Request :: struct($Payload: typeid) {
	change: Scene_Change,
	key: string,
	payload: Payload,
	modal: bool,
	receipt: ^Scene_Result,
}

@(private)
Scene_Entry :: struct {
	scene: Scene,
	key: string,
	modal, entered, detached, released: bool,
	reap: ^bool,
	allocator: runtime.Allocator,
}

// Registers a setup callback. Keep its data and key alive for the app's lifetime.
scene_register :: proc(
	manager: ^Scene_Manager($Payload),
	key: string,
	data: ^$D,
	setup: proc(data: ^D, scene: ^Scene, payload: Payload) -> string,
) -> Scene_Status {
	if manager.closed || disposed(manager.owner) { return .Closed }

	if key in manager.definitions { return .Duplicate }

	manager.definitions[key] = {key, data, transmute(proc(data: rawptr, scene: ^Scene, payload: Payload) -> string)setup}

	return .Succeeded
}

// Borrows the published stack in drawing order until the next commit. Treat the slice as read-only.
scene_stack :: proc(manager: ^Scene_Manager($Payload)) -> []string {
	return manager.keys[:]
}

// Queues a replacement. On commit, old entries exit from top to bottom before the new scene enters.
scene_go_to :: proc(manager: ^Scene_Manager($Payload), key: string, payload: Payload, receipt: ^Scene_Result = nil) {
	scene_enqueue(manager, {.Replace, key, payload, false, receipt})
}

// Queues an overlay. Modal overlays stop updates and tweens below them.
scene_push :: proc(
	manager: ^Scene_Manager($Payload),
	key: string,
	payload: Payload,
	modal := false,
	receipt: ^Scene_Result = nil,
) {
	scene_enqueue(manager, {.Push, key, payload, modal, receipt})
}

// Queues removal of the top overlay. The base scene stays in place.
scene_pop :: proc(manager: ^Scene_Manager($Payload), receipt: ^Scene_Result = nil) {
	scene_enqueue(manager, Scene_Request(Payload){change = .Pop, receipt = receipt})
}

@(private)
scene_enqueue :: proc(manager: ^Scene_Manager($Payload), request: Scene_Request(Payload)) {
	if manager.closed || disposed(manager.owner) {
		scene_settle(request.receipt, .Closed)

		return
	}

	scene_settle(request.receipt, .Pending)
	append(&manager.queue, request)
}

@(private)
scene_settle :: proc(receipt: ^Scene_Result, status: Scene_Status, error := "") {
	if receipt != nil { receipt^ = {status, error} }
}

@(private)
scene_manager_init :: proc(manager: ^Scene_Manager($Payload), owner: Scope, root: ^Object, input: ^Input) {
	manager^ = {
		owner = owner,
		root = root,
		input = input,
	}
	manager.queue.allocator = context.allocator
	manager.entries.allocator = context.allocator
	manager.keys.allocator = context.allocator
	manager.definitions.allocator = context.allocator
}

@(private)
scene_begin :: proc(manager: ^Scene_Manager($Payload), request: Scene_Request(Payload)) -> Scene_Result {
	if request.change == .Push && len(manager.entries) == 0 { return {.Missing_Base, ""} }

	definition, found := manager.definitions[request.key]

	if !found { return {.Unregistered, ""} }

	entry := new(Scene_Entry, manager.entries.allocator)

	manager.candidate = entry
	entry.key, entry.modal = definition.key, request.modal
	entry.reap = &manager.reap_pending
	entry.allocator = manager.entries.allocator
	scene_init(entry, manager.root.scope)
	failure := scene_setup(entry, definition, request.payload)

	if failure != "" { return {.Setup_Failed, failure} }

	if disposed(entry.scene.scope) { return {.Setup_Failed, "Scene disposed during setup"} }

	return {.Succeeded, ""}
}

@(private)
scene_setup :: proc(entry: ^Scene_Entry, definition: Scene_Definition($Payload), payload: Payload) -> string {
	scene := &entry.scene
	guard: Scope_Borrow

	scope_borrow(&guard, scene.scope, scene.root_scope)
	defer scope_return(&guard)

	return definition.setup(definition.data, scene, payload)
}

@(private)
scene_manager_advance :: proc(manager: ^Scene_Manager($Payload), report: ^string) -> bool {
	if manager.head == len(manager.queue) { return false }

	request := manager.queue[manager.head]

	if request.change == .Pop {
		changed := len(manager.entries) > 1

		if changed {
			scene_remove_top(manager, report)
			scene_publish(manager, report)
		}

		if !manager.closed { scene_finish(manager, request.receipt, {.Succeeded, ""}) }

		return changed
	}

	result := scene_attempt(manager, request, report)

	if result.status != .Pending && !manager.closed {
		if request.receipt == nil { store_scene_error(report, scene_failure(result)) }

		scene_finish(manager, request.receipt, result)
	}

	return result.status == .Succeeded
}

@(private)
scene_failure :: proc(result: Scene_Result) -> string {
	if result.error != "" { return result.error }

	#partial switch result.status {
	case .Unregistered:
		return "Scene is not registered"
	case .Missing_Base:
		return "Cannot push a scene without a base scene"
	case .Attach_Failed:
		return "Could not attach the scene"
	}

	return ""
}

@(private)
scene_attempt :: proc(
	manager: ^Scene_Manager($Payload),
	request: Scene_Request(Payload),
	report: ^string,
) -> Scene_Result {
	if manager.candidate == nil {
		result := scene_begin(manager, request)

		if result.status != .Succeeded { return result }
	}

	if manager.closed { return {} }

	entry := manager.candidate
	prepared := scene_prepare(&entry.scene, &manager.closed)

	if prepared.error != "" { return {.Prepare_Failed, prepared.error} }

	if disposed(entry.scene.scope) { return {.Prepare_Failed, "Scene disposed during preparation"} }

	if prepared.pending || manager.closed { return {} }

	if !scene_attach(manager, entry) { return {.Attach_Failed, ""} }

	scene_commit(manager, request, entry, report)

	return {.Succeeded, ""}
}

@(private)
scene_attach :: proc(manager: ^Scene_Manager($Payload), entry: ^Scene_Entry) -> bool {
	scene := &entry.scene

	if disposed(scene.root_scope) || scene.root.parent != nil { return false }

	// Keep the display under the scene scope so preparation can cancel before the display is destroyed.
	link_object(scene.root, manager.root, nil)

	return true
}

@(private)
scene_commit :: proc(
	manager: ^Scene_Manager($Payload),
	request: Scene_Request(Payload),
	entry: ^Scene_Entry,
	report: ^string,
) {
	if request.change == .Replace {
		for len(manager.entries) > 0 && !manager.closed { scene_remove_top(manager, report) }
	}

	if manager.closed { return }

	append(&manager.entries, entry)
	manager.candidate = nil
	scene_publish(manager, report)

	if manager.closed || disposed(entry.scene.scope) { return }

	entry.entered = true
	store_scene_error(report, scene_notify(&entry.scene, .Enter))
}

@(private)
scene_publish :: proc(manager: ^Scene_Manager($Payload), report: ^string) {
	clear(&manager.keys)
	for entry in manager.entries { append(&manager.keys, entry.key) }

	scene_route_input(manager, report)

	blocked := false

	for i := len(manager.entries) - 1; i >= 0; i -= 1 {
		entry := manager.entries[i]

		if disposed(entry.scene.scope) { continue }

		if peek(entry.scene.paused) != blocked {
			set(entry.scene.paused, blocked)
			store_scene_error(report, scene_notify(&entry.scene, .Pause if blocked else .Resume))
		}

		blocked = blocked || entry.modal
	}
}

@(private)
scene_route_input :: proc(manager: ^Scene_Manager($Payload), report: ^string) {
	input := manager.input
	modal := false

	for entry in manager.entries { modal = modal || entry.modal }

	root := manager.root

	if modal { root = manager.entries[len(manager.entries) - 1].scene.root }

	route := pointer_ref(manager.root)

	if modal {
		top := &manager.entries[len(manager.entries) - 1].scene

		route = {top.root, top.root_scope}
	}

	if route != input.pointer.root {
		input.pointer.root = route
		input.pointer.since = input.sequence + 1
	}

	_ = batch()

	input_activate(&input.view, !modal, input, report)
	for entry in manager.entries {
		scene := &entry.scene
		active := !disposed(scene.scope) && (!modal || scene.root == root)

		input_activate(&scene.input, active, input, report)

		if !disposed(scene.root_scope) {
			scene.root.input_blocked = !active
			scene.root.input_since = scene.input.since
		}
	}

	pointer_prune_route(&input.pointer, report)
}

@(private)
scene_finish :: proc(manager: ^Scene_Manager($Payload), receipt: ^Scene_Result, result: Scene_Result) {
	scene_drop_candidate(manager)
	scene_settle(receipt, result.status, result.error)
	manager.head += 1

	if manager.head == len(manager.queue) {
		clear(&manager.queue)
		manager.head = 0
	} else if manager.head >= len(manager.queue) - manager.head {
		remaining := copy(manager.queue[:], manager.queue[manager.head:])

		resize(&manager.queue, remaining)
		manager.head = 0
	}
}

@(private)
scene_remove_top :: proc(manager: ^Scene_Manager($Payload), report: ^string) {
	entry := pop(&manager.entries)

	scene := &entry.scene

	if !disposed(scene.root_scope) { scene.root.input_blocked = true }

	input_activate(&scene.input, false, manager.input, report)
	pointer_prune_route(&manager.input.pointer, report)
	dispose(scene.preparation)

	if entry.entered { store_scene_error(report, scene_notify(scene, .Exit)) }

	scene_detach(entry)
}

@(private)
scene_drop_candidate :: proc(manager: ^Scene_Manager($Payload)) {
	entry := manager.candidate

	if entry == nil { return }

	manager.candidate = nil
	scene_detach(entry)
}

@(private)
scene_reap :: proc(manager: ^Scene_Manager($Payload), report: ^string) {
	if manager.closed || !manager.reap_pending { return }

	manager.reap_pending = false
	count := len(manager.entries)

	for i := count - 1; i >= 0; i -= 1 {
		entry := manager.entries[i]

		if !entry.released { continue }

		ordered_remove(&manager.entries, i)
		scene_detach(entry)
	}

	if len(manager.entries) != count { scene_publish(manager, report) }
}

@(private)
scene_detach :: proc(entry: ^Scene_Entry) {
	// Stack removal can run inside a callback that still borrows the scene.
	entry.detached = true

	if entry.released {
		free(entry, entry.allocator)
	} else {
		dispose(entry.scene.scope)
	}
}

@(private)
scene_manager_destroy :: proc(manager: ^Scene_Manager($Payload), report: ^string) {
	manager.closed = true
	for request in manager.queue[manager.head:] { scene_settle(request.receipt, .Closed) }
	scene_drop_candidate(manager)
	for len(manager.entries) > 0 { scene_remove_top(manager, report) }

	delete(manager.entries)
	delete(manager.keys)
	delete(manager.definitions)
	delete(manager.queue)
	manager^ = {
		closed = true,
	}
}

@(private)
scene_manager_update :: proc(manager: ^Scene_Manager($Payload), ms: f64, dirty: ^bool, report: ^string) {
	for entry in manager.entries {
		if manager.closed { return }

		scene := &entry.scene

		if !disposed(scene.scope) && !peek(scene.paused) { scene_update(scene, manager, ms, dirty, report) }
	}
}

@(private)
scene_update :: proc(scene: ^Scene, manager: ^Scene_Manager($Payload), ms: f64, dirty: ^bool, report: ^string) {
	guard: Scope_Borrow

	scope_borrow(&guard, scene.scope, scene.root_scope)
	defer scope_return(&guard)

	if scene.tweens.first != nil {
		dirty^ = true
		tweens_advance(&scene.tweens, f32(ms))
	}

	for update in scene.updates {
		if manager.closed { return }

		dirty^ = true
		store_scene_error(report, update.run(update.data, ms))
	}
}

@(private)
store_scene_error :: proc(report: ^string, failure: string) {
	if report^ == "" { report^ = failure }
}
