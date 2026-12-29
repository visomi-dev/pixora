#+build !js

package pixora

import "core:testing"

import "../test_support"

@(test)
cleans_up_before_rerunning_and_unsubscribes_when_its_scope_is_disposed :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(int),
		derived: Computed(int),
		value: int,
		calls: [4]int,
		count: int,
	}
	source_scope := scope_create()
	defer dispose(source_scope)
	scope := scope_create()
	data := Fixture {
		source = signal(source_scope, 1),
	}

	data.derived = computed(scope, &data, proc(f: ^Fixture) -> int { return get(f.source) * 2 })
	effect(scope, &data, proc(f: ^Fixture) {
		f.value = get(f.derived)
		f.calls[f.count] = f.value
		f.count += 1
		on_cleanup(f, proc(cleaned: ^Fixture) {
			cleaned.calls[cleaned.count] = -cleaned.value
			cleaned.count += 1
		})
	})
	set(data.source, 2)
	dispose(scope)
	set(data.source, 3)
	testing.expect_value(t, data.calls, [4]int{2, -2, 4, -4})
	testing.expect_value(t, data.count, 4)
}

@(test)
can_be_disposed_early_and_unregisters_from_its_owner :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(int),
		runs, cleanups: int,
	}
	scope := scope_create()
	data := Fixture {
		source = signal(scope, 1),
	}
	handle := effect(scope, &data, proc(f: ^Fixture) {
		_ = get(f.source)
		f.runs += 1
		on_cleanup(&f.cleanups, record_cleanup)
	})

	stop(handle)
	stop(handle)
	set(data.source, 2)
	testing.expect_value(t, data.runs, 1)
	testing.expect_value(t, data.cleanups, 1)
	dispose(scope)
	testing.expect_value(t, data.cleanups, 1)
}

@(test)
releases_an_effect_when_its_first_run_disposes_its_scope :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(int),
		scope: Scope,
		runs, cleanups: int,
	}
	source_scope := scope_create()
	defer dispose(source_scope)
	data := Fixture {
		source = signal(source_scope, 0),
		scope = scope_create(),
	}
	handle := effect(data.scope, &data, proc(f: ^Fixture) {
		_ = get(f.source)
		f.runs += 1
		dispose(f.scope)
		on_cleanup(&f.cleanups, record_cleanup)
	})

	stop(handle)
	set(data.source, 1)
	testing.expect(t, disposed(data.scope))
	testing.expect_value(t, data.runs, 1)
	testing.expect_value(t, data.cleanups, 1)
}

@(test)
runs_effect_cleanups_in_scope_registration_order :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		items: [4]int,
		count: int,
	}

	push :: proc(f: ^Fixture, value: int) {
		f.items[f.count] = value
		f.count += 1
	}

	scope := scope_create()
	data: Fixture

	on_destroy(scope, &data, proc(f: ^Fixture) { push(f, 1) })
	effect(scope, &data, proc(f: ^Fixture) {
		on_cleanup(f, proc(cleaned: ^Fixture) { push(cleaned, 2) })
		on_cleanup(f, proc(cleaned: ^Fixture) { push(cleaned, 3) })
	})
	on_destroy(scope, &data, proc(f: ^Fixture) { push(f, 4) })
	dispose(scope)
	testing.expect_value(t, data.items, [4]int{4, 3, 2, 1})
}

@(test)
stopping_during_a_rerun_waits_for_the_callback_to_return :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(bool),
		handle: Effect,
		runs, cleanups, cleanups_during_stop: int,
	}
	scope := scope_create()
	defer dispose(scope)
	data := Fixture {
		source = signal(scope, false),
	}

	data.handle = effect(scope, &data, proc(f: ^Fixture) {
		f.runs += 1

		if !get(f.source) { return }

		stop(f.handle)
		on_cleanup(&f.cleanups, record_cleanup)
		f.cleanups_during_stop = f.cleanups
	})
	set(data.source, true)
	set(data.source, false)
	testing.expect_value(t, data.runs, 2)
	testing.expect_value(t, data.cleanups_during_stop, 0)
	testing.expect_value(t, data.cleanups, 1)
}

@(test)
stopping_from_cleanup_skips_the_rerun :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		test: ^testing.T,
		scope: Scope,
		source: Signal(bool),
		runs, cleanups: int,
	}
	scope := scope_create()
	data := Fixture {
		test = t,
		scope = scope,
		source = signal(scope, false),
	}

	effect(scope, &data, proc(f: ^Fixture) {
		f.runs += 1
		_ = get(f.source)
		on_cleanup(f, proc(cleaned: ^Fixture) {
			cleaned.cleanups += 1
			dispose(cleaned.scope)
			testing.expect(cleaned.test, !disposed(cleaned.scope))
		})
	})
	set(data.source, true)
	testing.expect(t, disposed(scope))
	testing.expect_value(t, data.runs, 1)
	testing.expect_value(t, data.cleanups, 1)
}

@(test)
disposing_a_scope_removes_its_effects_from_an_open_batch :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Fixture :: struct {
		source: Signal(int),
		runs: int,
	}
	owner := scope_create()
	defer dispose(owner)
	effect_scope := create_child(owner)
	data := Fixture {
		source = signal(owner, 0),
	}

	effect(effect_scope, &data, proc(f: ^Fixture) {
		_ = get(f.source)
		f.runs += 1
	})

	if batch() {
		set(data.source, 1)
		dispose(effect_scope)
	}

	testing.expect_value(t, data.runs, 1)
}

when !testing.INLINE {
	@(test)
	effect_requires_a_live_scope :: proc(t: ^testing.T) {
		context.allocator = test_support.heap_allocator(t)

		scope := scope_create()

		dispose(scope)
		calls: int

		testing.expect_assert(t, "Pixora scope is disposed or belongs to another thread")
		effect(scope, &calls, record_cleanup)
	}
}
