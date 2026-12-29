package pixora

// A handle that can stop a subscription before its owning scope is disposed.
Effect :: struct {
	key: Key,
}

@(private)
Effect_Cleanup :: struct {
	callback: Callback,
	next: ^Effect_Cleanup,
}

// Runs the callback immediately and subscribes to values read during each run.
effect :: proc(scope: Scope, data: ^$D, callback: proc(data: ^D), loc := #caller_location) -> Effect {
	owner := require_scope(scope, loc)
	node := make_node(owner, .Effect)
	handle := Effect{node.key}

	node.callback = make_callback(data, callback)

	stop_owned_effect :: proc(data: rawptr) {
		stop(Effect{(^Node)(data).key})
	}
	entry := register_cleanup(owner, Callback{node, stop_owned_effect})

	node.registration = {entry.key}
	run_effect(node)

	return handle
}

// Detaches an effect and runs pending cleanup once its active callback returns.
stop :: proc(handle: Effect) {
	node, _ := lookup_slot(handle.key).(^Node)

	if node == nil || node.kind != .Effect {
		return
	}

	state.holds += 1
	defer release_hold()

	unregister(node.registration)
	retire_node(node)

	if node.running { return }

	state.batch_depth += 1
	defer end_batch()

	run_effect_cleanups(node)
}

// Registers work to run before the current effect reruns or stops.
on_cleanup :: proc(data: ^$D, callback: proc(data: ^D), loc := #caller_location) {
	node := state.running_effect

	if node == nil {
		panic("Pixora on_cleanup requires a running effect", loc)
	}

	cleanup := new(Effect_Cleanup, state.allocator)

	cleanup^ = {make_callback(data, callback), node.cleanups}
	node.cleanups = cleanup
}

@(private)
run_effect_cleanups :: proc(node: ^Node) {
	if node.cleanups == nil { return }

	guard: Scope_Borrow

	scope_borrow(&guard, {node.owner.key})
	defer scope_return(&guard)

	for node.cleanups != nil {
		entry := node.cleanups

		node.cleanups = entry.next
		callback := entry.callback

		free(entry, state.allocator)
		invoke_cleanup(callback)
	}
}

@(private)
run_effect :: proc(node: ^Node) {
	state.holds += 1
	defer release_hold()

	state.batch_depth += 1
	defer end_batch()

	node.running = true
	run_effect_cleanups(node)

	if node.dead || scope_is_disposing(node.owner) {
		node.running = false

		return
	}

	guard: Scope_Borrow

	scope_borrow(&guard, {node.owner.key})
	defer scope_return(&guard)

	previous_tracking := state.tracking
	previous_depth := state.tracking_depth
	previous_effect := state.running_effect

	begin_tracking(node)
	state.running_effect = node
	node.callback.run(node.callback.data)
	state.running_effect = previous_effect
	state.tracking = previous_tracking
	state.tracking_depth = previous_depth
	finish_tracking(node)

	node.running = false

	if node.dead {
		run_effect_cleanups(node)
	}
}
