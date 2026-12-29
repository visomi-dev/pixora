package pixora

// An identity-based event from an accessible control. The app ignores stale or hidden targets.
Ui_Event :: struct {
	kind: Ui_Event_Kind,
	id: u64,
}

// Browser focus, blur and native button activation go through the input queue.
Ui_Event_Kind :: enum {
	Focus,
	Blur,
	Activate,
}

// A visible control in scene order, with logical viewport bounds and a borrowed name.
Ui_Control :: struct {
	id: u64,
	bounds: Rect,
	name: string,
	disabled, region: bool,
}

// The app owns focus and a reusable snapshot for the host. Browser hosts supply native Tab order.
Ui :: struct {
	external_tab: bool,
	version: u64,
	stage: ^Object,
	viewport: ^Viewport,
	controls, previous: [dynamic]Ui_Control,
	names, previous_names: [dynamic]byte,
	targets: [dynamic]Pointer_Ref,
	focused, space, wheel_route: Pointer_Ref,
	wheel_frame: u64,
	wheel_regions: int,
	animating: bool,
}

@(private)
ui_init :: proc(ui: ^Ui, stage: ^Object, view: ^Viewport) {
	ui.stage, ui.viewport = stage, view
	allocator := context.allocator

	ui.controls.allocator, ui.previous.allocator, ui.targets.allocator = allocator, allocator, allocator
	ui.names.allocator, ui.previous_names.allocator = allocator, allocator
}

@(private)
ui_destroy :: proc(ui: ^Ui) {
	delete(ui.controls)
	delete(ui.previous)
	delete(ui.names)
	delete(ui.previous_names)
	delete(ui.targets)
}

// Borrows the latest accessibility snapshot until the next app frame.
ui_controls :: proc(ui: ^Ui) -> []Ui_Control {
	return ui.controls[:]
}

@(private)
ui_frame :: proc(ui: ^Ui, route: ^Object, ms: f64, dirty: bool) {
	if !ui_branch(ui.stage) && len(ui.controls) == 0 { return }

	ui.wheel_frame += 1
	ui.wheel_route = pointer_ref(route)
	changed := ui_refresh_captions(ui) || dirty

	if !changed && !ui.animating { return }

	ui.animating = false
	ui_advance(ui, ui.stage, route, ms)

	if focused := pointer_live(ui.focused); focused != nil && !ui_focusable(ui, focused, route) {
		ui_focus(ui, nil, false)
	}

	if !changed && len(ui.controls) == 0 { return }

	ui.previous, ui.controls = ui.controls, ui.previous
	ui.previous_names, ui.names = ui.names, ui.previous_names

	clear(&ui.controls)
	clear(&ui.targets)
	ui.wheel_regions = 0

	bounds := Rect{{}, Vec2(peek(ui.viewport.size))}

	ui_collect(ui, route, object_world_transform(route.parent), box_view(bounds))
	ui_copy_names(ui)

	if ui_snapshot_changed(ui) { ui.version += 1 }
}

@(private)
ui_copy_names :: proc(ui: ^Ui) {
	size := 0

	for control in ui.controls { size += len(control.name) }

	resize(&ui.names, size)
	offset := 0

	for &control in ui.controls {
		end := offset + len(control.name)
		bytes := ui.names[offset:end]

		copy(bytes, control.name)
		control.name = string(bytes)
		offset = end
	}
}

@(private)
ui_snapshot_changed :: proc(ui: ^Ui) -> bool {
	if len(ui.previous) != len(ui.controls) { return true }

	for control, i in ui.controls {
		if control != ui.previous[i] { return true }
	}

	return false
}

@(private)
ui_refresh_captions :: proc(ui: ^Ui) -> bool {
	changed := false

	for ref in ui.targets {
		if object := pointer_live(ref); object != nil && object.button != nil {
			changed = button_metrics_changed(object.button) || changed
		}
	}

	return changed
}

@(private)
ui_advance :: proc(ui: ^Ui, object, route: ^Object, ms: f64) {
	if object.scroll != nil {
		scroll_sync(object.scroll)

		if object_descends(object, route) && !object.input_blocked {
			scroll_advance(object.scroll, ms if pointer_in_route(object, route) else 0)
			ui.animating = ui.animating || object.scroll.velocity != 0
		}
	}

	for child := object.first_ui_child; child != nil; child = child.ui_next { ui_advance(ui, child, route, ms) }
}

@(private)
ui_collect :: proc(ui: ^Ui, object: ^Object, parent: Affine, parent_clip: Box) {
	if !object_drawable(object) || hit_blocked(object, .Interaction, max(u64)) || !parent_clip.valid { return }

	world := affine_compose(parent, object_transform(object))
	clip := mask_bounds(parent_clip, object.mask, world, nil)

	if !clip.valid { return }

	if object.button != nil || object.scroll != nil { ui_add_control(ui, object, world, clip) }

	for child := object.first_ui_child; child != nil; child = child.ui_next { ui_collect(ui, child, world, clip) }
}

@(private)
ui_add_control :: proc(ui: ^Ui, object: ^Object, world: Affine, clip: Box) {
	control := ui_descriptor(object)

	if control.region && object.scroll.max_position <= 0 { return }

	transformed := rect_box(control.bounds, world)
	bounds := box_intersection(transformed, clip)

	if object.button != nil && transformed.valid && ui_in_scroll(object) {
		pixel := 1 / f32(max(peek(ui.viewport.scale), 0.01))

		bounds = ui_keep_at_edge(transformed, clip, pixel)
	}

	if !bounds.valid { return }

	control.bounds = box_rect(bounds)
	append(&ui.controls, control)
	append(&ui.targets, pointer_ref(object))

	if control.region { ui.wheel_regions += 1 }
}

@(private)
box_view :: proc(rect: Rect) -> Box {
	return rect_box(rect, IDENTITY)
}

@(private)
ui_in_scroll :: proc(object: ^Object) -> bool {
	for node := object.parent; node != nil; node = node.parent {
		if node.scroll != nil { return true }
	}

	return false
}

@(private)
ui_keep_at_edge :: proc(source, clip: Box, pixel: f32) -> Box {
	bounds := source

	for axis in 0 ..< 2 {
		start, end := clip.min[axis], clip.max[axis]
		size := min(pixel, end - start)

		if bounds.max[axis] <= start {
			bounds.min[axis], bounds.max[axis] = start, start + size
		} else if bounds.min[axis] >= end {
			bounds.min[axis], bounds.max[axis] = end - size, end
		} else {
			bounds.min[axis], bounds.max[axis] = max(bounds.min[axis], start), min(bounds.max[axis], end)
		}
	}

	return bounds
}

@(private)
ui_descriptor :: proc(object: ^Object) -> Ui_Control {
	id := object.scope.key.serial

	if button := object.button; button != nil {
		name := button.style.accessible_name

		if name == "" { name = button.style.caption.text.value }

		return {id, {{}, button.panel.size}, name, button.style.disabled, false}
	}

	return {id, {{}, object.scroll.panel.size}, object.scroll.name, false, true}
}

@(private)
ui_focusable :: proc(ui: ^Ui, object, route: ^Object) -> bool {
	if !object_drawable(object) || !pointer_in_route(object, route) { return false }

	control := ui_descriptor(object)

	if control.disabled || (control.region && object.scroll.max_position <= 0) { return false }

	clip := ui_focus_clip(ui, object)

	if !clip.valid { return false }

	if ui_in_scroll(object) { return true }

	return box_intersection(clip, rect_box(control.bounds, object_world_transform(object))).valid
}

@(private)
ui_focus_clip :: proc(ui: ^Ui, object: ^Object) -> Box {
	clip := box_view({{}, Vec2(peek(ui.viewport.size))})

	for node := object; node != nil; node = node.parent {
		if !object_drawable(node) { return {} }

		clip = mask_bounds(clip, node.mask, object_world_transform(node), nil)

		if !clip.valid { return {} }
	}

	return clip
}

@(private)
ui_focus :: proc(ui: ^Ui, object: ^Object, reveal: bool) {
	old := pointer_live(ui.focused)

	if old != object {
		ui.focused, ui.space = pointer_ref(object), {}

		if old != nil && old.button != nil {
			old.button.focused = false
			button_refresh(old.button, false)
		}
	}

	if object == nil || object.button == nil { return }

	object.button.focused = true
	button_refresh(object.button, false)

	if !reveal { return }

	for ancestor := object.parent; ancestor != nil; ancestor = ancestor.parent {
		if ancestor.scroll != nil { scroll_into_view(ancestor.scroll, object) }
	}
}

@(private)
ui_find :: proc(ui: ^Ui, id: u64) -> ^Object {
	for control, i in ui.controls {
		if control.id == id { return pointer_live(ui.targets[i]) }
	}

	return nil
}

@(private)
ui_handle :: proc(ui: ^Ui, route: ^Object, event: Ui_Event, sequence: u64) {
	object := ui_find(ui, event.id)

	if object == nil || !ui_focusable(ui, object, route) || !ui_since(object, sequence) { return }

	switch event.kind {
	case .Focus:
		ui_focus(ui, object, true)
	case .Blur:
		if pointer_live(ui.focused) == object { ui_focus(ui, nil, false) }
	case .Activate:
		if object.button != nil { button_activate(object.button) }
	}
}

@(private)
ui_since :: proc(object: ^Object, sequence: u64) -> bool {
	for node := object; node != nil; node = node.parent {
		if node.input_since > sequence { return false }
	}

	return true
}

@(private)
ui_pointer_focus :: proc(ui: ^Ui, root: ^Object, event: Pointer_Event, sequence: u64) {
	if !event.inside || event.phase != .Down || !ui_branch(root) { return }

	object := object_hit_test_at(root, {Vec2(event.position), .Interaction, sequence})

	if object != nil && (object.button != nil || object.scroll != nil) && ui_focusable(ui, object, root) {
		ui_focus(ui, object, false)
	} else {
		ui_focus(ui, nil, false)
	}
}

@(private)
ui_key :: proc(ui: ^Ui, route: ^Object, key: Key_Event, sequence: u64) -> bool {
	if key.modifiers & {.Alt, .Control, .Meta} != {} { return false }

	if key.key == .Tab {
		if key.repeat { return true }

		return !ui.external_tab && key.down && ui_tab(ui, route, .Shift in key.modifiers)
	}

	object := pointer_live(ui.focused)

	if object == nil || !ui_focusable(ui, object, route) || !ui_since(object, sequence) { return false }

	if object.button != nil && ui_button_key(ui, object, key) { return true }

	if !key.down { return false }

	for node := object; node != nil; node = node.parent {
		if node.scroll != nil && scroll_key(node.scroll, key, node == object) { return true }
	}

	return false
}

@(private)
ui_button_key :: proc(ui: ^Ui, object: ^Object, key: Key_Event) -> bool {
	#partial switch key.key {
	case .Enter, .Numpad_Enter:
		if key.down && !key.repeat { button_activate(object.button) }

		return true
	case .Space:
		if key.repeat { return true }

		if key.down {
			ui.space = pointer_ref(object)
		} else if pointer_live(ui.space) == object {
			ui.space = {}
			button_activate(object.button)
		}

		return true
	}

	return false
}

@(private)
ui_tab :: proc(ui: ^Ui, route: ^Object, backwards: bool) -> bool {
	count := len(ui.targets)

	if count == 0 { return false }

	focused := pointer_live(ui.focused)
	step := -1 if backwards else 1
	start := 0 if backwards else -1

	for ref, i in ui.targets {
		if pointer_live(ref) == focused && focused != nil { start = i; break }
	}

	for n in 1 ..= count {
		index := (start + n * step + count) %% count
		target := pointer_live(ui.targets[index])

		if target != nil && ui_focusable(ui, target, route) {
			ui_focus(ui, target, true)

			return true
		}
	}

	return false
}

@(private)
app_ui_route :: proc(app: ^App($Payload)) -> ^Object {
	for entry in app.scenes.entries {
		if entry.modal {
			top := app.scenes.entries[len(app.scenes.entries) - 1]

			return top.scene.root
		}
	}

	return app.root
}
