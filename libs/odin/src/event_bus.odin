package pixora

// An independent synchronous bus. Keep its storage alive through delivery and owner disposal.
Event_Bus :: struct($Key, $Payload: typeid) {
	entries: [dynamic]^Event_Entry(Key, Payload),
	owner: Registration,
	scope: Scope,
	serial: u64,
	emitting: int,
	closed: bool,
}

// Identifies one subscription, even if the same handler was registered more than once.
Event_Subscription :: distinct u64

@(private)
Event_Entry :: struct($Key, $Payload: typeid) {
	bus: ^Event_Bus(Key, Payload),
	key: Key,
	id: Event_Subscription,
	once, removed: bool,
	cleanup: Registration,
	owner: Scope,
	data: rawptr,
	handler: proc(data: rawptr, payload: Payload) -> string,
}

// Opens a bus whose owner closes it automatically. Dispose it before reopening the same storage.
event_bus_init :: proc(bus: ^Event_Bus($Key, $Payload), owner: Scope) {
	assert(bus.emitting == 0 && bus.owner == {})
	bus.closed = false
	bus.scope = owner
	bus.entries.allocator = context.allocator
	bus.owner = on_destroy(owner, bus, event_bus_destroy)
}

// Closes the bus and releases subscriptions, including during an emission.
event_bus_destroy :: proc(bus: ^Event_Bus($Key, $Payload)) {
	bus.closed = true
	unregister(bus.owner)
	bus.owner = {}
	event_clear(bus)
}

// Subscribes until removed or until either scope closes.
event_on :: proc(
	bus: ^Event_Bus($Key, $Payload),
	key: Key,
	owner: Scope,
	data: ^$D,
	handler: proc(data: ^D, payload: Payload) -> string,
) -> Event_Subscription {
	return event_add(bus, key, owner, {data, transmute(proc(data: rawptr, payload: Payload) -> string)handler}, false)
}

// Subscribes for one invocation, even when the callback emits recursively.
event_once :: proc(
	bus: ^Event_Bus($Key, $Payload),
	key: Key,
	owner: Scope,
	data: ^$D,
	handler: proc(data: ^D, payload: Payload) -> string,
) -> Event_Subscription {
	return event_add(bus, key, owner, {data, transmute(proc(data: rawptr, payload: Payload) -> string)handler}, true)
}

@(private)
Event_Handler :: struct($Payload: typeid) {
	data: rawptr,
	run: proc(data: rawptr, payload: Payload) -> string,
}

@(private)
event_add :: proc(
	bus: ^Event_Bus($Key, $Payload),
	key: Key,
	owner: Scope,
	handler: Event_Handler(Payload),
	once: bool,
) -> Event_Subscription {
	if bus.closed || disposed(owner) { return {} }

	allocator := bus.entries.allocator
	entry := new(Event_Entry(Key, Payload), allocator)

	bus.serial += 1
	entry^ = {bus, key, Event_Subscription(bus.serial), once, false, {}, owner, handler.data, handler.run}
	append(&bus.entries, entry)
	entry.cleanup = on_destroy(owner, entry, event_detach)

	return entry.id
}

// Removes one subscription. Repeating a removal has no effect.
event_off :: proc(bus: ^Event_Bus($Key, $Payload), id: Event_Subscription) {
	for entry in bus.entries {
		if entry.id == id {
			event_detach(entry)

			return
		}
	}
}

// Removes all current subscriptions. An open bus can still accept new ones.
event_clear :: proc(bus: ^Event_Bus($Key, $Payload)) {
	for entry in bus.entries { event_mark_removed(entry) }

	event_compact(bus)
}

// Delivers in subscription order and returns the first handler error. The bus owner stays alive through the emission
// and each listener can use its live scope through its callback. Explicit removal still takes effect immediately.
event_emit :: proc(bus: ^Event_Bus($Key, $Payload), key: Key, payload: Payload) -> (error: string) {
	count := len(bus.entries)

	if count == 0 { return }

	guard: Scope_Borrow

	scope_borrow(&guard, bus.scope)
	defer scope_return(&guard)

	bus.emitting += 1
	defer event_end_emit(bus)

	for i in 0 ..< count {
		entry := bus.entries[i]

		if entry.removed || entry.key != key { continue }

		owner, _ := lookup_slot(entry.owner.key).(^Scope_State)

		if owner == nil || scope_is_disposing(owner) { continue }

		if entry.once { event_mark_removed(entry) }

		listener: Scope_Borrow

		scope_borrow(&listener, entry.owner)
		defer scope_return(&listener)

		failure := entry.handler(entry.data, payload)

		if error == "" { error = failure }
	}

	return
}

@(private)
event_end_emit :: proc(bus: ^Event_Bus($Key, $Payload)) {
	bus.emitting -= 1
	event_compact(bus)
}

@(private)
event_detach :: proc(entry: ^Event_Entry($Key, $Payload)) {
	event_mark_removed(entry)
	event_compact(entry.bus)
}

@(private)
event_mark_removed :: proc(entry: ^Event_Entry($Key, $Payload)) {
	entry.removed = true
	unregister(entry.cleanup)
	entry.cleanup = {}
}

@(private)
event_compact :: proc(bus: ^Event_Bus($Key, $Payload)) {
	if bus.emitting != 0 { return }

	remaining := 0

	for entry in bus.entries {
		if entry.removed {
			free(entry, bus.entries.allocator)
		} else {
			bus.entries[remaining] = entry
			remaining += 1
		}
	}

	resize(&bus.entries, remaining)

	if !bus.closed { return }

	delete(bus.entries)
	bus.entries = nil
}
