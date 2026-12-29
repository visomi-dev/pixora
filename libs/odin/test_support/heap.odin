#+build !js

package test_support

import "base:runtime"
import "core:mem"
import "core:testing"

@(private)
Heap_Test :: struct {
	t: ^testing.T,
	tracker: mem.Tracking_Allocator,
}

// Tracks allocations and forwards individual frees to the heap so AddressSanitizer can see them.
heap_allocator :: proc(t: ^testing.T) -> runtime.Allocator {
	return mem.tracking_allocator(heap_tracker(t))
}

// Tracks the test heap and exposes allocation counters for tests that measure reuse.
heap_tracker :: proc(t: ^testing.T) -> ^mem.Tracking_Allocator {
	heap := runtime.heap_allocator()
	owner := new(Heap_Test, heap)

	owner.t = t
	mem.tracking_allocator_init(&owner.tracker, heap, heap)
	owner.tracker.bad_free_callback = mem.tracking_allocator_bad_free_callback_add_to_array
	testing.cleanup(t, finish_heap_test, owner)

	return &owner.tracker
}

@(private)
finish_heap_test :: proc(data: rawptr) {
	owner := (^Heap_Test)(data)
	defer free(owner, runtime.heap_allocator())
	defer mem.tracking_allocator_destroy(&owner.tracker)

	for _, allocation in owner.tracker.allocation_map {
		testing.expectf(owner.t, false, "Leaked %d heap bytes allocated at %v", allocation.size, allocation.location)
	}
	for bad_free in owner.tracker.bad_free_array {
		testing.expectf(owner.t, false, "Bad heap free at %v", bad_free.location)
	}
}
