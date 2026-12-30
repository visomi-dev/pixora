#+build !js

package pixora

import "core:testing"

import "../test_support"

@(private)
record_cleanup :: proc(count: ^int) {
	count^ += 1
}

@(test)
disposes_children_first_then_cleanups_in_reverse_registration_order :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	Calls :: struct {
		parent: Scope,
		order: [5]string,
		count: int,
	}

	record :: proc(calls: ^Calls, name: string) {
		calls.order[calls.count] = name
		calls.count += 1
	}

	parent := scope_create()
	child := create_child(parent)
	sibling := create_child(parent)
	grandchild := create_child(child)
	calls := Calls {
		parent = parent,
	}

	on_destroy(parent, &calls, proc(c: ^Calls) { record(c, "first parent cleanup") })
	on_destroy(parent, &calls, proc(c: ^Calls) {
		record(c, "second parent cleanup")
		dispose(c.parent)
	})
	on_destroy(child, &calls, proc(c: ^Calls) { record(c, "child cleanup") })
	on_destroy(sibling, &calls, proc(c: ^Calls) { record(c, "sibling cleanup") })
	on_destroy(grandchild, &calls, proc(c: ^Calls) { record(c, "grandchild cleanup") })

	testing.expect(t, !disposed(parent))
	dispose(parent)
	dispose(parent)
	testing.expect(t, disposed(parent))
	testing.expect(t, disposed(child))
	testing.expect(t, disposed(sibling))
	testing.expect(t, disposed(grandchild))
	testing.expect_value(
		t,
		calls.order,
		[5]string {
			"grandchild cleanup",
			"child cleanup",
			"sibling cleanup",
			"second parent cleanup",
			"first parent cleanup",
		},
	)
}

@(test)
detaches_a_disposed_child_from_its_parent :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	parent := scope_create()
	child := create_child(parent)
	calls: int

	on_destroy(child, &calls, record_cleanup)

	dispose(child)
	testing.expect(t, !disposed(parent))
	testing.expect_value(t, calls, 1)

	replacement := scope_create()
	defer dispose(replacement)

	dispose(parent)
	testing.expect(t, !disposed(replacement))
	testing.expect_value(t, calls, 1)
}

@(test)
unregisters_individual_cleanup_registrations_without_running_them :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	calls: int
	reg := on_destroy(scope, &calls, record_cleanup)

	on_destroy(scope, &calls, record_cleanup)
	unregister(reg)
	unregister(reg)
	testing.expect_value(t, calls, 0)

	dispose(scope)
	testing.expect_value(t, calls, 1)
}

@(test)
unregisters_a_pending_cleanup_from_another_cleanup :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	calls: int
	reg := on_destroy(scope, &calls, record_cleanup)

	on_destroy(scope, &reg, proc(r: ^Registration) { unregister(r^) })
	dispose(scope)
	testing.expect_value(t, calls, 0)
}

@(test)
runs_late_cleanup_immediately_on_a_disposed_scope :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()

	dispose(scope)
	calls: int
	reg := on_destroy(scope, &calls, record_cleanup)

	testing.expect_value(t, calls, 1)
	unregister(reg)
	dispose(scope)
	testing.expect_value(t, calls, 1)
}

when !testing.INLINE {
	@(test)
	rejects_creating_a_child_of_a_disposed_scope :: proc(t: ^testing.T) {
		context.allocator = test_support.heap_allocator(t)

		scope := scope_create()

		dispose(scope)
		testing.expect_assert(t, "Pixora scope is disposed or belongs to another thread")
		create_child(scope)
	}

	@(test)
	rejects_creating_a_signal_in_a_disposed_scope :: proc(t: ^testing.T) {
		context.allocator = test_support.heap_allocator(t)

		scope := scope_create()

		dispose(scope)
		testing.expect_assert(t, "Pixora scope is disposed or belongs to another thread")
		signal(scope, 0)
	}

	@(test)
	rejects_creating_a_computed_in_a_disposed_scope :: proc(t: ^testing.T) {
		context.allocator = test_support.heap_allocator(t)

		scope := scope_create()

		dispose(scope)
		value := 0

		testing.expect_assert(t, "Pixora scope is disposed or belongs to another thread")
		computed(scope, &value, proc(v: ^int) -> int { return v^ })
	}
}

@(test)
child_cleanup_does_not_rerun_a_sibling_effect_reading_their_parent :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	owner := scope_create()
	defer dispose(owner)
	parent := object_create(owner)
	first, second := object_add(parent), object_add(parent)
	data: struct {
		parent, external: Signal(int),
		effect_runs: int,
	}

	data.parent, data.external = signal(parent.scope, 1), signal(owner, 0)

	on_destroy(first.scope, &data.external, proc(value: ^Signal(int)) { set(value^, 1) })
	effect(second.scope, &data, proc(data: ^type_of(data)) {
		data.effect_runs += get(data.parent) + get(data.external)
	})
	destroy(parent)
	testing.expect_value(t, data.effect_runs, 1)
	testing.expect_value(t, peek(data.external), 1)
}
