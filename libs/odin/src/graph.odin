package pixora

@(private)
Node_Kind :: enum {
	Signal,
	Computed,
	Effect,
}

@(private)
Node :: struct {
	key: Key,
	owner: ^Scope_State,
	kind: Node_Kind,
	next_owned, next_retired: ^Node,
	dead, running, dirty: bool,
	version: u64,
	sources, last_source, readers: ^Edge,

	// Signals and computeds store typed values behind the same graph interface.
	value_type: typeid,
	value, storage: rawptr,
	update: proc(node: ^Node),
	snapshot_matches: proc(node: ^Node) -> bool,
	snapshot_version: u64,
	next_snapshot: ^Node,

	callback: Callback,
	registration: Registration,
	cleanups: ^Effect_Cleanup,
	queued: bool,
	next_queued: ^Node,
}

@(private)
Edge :: struct {
	source, target: ^Node,
	previous_source, next_source: ^Edge,
	previous_reader, next_reader: ^Edge,
	version: u64,
	seen, removed: bool,
	next_retired: ^Edge,
}

@(private)
make_node :: proc(owner: ^Scope_State, kind: Node_Kind) -> ^Node {
	node := new(Node, state.allocator)

	node.key = insert_slot(node)
	node.owner = owner
	node.kind = kind

	if kind != .Effect {
		node.next_owned = owner.values
		owner.values = node
	}

	return node
}

@(private)
retire_node :: proc(node: ^Node) {
	node.dead = true
	release_slot(node.key)

	if node.queued {
		if !unlink_queued(&state.pending, node) {
			unlink_queued(&state.flushing, node)
		}
	}

	if node.snapshot_version != 0 {
		link := &state.snapshots

		for link^ != node {
			link = &link^.next_snapshot
		}
		link^ = node.next_snapshot
	}

	for node.sources != nil {
		remove_edge(node.sources)
	}
	for node.readers != nil {
		remove_edge(node.readers)
	}
	node.next_retired = state.retired_nodes
	state.retired_nodes = node
	collect_retired()
}

@(private)
unlink_source :: proc(edge: ^Edge) {
	if edge.previous_source == nil {
		edge.target.sources = edge.next_source
	} else {
		edge.previous_source.next_source = edge.next_source
	}

	if edge.next_source == nil {
		edge.target.last_source = edge.previous_source
	} else {
		edge.next_source.previous_source = edge.previous_source
	}
}

@(private)
remove_edge :: proc(edge: ^Edge) {
	unlink_source(edge)

	if edge.previous_reader == nil {
		edge.source.readers = edge.next_reader
	} else {
		edge.previous_reader.next_reader = edge.next_reader
	}

	if edge.next_reader != nil {
		edge.next_reader.previous_reader = edge.previous_reader
	}

	edge.removed = true
	edge.next_retired = state.retired_edges
	state.retired_edges = edge
}

@(private)
track_read :: proc(source: ^Node) -> ^Edge {
	target := state.tracking

	if target == nil || target.dead || source.dead || state.tracking_depth != state.untracked_depth {
		return nil
	}

	edge := target.sources

	for edge != nil && edge.source != source {
		edge = edge.next_source
	}

	if edge == nil {
		edge = new(Edge, state.allocator)
		edge.source = source
		edge.target = target
		edge.next_reader = source.readers

		if source.readers != nil {
			source.readers.previous_reader = edge
		}

		source.readers = edge
	} else {
		if edge.seen {
			return nil
		}

		unlink_source(edge)
	}

	// Keep the dependency list in read order so validation can stop at the first change.
	edge.previous_source = target.last_source
	edge.next_source = nil

	if target.last_source == nil {
		target.sources = edge
	} else {
		target.last_source.next_source = edge
	}

	target.last_source = edge
	edge.version = source.version
	edge.seen = true

	return edge
}

@(private)
begin_tracking :: proc(node: ^Node) {
	for edge := node.sources; edge != nil; edge = edge.next_source {
		edge.seen = false
	}
	state.tracking = node
	state.tracking_depth = state.untracked_depth
}

@(private)
finish_tracking :: proc(node: ^Node) {
	for edge := node.sources; edge != nil; edge = edge.next_source {
		if !edge.seen {
			remove_edge(edge)
		}
	}
}

@(private)
dependencies_changed :: proc(node: ^Node) -> bool {
	for edge := node.sources; edge != nil; edge = edge.next_source {
		if edge.removed {
			continue
		}

		source := edge.source

		if source.version != edge.version {
			return true
		}

		refreshed := refresh(source)

		// The dependency's callback can detach either end of this edge.
		if node.dead {
			return false
		}

		if !edge.removed && (!refreshed || source.version != edge.version) {
			return true
		}
	}

	return false
}

@(private)
refresh :: proc(node: ^Node) -> bool {
	if node.running {
		return false
	}

	if !node.dirty {
		return true
	}

	node.dirty = false
	node.running = true
	defer node.running = false

	if node.version != 0 && !dependencies_changed(node) {
		return true
	}

	if node.dead {
		return true
	}

	previous_tracking := state.tracking
	previous_depth := state.tracking_depth
	previous_effect := state.running_effect

	begin_tracking(node)
	state.running_effect = nil
	node.update(node)
	state.running_effect = previous_effect
	state.tracking = previous_tracking
	state.tracking_depth = previous_depth
	finish_tracking(node)

	return true
}

@(private)
notify_readers :: proc(source: ^Node) {
	for edge := source.readers; edge != nil; edge = edge.next_reader {
		target := edge.target

		if target.owner.disposing {
			continue
		}

		if target.kind == .Computed {
			if !target.dirty {
				target.dirty = true
				notify_readers(target)
			}
		} else if !target.queued {
			target.queued = true
			target.next_queued = state.pending
			state.pending = target
		}
	}
}
