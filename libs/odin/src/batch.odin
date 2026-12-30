package pixora

// Defers effect flushing until the outermost batch exits. Use with defer.
@(deferred_none = end_batch)
batch :: proc() -> bool {
	if state.batch_depth == 0 {
		state.explicit_batch = true
	}

	state.batch_depth += 1

	return true
}

// Suppresses dependency collection until the deferred cleanup restores tracking.
@(deferred_none = end_untracked)
untracked :: proc() -> bool {
	state.untracked_depth += 1

	return true
}

@(private)
end_untracked :: proc() {
	state.untracked_depth -= 1
}

@(private)
end_batch :: proc() {
	if state.batch_depth > 1 {
		state.batch_depth -= 1

		return
	}

	state.explicit_batch = false
	reconcile_snapshots()
	for state.pending != nil {
		state.batch_iteration += 1
		state.flushing = state.pending
		state.pending = nil
		for state.flushing != nil {
			flush_effect()
		}
	}
	state.batch_iteration = 0
	state.batch_depth = 0
}

@(private)
flush_effect :: proc() {
	node := state.flushing

	state.flushing = node.next_queued
	node.next_queued = nil
	node.queued = false

	state.holds += 1
	defer release_hold()

	if node.owner.disposing || !dependencies_changed(node) {
		return
	}

	if node.dead || node.owner.disposing {
		return
	}

	run_effect(node)
}

@(private)
unlink_queued :: proc(head: ^^Node, node: ^Node) -> bool {
	link := head

	for link^ != nil {
		if link^ == node {
			link^ = node.next_queued

			return true
		}

		link = &link^.next_queued
	}

	return false
}

@(private)
reconcile_snapshots :: proc() {
	for state.snapshots != nil {
		node := state.snapshots

		state.snapshots = node.next_snapshot

		if node.snapshot_matches(node) {
			reconcile_snapshot_readers(node)
		}

		node.snapshot_version = 0
		node.next_snapshot = nil
	}
}

@(private)
reconcile_snapshot_readers :: proc(node: ^Node) {
	// A computed can have read an intermediate value. Advance only the edges
	// that still see the original version, keeping signal versions monotonic.
	for edge := node.readers; edge != nil; edge = edge.next_reader {
		if edge.version == node.snapshot_version {
			edge.version = node.version
		}
	}
}
