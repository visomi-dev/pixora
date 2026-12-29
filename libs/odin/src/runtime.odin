package pixora

import "base:intrinsics"
import "base:runtime"

@(private)
Key :: struct {
	slot: int,
	serial: u64,
}

@(private)
Entry :: union {
	^Scope_State,
	^Registration_State,
	^Node,
}

@(private)
Slot :: struct {
	serial: u64,
	entry: Entry,
	next_free: int,
}

@(private)
Runtime :: struct {
	allocator: runtime.Allocator,
	slots: [dynamic]Slot,
	free_slot: int,
	live_slots: int,
	holds: int,
	borrows: ^Scope_Borrow,
	first_disposal, last_disposal: ^Scope_State,
	draining_disposals: bool,
	retired_nodes: ^Node,
	retired_edges: ^Edge,
	tracking: ^Node,
	tracking_depth: int,
	untracked_depth: int,
	running_effect: ^Node,
	batch_depth: int,
	batch_iteration: int,
	explicit_batch: bool,
	snapshots: ^Node,
	pending: ^Node,
	flushing: ^Node,
}

@(private, thread_local)
state: Runtime

// A serial is unique even across threads and after all the local slots are freed.
@(private)
last_serial: u64

@(private)
next_serial :: proc() -> u64 {
	for {
		last := intrinsics.atomic_load_explicit(&last_serial, .Relaxed)

		if last == max(u64) {
			panic("Pixora handle serials exhausted")
		}

		if _, ok := intrinsics.atomic_compare_exchange_strong_explicit(&last_serial, last, last + 1, .Relaxed, .Relaxed);
		   ok {
			return last + 1
		}
	}
}

@(private)
insert_slot :: proc(entry: Entry) -> Key {
	serial := next_serial()
	index := state.free_slot

	if index == 0 {
		append(&state.slots, Slot{serial = serial, entry = entry})
		index = len(state.slots)
	} else {
		state.free_slot = state.slots[index - 1].next_free
		state.slots[index - 1] = {
			serial = serial,
			entry = entry,
		}
	}

	state.live_slots += 1

	return {index, serial}
}

@(private)
lookup_slot :: proc(key: Key) -> Entry {
	if key.serial == 0 || key.slot <= 0 || key.slot > len(state.slots) {
		return nil
	}

	slot := state.slots[key.slot - 1]

	if slot.serial != key.serial {
		return nil
	}

	return slot.entry
}

@(private)
release_slot :: proc(key: Key) {
	state.slots[key.slot - 1] = {
		next_free = state.free_slot,
	}
	state.free_slot = key.slot
	state.live_slots -= 1
}

// Callbacks can remove nodes or edges while an evaluator still has them on its stack.
// Unlink immediately, and reclaim the detached graph after the last evaluator returns.
@(private)
release_hold :: proc() {
	state.holds -= 1
	collect_retired()
}

@(private)
collect_retired :: proc() {
	if state.holds != 0 {
		return
	}

	for state.retired_edges != nil {
		edge := state.retired_edges

		state.retired_edges = edge.next_retired
		free(edge, state.allocator)
	}
	for state.retired_nodes != nil {
		node := state.retired_nodes

		state.retired_nodes = node.next_retired

		if node.storage != nil {
			free(node.storage, state.allocator)
		}

		free(node, state.allocator)
	}

	if state.live_slots != 0 || state.allocator.procedure == nil { return }

	delete(state.slots)
	state.slots = nil
	state.free_slot = 0
	state.allocator = {}
}

@(private)
Callback :: struct {
	data: rawptr,
	run: proc(data: rawptr),
}

@(private)
make_callback :: proc(data: ^$D, callback: proc(data: ^D)) -> Callback {
	// Both callback types use the Odin calling convention and one pointer argument.
	return {data, transmute(proc(data: rawptr))callback}
}

@(private)
invoke_cleanup :: proc(callback: Callback) {
	previous_tracking := state.tracking
	previous_effect := state.running_effect

	state.tracking = nil
	state.running_effect = nil
	state.holds += 1
	defer release_hold()
	defer {
		state.tracking = previous_tracking
		state.running_effect = previous_effect
	}

	callback.run(callback.data)
}
