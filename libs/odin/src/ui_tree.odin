package pixora

@(private)
ui_branch :: proc(object: ^Object) -> bool {
	return object.first_ui_child != nil || object.button != nil || object.scroll != nil
}

// Links the nearest participating siblings. Ordinary object mutations never walk their siblings.
@(private)
ui_link_branch :: proc(object: ^Object) {
	parent := object.parent

	if parent == nil || object.ui_linked || !ui_branch(object) { return }

	following := object.next

	for following != nil && !following.ui_linked { following = following.next }

	previous := parent.last_ui_child

	if following != nil { previous = following.ui_previous }

	object.ui_linked = true
	object.ui_previous, object.ui_next = previous, following

	if previous == nil {
		parent.first_ui_child = object
	} else {
		previous.ui_next = object
	}

	if following == nil {
		parent.last_ui_child = object
	} else {
		following.ui_previous = object
	}

	ui_link_branch(parent)
}

@(private)
ui_unlink_branch :: proc(object: ^Object) {
	if !object.ui_linked { return }

	parent := object.parent
	previous, following := object.ui_previous, object.ui_next

	if previous == nil {
		parent.first_ui_child = following
	} else {
		previous.ui_next = following
	}

	if following == nil {
		parent.last_ui_child = previous
	} else {
		following.ui_previous = previous
	}

	object.ui_linked = false
	object.ui_previous, object.ui_next = nil, nil

	if !ui_branch(parent) { ui_unlink_branch(parent) }
}
