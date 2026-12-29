package pixora

import "base:runtime"

Ease :: enum {Linear, Ease_In, Ease_Out, Ease_In_Out}

Tween_Step :: struct {
	to, duration_ms, delay_ms: f32,
	easing: Ease,
	on_complete: proc(rawptr),
	data: rawptr,
}

Tweens :: struct {
	first, last: ^Tween,
	snapshot: [dynamic]Tween_Visit,
}

Tween_Visit :: struct {
	item: ^Tween,
	scope: Scope,
}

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

tweens_destroy :: proc(list: ^Tweens) {
	for list.first != nil {dispose(list.first.scope)}
	delete(list.snapshot)
	list^ = {}
}

tween :: proc(list: ^Tweens, owner: Scope, target: Signal(f32), steps: []Tween_Step) -> Scope {
	for existing := list.first; existing != nil; existing = existing.next {
		if existing.target == target {
			dispose(existing.scope)
			break
		}
	}
	if len(steps) == 0 {return {}}
	for step in steps {
		assert(step.duration_ms >= 0 && step.delay_ms >= 0 &&
		       step.duration_ms + step.delay_ms <= max(f32) && abs(step.to) <= max(f32))
	}
	item := new(Tween)
	item^ = {
		scope = create_child(owner),
		owner = list, previous = list.last,
		target = target, allocator = context.allocator,
		steps = make([]Tween_Step, len(steps)),
	}
	copy(item.steps, steps)
	if list.last != nil {
		list.last.next = item
	} else {
		list.first = item
	}
	list.last = item
	on_destroy(item.scope, item, tween_release)
	return item.scope
}

@(private)
tween_release :: proc(item: ^Tween) {
	list := item.owner
	if item.previous != nil {
		item.previous.next = item.next
	} else {
		list.first = item.next
	}
	if item.next != nil {
		item.next.previous = item.previous
	} else {
		list.last = item.previous
	}
	delete(item.steps, item.allocator)
	free(item, item.allocator)
}

tweens_advance :: proc(list: ^Tweens, ms: f32, paused := false) {
	if paused {return}
	clear(&list.snapshot)
	for item := list.first; item != nil; item = item.next {
		append(&list.snapshot, Tween_Visit{item, item.scope})
	}
	for visit in list.snapshot {
		if !disposed(visit.scope) {tween_advance(visit.item, max(ms, 0))}
	}
}

@(private)
ease :: proc(kind: Ease, t: f32) -> f32 {
	switch kind {
	case .Linear: return t
	case .Ease_In: return t * t
	case .Ease_Out: return 1 - (1 - t) * (1 - t)
	case .Ease_In_Out:
		if t < 0.5 {return 2 * t * t}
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
		if item.elapsed < step.delay_ms {return}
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
		if disposed(owner) || !ended {return}
		item.index += 1
		item.elapsed, item.sampled = 0, false
		if item.index == len(item.steps) {dispose(owner)}
		if step.on_complete != nil {step.on_complete(step.data)}
	}
}
