package pixora

import "base:runtime"

// Selects how elapsed time maps to interpolation progress.
Ease :: enum {
	Linear,
	Ease_In,
	Ease_Out,
	Ease_In_Out,
}

// Describes a delayed interpolation and an optional per-step completion callback.
Tween_Step :: struct {
	to, duration_ms, delay_ms: f32,
	easing: Ease,
	on_complete: proc(_: rawptr),
	data: rawptr,
}

// Maintains the active tween list and a snapshot safe to traverse during callbacks.
Tweens :: struct {
	first, last: ^Tween,
	snapshot: [dynamic]Tween_Visit,
}

// Pairs a pending tween with its scope so a canceled item can be skipped.
Tween_Visit :: struct {
	item: ^Tween,
	scope: Scope,
}

// Tracks one target’s queued steps and the progress of its current interpolation.
Tween :: struct {
	scope: Scope,
	owner: ^Tweens,
	previous, next: ^Tween,
	target: Signal(f32),
	steps: []Tween_Step,
	index: int,
	elapsed, from: f32,
	sampled: bool,
	allocator: runtime.Allocator,
}

// Cancels all owned interpolations and releases the traversal snapshot.
tweens_destroy :: proc(list: ^Tweens) {
	for list.first != nil {
		item := list.first
		owner := item.scope

		tween_unlink(item)
		dispose(owner)
	}
	delete(list.snapshot)
	list^ = {}
}

// Replaces any existing tween on this target and cancels when its owner is disposed.
tween :: proc(list: ^Tweens, owner: Scope, target: Signal(f32), steps: []Tween_Step) -> Scope {
	for existing := list.first; existing != nil; existing = existing.next {
		if existing.target == target {
			dispose(existing.scope)
			break
		}
	}

	if len(steps) == 0 { return {} }

	for step in steps {
		assert(
			step.duration_ms >= 0 &&
			step.delay_ms >= 0 &&
			step.duration_ms + step.delay_ms <= max(f32) &&
			abs(step.to) <= max(f32),
		)
	}
	item := new(Tween)

	item^ = {
		scope = create_child(owner),
		owner = list,
		previous = list.last,
		target = target,
		allocator = context.allocator,
		steps = make([]Tween_Step, len(steps)),
	}
	copy(item.steps, steps)

	if list.last == nil {
		list.first = item
	} else {
		list.last.next = item
	}

	list.last = item
	on_destroy(item.scope, item, tween_release)

	return item.scope
}

@(private)
tween_unlink :: proc(item: ^Tween) {
	list := item.owner

	if list == nil { return }

	item.owner = nil

	if item.previous == nil {
		list.first = item.next
	} else {
		item.previous.next = item.next
	}

	if item.next == nil {
		list.last = item.previous
	} else {
		item.next.previous = item.previous
	}

}

@(private)
tween_release :: proc(item: ^Tween) {
	tween_unlink(item)
	delete(item.steps, item.allocator)
	free(item, item.allocator)
}

// Advances active interpolations by elapsed milliseconds unless paused.
tweens_advance :: proc(list: ^Tweens, ms: f32, paused := false) {
	if paused { return }

	clear(&list.snapshot)
	for item := list.first; item != nil; item = item.next {
		append(&list.snapshot, Tween_Visit{item, item.scope})
	}
	for i := 0; i < len(list.snapshot); i += 1 {
		visit := list.snapshot[i]

		if !disposed(visit.scope) { tween_advance(visit.item, max(ms, 0)) }
	}
}

@(private)
ease :: proc(kind: Ease, t: f32) -> f32 {
	switch kind {
	case .Linear:
		return t
	case .Ease_In:
		return t * t
	case .Ease_Out:
		return 1 - (1 - t) * (1 - t)
	case .Ease_In_Out:
		if t < 0.5 { return 2 * t * t }

		return 1 - 2 * (1 - t) * (1 - t)
	}

	return t
}

@(private)
tween_advance :: proc(item: ^Tween, ms: f32) {
	remaining := ms
	owner := item.scope

	for !disposed(owner) {
		if _, ok := lookup_slot(item.target.key).(^Node); !ok {
			dispose(owner)

			return
		}

		step := item.steps[item.index]
		limit := step.delay_ms + step.duration_ms
		used := min(remaining, limit - item.elapsed)

		item.elapsed += used
		remaining -= used

		if item.elapsed < step.delay_ms { return }

		if !item.sampled {
			item.from = peek(item.target)
			item.sampled = true
		}

		ended := item.elapsed >= limit
		value := step.to

		if !ended {
			progress := ease(step.easing, (item.elapsed - step.delay_ms) / step.duration_ms)

			value = (1 - progress) * item.from + progress * step.to
		}

		set(item.target, value)

		if disposed(owner) || !ended { return }

		item.index += 1
		item.elapsed, item.sampled = 0, false

		if item.index == len(item.steps) { dispose(owner) }

		if step.on_complete != nil { step.on_complete(step.data) }
	}
}
