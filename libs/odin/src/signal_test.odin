#+build !js

package pixora

import "core:mem"
import "core:testing"

import "../test_support"

@(test)
recomputes_a_diamond_once_without_observing_intermediate_values :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(int),
		left, right, total: Computed(int),
		combined: int,
		values: [2]int,
		runs: int,
	}
	scope := scope_create()
	defer dispose(scope)
	data := Fixture {
		source = signal(scope, 1),
	}

	data.left = computed(scope, &data, proc(f: ^Fixture) -> int { return get(f.source) * 2 })
	data.right = computed(scope, &data, proc(f: ^Fixture) -> int { return get(f.source) * 3 })
	data.total = computed(scope, &data, proc(f: ^Fixture) -> int {
		f.combined += 1

		return get(f.left) + get(f.right)
	})
	testing.expect_value(t, data.combined, 0)

	effect(scope, &data, proc(f: ^Fixture) {
		f.values[f.runs] = get(f.total)
		f.runs += 1
	})
	set(data.source, 2)
	testing.expect_value(t, data.values, [2]int{5, 10})
	testing.expect_value(t, data.runs, 2)
	testing.expect_value(t, data.combined, 2)
	testing.expect_value(t, peek(data.total), 10)
	testing.expect_value(t, data.combined, 2)
}

@(test)
batches_writes_and_leaves_untracked_reads_out_of_the_dependencies :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		x, y, offset: Signal(int),
		offset_value: Computed(int),
		values: [2]int,
		runs: int,
	}
	scope := scope_create()
	defer dispose(scope)
	data := Fixture {
		x = signal(scope, 1),
		y = signal(scope, 2),
		offset = signal(scope, 0),
	}

	data.offset_value = computed(scope, &data, proc(f: ^Fixture) -> int { return get(f.offset) })
	effect(scope, &data, proc(f: ^Fixture) {
		offset := 0

		if untracked() {
			offset = get(f.offset_value)
		}

		f.values[f.runs] = get(f.x) + get(f.y) + offset
		f.runs += 1
	})
	set(data.offset, 1)

	if batch() {
		set(data.x, 3)

		if batch() {
			set(data.y, 4)
			testing.expect_value(t, get(data.y), 4)
		}

		testing.expect_value(t, data.runs, 1)
		testing.expect_value(t, data.values[0], 3)
	}

	testing.expect_value(t, data.runs, 2)
	testing.expect_value(t, data.values, [2]int{3, 8})
}

@(test)
reverted_batch_skips_readers_that_did_not_see_the_intermediate_value :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(int),
		derived: Computed(int),
		last, runs: int,
	}
	scope := scope_create()
	defer dispose(scope)
	data := Fixture {
		source = signal(scope, 1),
	}

	data.derived = computed(scope, &data, proc(f: ^Fixture) -> int { return get(f.source) * 2 })
	effect(scope, &data, proc(f: ^Fixture) {
		f.last = get(f.source)
		f.runs += 1
	})

	if batch() {
		set(data.source, 2)
		testing.expect_value(t, peek(data.derived), 4)
		set(data.source, 1)
	}

	testing.expect_value(t, data.runs, 1)
	testing.expect_value(t, peek(data.derived), 2)
	set(data.source, 3)
	testing.expect_value(t, data.last, 3)
	testing.expect_value(t, peek(data.derived), 6)
}

@(test)
updates_dynamic_dependencies_and_skips_equal_signal_writes :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		use_left: Signal(bool),
		left, right: Signal(int),
		selected: Computed(int),
		last, computes, runs: int,
	}
	scope := scope_create()
	defer dispose(scope)
	data := Fixture {
		use_left = signal(scope, true),
		left = signal(scope, 1),
		right = signal(scope, 2),
	}

	data.selected = computed(scope, &data, proc(f: ^Fixture) -> int {
		f.computes += 1

		return get(f.left) if get(f.use_left) else get(f.right)
	})
	effect(scope, &data, proc(f: ^Fixture) {
		f.last = get(f.selected)
		f.runs += 1
	})

	set(data.left, 1)
	set(data.right, 3)
	testing.expect_value(t, data.computes, 1)
	testing.expect_value(t, data.runs, 1)
	set(data.use_left, false)
	testing.expect_value(t, data.last, 3)
	set(data.left, 4)
	testing.expect_value(t, data.computes, 2)
	testing.expect_value(t, data.runs, 2)
	set(data.right, 5)
	testing.expect_value(t, data.last, 5)
	testing.expect_value(t, data.computes, 3)
	testing.expect_value(t, data.runs, 3)
}

@(test)
unchanged_computed_does_not_rerun_its_readers :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(int),
		parity: Computed(int),
		computes, runs: int,
	}
	scope := scope_create()
	defer dispose(scope)
	data := Fixture {
		source = signal(scope, 1),
	}

	data.parity = computed(scope, &data, proc(f: ^Fixture) -> int {
		f.computes += 1

		return get(f.source) % 2
	})
	effect(scope, &data, proc(f: ^Fixture) {
		_ = get(f.parity)
		f.runs += 1
	})
	set(data.source, 3)
	testing.expect_value(t, data.computes, 2)
	testing.expect_value(t, data.runs, 1)
	set(data.source, 4)
	testing.expect_value(t, data.runs, 2)
}

@(test)
allows_an_effect_to_write_to_its_own_dependency_until_it_settles :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(int),
		runs: int,
	}
	scope := scope_create()
	defer dispose(scope)
	data := Fixture {
		source = signal(scope, 0),
	}

	effect(scope, &data, proc(f: ^Fixture) {
		f.runs += 1
		value := get(f.source)

		if value < 3 {
			set(f.source, value + 1)
		}
	})
	testing.expect_value(t, data.runs, 4)
	testing.expect_value(t, peek(data.source), 3)
}

@(test)
allows_a_computed_to_dispose_its_own_scope_mid_run :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		scope: Scope,
		source: Signal(int),
	}
	scope := scope_create()
	data := Fixture {
		scope = scope,
		source = signal(scope, 5),
	}
	value := computed(scope, &data, proc(f: ^Fixture) -> int {
		current := get(f.source)

		dispose(f.scope)

		return current * 2
	})

	testing.expect_value(t, get(value), 10)
	testing.expect(t, disposed(scope))
}

@(test)
reclaims_cross_scope_edges_values_and_shared_tables :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		active: Signal(bool),
		source: Signal(int),
		mirror: Computed(int),
		runs: int,
		caller_allocator: mem.Allocator,
		saw_caller_allocator: bool,
	}

	mirror_value :: proc(f: ^Fixture) -> int {
		return get(f.source)
	}

	caller_allocator := context.allocator

	graph_scope :: proc(tracker: ^mem.Tracking_Allocator) -> Scope {
		context.allocator = mem.tracking_allocator(tracker)

		return scope_create()
	}

	for _ in 0 ..< 4 {
		tracker := test_support.heap_tracker(t)
		owner := graph_scope(tracker)
		data := Fixture {
			active = signal(owner, false),
			caller_allocator = caller_allocator,
		}

		effect(owner, &data, proc(f: ^Fixture) {
			f.saw_caller_allocator = context.allocator.data == f.caller_allocator.data
			f.runs += 1

			if get(f.active) {
				_ = get(f.mirror)
			}
		})
		baseline := len(tracker.allocation_map)

		for i in 0 ..< 64 {
			temporary := scope_create()

			data.source = signal(temporary, i)
			data.mirror = computed(temporary, &data, mirror_value)
			set(data.active, true)
			runs := data.runs

			dispose(temporary)
			testing.expect_value(t, data.runs, runs)
			set(data.active, false)
			testing.expect_value(t, data.runs, runs + 1)
			testing.expect_value(t, len(tracker.allocation_map), baseline)
		}
		testing.expect(t, data.saw_caller_allocator)
		dispose(owner)
		testing.expect_value(t, len(tracker.allocation_map), 0)
	}
}

when !testing.INLINE {
	@(test)
	get_rejects_a_stale_signal_after_its_slot_is_reused :: proc(t: ^testing.T) {
		context.allocator = test_support.heap_allocator(t)

		scope := scope_create()
		old := signal(scope, 1)

		dispose(scope)
		replacement := scope_create()
		fresh := signal(replacement, 2)

		testing.expect_value(t, get(fresh), 2)
		testing.expect(t, old != fresh)
		dispose(scope)
		testing.expect(t, !disposed(replacement))
		dispose(replacement)
		testing.expect_assert(t, "Pixora signal or computed handle is disposed or invalid")
		_ = get(old)
	}

	@(test)
	peek_rejects_a_stale_computed :: proc(t: ^testing.T) {
		context.allocator = test_support.heap_allocator(t)

		scope := scope_create()
		source := signal(scope, 0)
		value := computed(scope, &source, proc(s: ^Signal(int)) -> int { return get(s^) })

		dispose(scope)
		testing.expect_assert(t, "Pixora signal or computed handle is disposed or invalid")
		_ = peek(value)
	}

	@(test)
	set_reports_the_stale_handle_at_the_caller_location :: proc(t: ^testing.T) {
		context.allocator = test_support.heap_allocator(t)

		check :: proc(test: ^testing.T, value: Signal(int), loc := #caller_location) {
			testing.expect_assert(test, loc)
			set(value, 2, loc)
		}
		scope := scope_create()
		source := signal(scope, 1)

		dispose(scope)
		check(t, source)
	}
}
