package pixora

import "base:runtime"

// An owner for child scopes, reactive values and registered cleanup callbacks.
Scope :: struct {
	key: Key,
}

// A handle that can detach a cleanup before its scope runs it.
Registration :: struct {
	key: Key,
}

@(private)
Scope_State :: struct {
	key: Key,
	disposing, disposal_queued: bool,
	previous_disposal, next_disposal: ^Scope_State,
	before_dispose: Callback,
	parent, first_child, last_child, previous_sibling, next_sibling: ^Scope_State,
	last_cleanup: ^Registration_State,
	values: ^Node,
}

@(private)
Registration_State :: struct {
	key: Key,
	owner: ^Scope_State,
	previous, next: ^Registration_State,
	callback: Callback,
}

// Creates an independent root scope using the current allocator.
scope_create :: proc() -> Scope {
	if state.allocator.procedure == nil {
		state.allocator = context.allocator
		state.slots = make([dynamic]Slot, state.allocator)
	}

	return {make_scope(nil).key}
}

// Links a scope that is disposed before its parent runs cleanups.
create_child :: proc(scope: Scope, loc := #caller_location) -> Scope {
	return {make_scope(require_scope(scope, loc)).key}
}

// Reports whether the handle no longer refers to a live owner.
disposed :: proc(scope: Scope) -> bool {
	owner, _ := lookup_slot(scope.key).(^Scope_State)

	return owner == nil || owner.disposing
}

// Registers a scoped callback or runs it immediately if the scope is already gone.
on_destroy :: proc(scope: Scope, data: ^$D, callback: proc(data: ^D)) -> Registration {
	owner, _ := lookup_slot(scope.key).(^Scope_State)
	cleanup := make_callback(data, callback)

	if owner == nil || owner.disposing {
		invoke_cleanup(cleanup)

		return {}
	}

	return {register_cleanup(owner, cleanup).key}
}

// Removes a cleanup registration without invoking its callback.
unregister :: proc(registration: Registration) {
	entry, _ := lookup_slot(registration.key).(^Registration_State)

	if entry != nil {
		remove_registration(entry)
	}
}

// Disposes descendants then invokes cleanups in reverse registration order.
// Disposal of a scope borrowed by a notification completes when the borrow ends.
dispose :: proc(scope: Scope) {
	owner, _ := lookup_slot(scope.key).(^Scope_State)

	if owner == nil || owner.disposing { return }

	if scope_is_borrowed(owner) {
		scope_queue_disposal(owner)

		return
	}

	scope_dispose(owner)
}

@(private)
scope_before_dispose :: proc(scope: Scope, data: ^$D, callback: proc(data: ^D), loc := #caller_location) {
	owner := require_scope(scope, loc)

	assert(owner.before_dispose.run == nil)
	owner.before_dispose = make_callback(data, callback)
}

@(private)
scope_dispose :: proc(owner: ^Scope_State) {
	guard: Scope_Borrow

	scope_borrow(&guard, {owner.key})
	defer scope_return(&guard)

	if owner.before_dispose.run != nil { invoke_cleanup(owner.before_dispose) }

	scope_unqueue_disposal(owner)
	owner.disposing = true

	// A cleanup can write to a signal whose readers still depend on a value being retired.
	_ = batch()

	for owner.values != nil {
		node := owner.values

		owner.values = node.next_owned
		retire_node(node)
	}
	for owner.first_child != nil {
		scope_dispose(owner.first_child)
	}
	for owner.last_cleanup != nil {
		entry := owner.last_cleanup
		callback := entry.callback

		remove_registration(entry)
		invoke_cleanup(callback)
	}

	detach_child(owner)
	release_slot(owner.key)
	free(owner, state.allocator)
	collect_retired()
}

@(private)
scope_is_disposing :: proc(owner: ^Scope_State) -> bool {
	for ancestor := owner; ancestor != nil; ancestor = ancestor.parent {
		if ancestor.disposing { return true }
	}

	return false
}

@(private)
require_scope :: proc(scope: Scope, loc: runtime.Source_Code_Location) -> ^Scope_State {
	owner, _ := lookup_slot(scope.key).(^Scope_State)

	if owner == nil || owner.disposing {
		panic("Pixora scope is disposed or belongs to another thread", loc)
	}

	return owner
}

@(private)
make_scope :: proc(parent: ^Scope_State) -> ^Scope_State {
	owner := new(Scope_State, state.allocator)

	owner.key = insert_slot(owner)

	if parent != nil { attach_child_scope(owner, parent) }

	return owner
}

@(private)
attach_child_scope :: proc(owner, parent: ^Scope_State) {
	owner.parent = parent
	owner.previous_sibling = parent.last_child

	if parent.last_child == nil {
		parent.first_child = owner
	} else {
		parent.last_child.next_sibling = owner
	}

	parent.last_child = owner
}

@(private)
detach_child :: proc(owner: ^Scope_State) {
	parent := owner.parent

	if parent == nil {
		return
	}

	if owner.previous_sibling == nil {
		parent.first_child = owner.next_sibling
	} else {
		owner.previous_sibling.next_sibling = owner.next_sibling
	}

	if owner.next_sibling == nil {
		parent.last_child = owner.previous_sibling
	} else {
		owner.next_sibling.previous_sibling = owner.previous_sibling
	}

	owner.parent, owner.previous_sibling, owner.next_sibling = nil, nil, nil
}

@(private)
register_cleanup :: proc(owner: ^Scope_State, callback: Callback) -> ^Registration_State {
	entry := new(Registration_State, state.allocator)

	entry^ = {
		owner = owner,
		previous = owner.last_cleanup,
		callback = callback,
	}
	entry.key = insert_slot(entry)

	if owner.last_cleanup != nil {
		owner.last_cleanup.next = entry
	}

	owner.last_cleanup = entry

	return entry
}

@(private)
remove_registration :: proc(entry: ^Registration_State) {
	if entry.previous != nil {
		entry.previous.next = entry.next
	}

	if entry.next == nil {
		entry.owner.last_cleanup = entry.previous
	} else {
		entry.next.previous = entry.previous
	}

	release_slot(entry.key)
	free(entry, state.allocator)
}
