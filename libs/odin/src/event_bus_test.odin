#+build !js

package pixora

import "core:slice"
import "core:testing"

import "../test_support"

@(private)
Test_Event :: enum {
	Ping,
	Score,
}

@(private)
Bus_Probe :: struct {
	bus: Event_Bus(Test_Event, int),
	scope: Scope,
	calls: [dynamic]int,
	remove: Event_Subscription,
}

@(private)
record_event :: proc(probe: ^Bus_Probe, payload: int) -> string {
	append(&probe.calls, payload)

	return ""
}

@(private)
recursive_emit :: proc(probe: ^Bus_Probe, payload: int) -> string {
	return event_emit(&probe.bus, .Score, payload)
}

@(private)
mutate_subscriptions :: proc(probe: ^Bus_Probe, _payload: int) -> string {
	event_off(&probe.bus, probe.remove)
	event_on(&probe.bus, .Ping, probe.scope, probe, record_event)

	return "handler failure"
}

@(test)
bus_delivers_in_order_and_removes_once_before_recursion :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	probe := Bus_Probe {
		scope = scope_create(),
	}

	defer delete(probe.calls)
	defer dispose(probe.scope)

	event_bus_init(&probe.bus, probe.scope)
	event_on(&probe.bus, .Score, probe.scope, &probe, record_event)
	event_once(&probe.bus, .Score, probe.scope, &probe, recursive_emit)
	event_emit(&probe.bus, .Score, 42)
	testing.expect(t, slice.equal(probe.calls[:], []int{42, 42}))
	event_clear(&probe.bus)
	event_emit(&probe.bus, .Score, 13)
	testing.expect(t, slice.equal(probe.calls[:], []int{42, 42}))
}

@(test)
bus_skips_removed_and_new_subscriptions_and_reports_handler_errors :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	probe := Bus_Probe {
		scope = scope_create(),
	}

	defer delete(probe.calls)
	defer dispose(probe.scope)

	event_bus_init(&probe.bus, probe.scope)
	event_once(&probe.bus, .Ping, probe.scope, &probe, mutate_subscriptions)
	probe.remove = event_on(&probe.bus, .Ping, probe.scope, &probe, record_event)
	first := event_on(&probe.bus, .Ping, probe.scope, &probe, record_event)

	event_on(&probe.bus, .Ping, probe.scope, &probe, record_event)
	testing.expect_value(t, event_emit(&probe.bus, .Ping, 1), "handler failure")
	event_off(&probe.bus, first)
	event_off(&probe.bus, first)
	event_emit(&probe.bus, .Ping, 2)
	testing.expect(t, slice.equal(probe.calls[:], []int{1, 1, 2, 2}))
}

@(test)
bus_subscriptions_follow_explicit_scope_and_owner_disposal :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	probe := Bus_Probe {
		scope = scope_create(),
	}
	listener := create_child(probe.scope)

	defer delete(probe.calls)
	defer dispose(probe.scope)

	event_bus_init(&probe.bus, probe.scope)
	event_on(&probe.bus, .Score, listener, &probe, record_event)
	event_on(&probe.bus, .Score, probe.scope, &probe, record_event)
	dispose(listener)
	event_emit(&probe.bus, .Score, 1)
	testing.expect(t, slice.equal(probe.calls[:], []int{1}))
	dispose(probe.scope)
	event_emit(&probe.bus, .Score, 2)
	testing.expect(t, slice.equal(probe.calls[:], []int{1}))
}

@(test)
child_cleanup_emits_only_to_receivers_outside_the_disposing_subtree :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	data: struct {
		parent: Signal(int),
		inside_events, outside_events: int,
		bus: Event_Bus(int, int),
	}
	owner := scope_create()
	defer dispose(owner)
	parent := create_child(owner)
	first, second := create_child(parent), create_child(parent)

	data.parent = signal(parent, 1)
	event_bus_init(&data.bus, owner)
	event_on(&data.bus, 0, second, &data, proc(data: ^type_of(data), _: int) -> string {
		data.inside_events += get(data.parent)

		return ""
	})
	event_on(&data.bus, 0, owner, &data.outside_events, proc(count: ^int, payload: int) -> string {
		count^ += payload

		return ""
	})
	on_destroy(first, &data.bus, proc(bus: ^Event_Bus(int, int)) { event_emit(bus, 0, 1) })
	dispose(parent)
	testing.expect_value(t, data.inside_events, 0)
	testing.expect_value(t, data.outside_events, 1)
}
