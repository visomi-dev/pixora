package pixora

import "base:intrinsics"
import "base:runtime"

// A scope-owned value whose readers are invalidated by changes.
Signal :: struct($T: typeid) {
	key: Key,
}

// A scope-owned lazy value derived from the dependencies read by its callback.
Computed :: struct($T: typeid) {
	key: Key,
}

@(private)
Signal_Value :: struct($T: typeid) {
	current, before_batch: T,
}

@(private)
Computed_Value :: struct($T, $D: typeid) {
	current: T,
	data: ^D,
	callback: proc(data: ^D) -> T,
}

// Creates a writable value tied to the owner and initialized with the supplied value.
signal :: proc(
	scope: Scope,
	initial: $T,
	loc := #caller_location,
) -> Signal(T) where intrinsics.type_is_comparable(T) {
	owner := require_scope(scope, loc)
	node := make_node(owner, .Signal)

	node.version = 1
	node.value_type = typeid_of(T)

	when size_of(T) != 0 {
		value := new(Signal_Value(T), state.allocator)

		value.current = initial
		node.value = &value.current
		node.storage = value

		snapshot_matches :: proc(target: ^Node) -> bool {
			stored := (^Signal_Value(T))(target.storage)

			return stored.current == stored.before_batch
		}
		node.snapshot_matches = snapshot_matches
	}

	return {node.key}
}

// Defers evaluation of a comparable result until it is read.
computed :: proc(
	scope: Scope,
	data: ^$D,
	callback: proc(data: ^D) -> $T,
	loc := #caller_location,
) -> Computed(T) where intrinsics.type_is_comparable(T) {
	owner := require_scope(scope, loc)
	node := make_node(owner, .Computed)
	value := new(Computed_Value(T, D), state.allocator)

	value.data = data
	value.callback = callback
	node.dirty = true
	node.value_type = typeid_of(T)
	node.value = &value.current
	node.storage = value

	update :: proc(target: ^Node) {
		stored := (^Computed_Value(T, D))(target.storage)
		next := stored.callback(stored.data)

		if target.version > 0 && stored.current == next { return }

		stored.current = next
		target.version += 1
	}
	node.update = update

	return {node.key}
}

// Reads a value and tracks the dependency for the active effect or computation.
get :: proc {
	get_signal,
	get_computed,
}

// Reads the current value without adding it as a dependency.
peek :: proc {
	peek_signal,
	peek_computed,
}

@(private)
get_signal :: proc(handle: Signal($T), loc := #caller_location) -> T {
	node := require_node(handle.key, .Signal, typeid_of(T), loc)

	track_read(node)

	return read_value(node, T)
}

@(private)
peek_signal :: proc(handle: Signal($T), loc := #caller_location) -> T {
	node := require_node(handle.key, .Signal, typeid_of(T), loc)

	return read_value(node, T)
}

@(private)
get_computed :: proc(handle: Computed($T), loc := #caller_location) -> T {
	return read_computed(handle, true, loc)
}

@(private)
peek_computed :: proc(handle: Computed($T), loc := #caller_location) -> T {
	return read_computed(handle, false, loc)
}

// Writes a new value and queues readers only when the value differs.
set :: proc(handle: Signal($T), next: T, loc := #caller_location) {
	node := require_node(handle.key, .Signal, typeid_of(T), loc)

	if node.storage == nil {
		return
	}

	value := (^Signal_Value(T))(node.storage)

	if value.current == next {
		return
	}

	if state.batch_iteration > 100 {
		panic("Pixora reactive cycle detected", loc)
	}

	if state.explicit_batch && node.snapshot_version == 0 {
		value.before_batch = value.current
		node.snapshot_version = node.version
		node.next_snapshot = state.snapshots
		state.snapshots = node
	}

	state.batch_depth += 1
	value.current = next
	node.version += 1
	notify_readers(node)
	end_batch()
}

@(private)
require_node :: proc(key: Key, kind: Node_Kind, value_type: typeid, loc: runtime.Source_Code_Location) -> ^Node {
	node, _ := lookup_slot(key).(^Node)

	if node == nil || node.kind != kind || node.owner.disposing || node.value_type != value_type {
		panic("Pixora signal or computed handle is disposed or invalid", loc)
	}

	return node
}

@(private)
read_computed :: proc(handle: Computed($T), tracked: bool, loc: runtime.Source_Code_Location) -> T {
	node := require_node(handle.key, .Computed, typeid_of(T), loc)

	if node.running {
		panic("Pixora computed cycle detected", loc)
	}

	state.holds += 1
	defer release_hold()

	state.batch_depth += 1
	defer end_batch()
	edge: ^Edge

	if tracked {
		edge = track_read(node)
	}

	refresh(node)

	if edge != nil && !edge.removed {
		edge.version = node.version
	}

	return read_value(node, T)
}

@(private)
read_value :: proc(node: ^Node, $T: typeid) -> T {
	when size_of(T) == 0 {
		zero: T

		return zero
	}

	return (^T)(node.value)^
}
