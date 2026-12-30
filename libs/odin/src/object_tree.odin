package pixora

// Moves a child before a sibling, or to the end with nil. Invalid sibling relationships return false.
object_move_before :: proc(obj: ^Object, before: ^Object) -> bool {
	parent := obj.parent

	if parent == nil { return false }

	if before != nil && before.parent != parent { return false }

	if before != obj && obj.next != before {
		unlink_object(obj)
		link_object(obj, parent, before)
		object_redraw(obj)
	}

	return true
}

// Appends an object to a new parent, preserving its world transform and moving its scope with it.
// Returns false for a cycle, a scope being disposed, or a singular destination transform.
object_reparent :: proc(obj, parent: ^Object) -> bool {
	if parent == nil { return false }

	if obj.parent == parent { return object_move_before(obj, nil) }

	if obj.layout_item != nil { return false }

	owner, _ := lookup_slot(obj.scope.key).(^Scope_State)
	destination, _ := lookup_slot(parent.scope.key).(^Scope_State)

	if owner == nil || owner.disposing || destination == nil { return false }

	for scope := destination; scope != nil; scope = scope.parent {
		if scope == owner || scope.disposing { return false }
	}

	inverse, ok := affine_inverse(object_world_transform(parent))

	if !ok { return false }

	local := affine_compose(inverse, object_world_transform(obj))

	object_redraw(obj)
	detach_child(owner)
	attach_child_scope(owner, destination)
	unlink_object(obj)
	link_object(obj, parent, nil)
	set_object_transform(obj, local)
	object_redraw(obj)

	return true
}

@(private)
unlink_object :: proc(obj: ^Object) {
	parent := obj.parent

	if parent == nil { return }

	ui_unlink_branch(obj)

	if obj.previous == nil {
		parent.first_child = obj.next
	} else {
		obj.previous.next = obj.next
	}

	if obj.next == nil {
		parent.last_child = obj.previous
	} else {
		obj.next.previous = obj.previous
	}

	obj.parent, obj.previous, obj.next = nil, nil, nil
}

@(private)
link_object :: proc(obj, parent, before: ^Object) {
	obj.parent = parent
	obj.next = before

	if before == nil {
		obj.previous = parent.last_child
		parent.last_child = obj
	} else {
		obj.previous = before.previous
		before.previous = obj
	}

	if obj.previous == nil {
		parent.first_child = obj
	} else {
		obj.previous.next = obj
	}

	ui_link_branch(obj)
}
