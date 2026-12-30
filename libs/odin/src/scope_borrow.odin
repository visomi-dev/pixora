package pixora

// Stack-owned guards keep a notification's participants and their owning scopes live.
@(private)
Scope_Borrow :: struct {
	scopes: [2]Scope,
	previous: ^Scope_Borrow,
	everything: bool,
}

@(private)
scope_borrow :: proc(guard: ^Scope_Borrow, scope: Scope, other: Scope = {}) {
	guard^ = {{scope, other}, state.borrows, false}
	state.borrows = guard
}

// Holds every scope, for a tree walk whose callbacks can dispose any of its objects.
@(private)
scope_borrow_all :: proc(guard: ^Scope_Borrow) {
	guard^ = {{}, state.borrows, true}
	state.borrows = guard
}

@(private)
scope_return :: proc(guard: ^Scope_Borrow) {
	state.borrows = guard.previous

	if state.first_disposal == nil || state.draining_disposals { return }

	state.draining_disposals = true
	defer { state.draining_disposals = false }

	for {
		owner := state.first_disposal

		for owner != nil && scope_is_borrowed(owner) { owner = owner.next_disposal }

		if owner == nil { return }

		scope_dispose(owner)
	}
}

@(private)
scope_is_borrowed :: proc(owner: ^Scope_State) -> bool {
	for guard := state.borrows; guard != nil; guard = guard.previous {
		if guard.everything { return true }

		for scope in guard.scopes {
			if scope_within(scope, owner) { return true }
		}
	}

	return false
}

@(private)
scope_within :: proc(scope: Scope, owner: ^Scope_State) -> bool {
	current, _ := lookup_slot(scope.key).(^Scope_State)

	for ancestor := current; ancestor != nil; ancestor = ancestor.parent {
		if ancestor == owner { return true }
	}

	return false
}

@(private)
scope_queue_disposal :: proc(owner: ^Scope_State) {
	if owner.disposal_queued { return }

	owner.disposal_queued = true
	owner.previous_disposal = state.last_disposal

	if state.last_disposal == nil {
		state.first_disposal = owner
	} else {
		state.last_disposal.next_disposal = owner
	}

	state.last_disposal = owner
}

@(private)
scope_unqueue_disposal :: proc(owner: ^Scope_State) {
	if !owner.disposal_queued { return }

	if owner.previous_disposal == nil {
		state.first_disposal = owner.next_disposal
	} else {
		owner.previous_disposal.next_disposal = owner.next_disposal
	}

	if owner.next_disposal == nil {
		state.last_disposal = owner.previous_disposal
	} else {
		owner.next_disposal.previous_disposal = owner.previous_disposal
	}

	owner.disposal_queued = false
	owner.previous_disposal, owner.next_disposal = nil, nil
}
