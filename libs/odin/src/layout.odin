package pixora

// Insets in local logical units.
Insets :: struct {
	top, right, bottom, left: f32,
}

// A percent uses 100 for the whole parent content axis.
Percent :: distinct f32

// A fixed size, a percentage, or nil for intrinsic measurement.
Layout_Length :: union {
	f32,
	Percent,
}

// Start is left or top. Inherit uses the parent's cross-axis alignment.
Layout_Align :: enum {
	Inherit,
	Start,
	Center,
	End,
}

// Anchor places children independently. Row and Column stack them in registration order.
Layout_Direction :: enum {
	Anchor,
	Row,
	Column,
}

// Logical root bounds from the app viewport.
Layout_Viewport :: enum {
	Full,
	Safe_Area,
}

// A zero-value root follows the viewport. A rectangle supplies fixed host-local bounds.
Layout_Bounds :: union {
	Layout_Viewport,
	Rect,
}

// Options for a slot and its children. Padding defaults to the control's own padding.
Layout_Options :: struct {
	width, height: Layout_Length,
	direction: Layout_Direction,
	align, justify: Layout_Align,
	anchor: [2]Layout_Align,
	gap: f32,
	padding: Maybe(Insets),
	margin: Insets,
	offset: Vec2,
	snap: bool, // A root can round slot edges to backing pixels.
}

// Layout leaves the last successful allocation in place on error.
Layout_Error :: enum {
	None,
	Invalid_Options,
	Intrinsic_Parent,
	Invalid_Host,
}

// App-owned layout phase. Roots follow the lifetime of the host object.
Layout :: struct {
	scope: Scope,
	stage: ^Object,
	viewport: ^Viewport,
	first_root: ^Layout_Node,
	changed: bool,
}

// A scope-owned slot. Inspect rect after the app's layout phase, before rendering.
Layout_Node :: struct {
	scope: Scope,
	owner_link: Registration,
	rect: Maybe(Rect),
	error: Layout_Error,
	object: ^Object,
	root, parent, first, last, previous, next: ^Layout_Node,
	runtime: ^Layout,
	options: Layout_Options,
	bounds: Layout_Bounds,
	root_rect: Rect,
	attachment: Layout_Attachment,
	snap: Layout_Snap,
	text_input: Maybe(Layout_Text_Input),
	text_measurement: Rect,
	observed: Layout_Input,
	dirty: bool,
	pending: Rect,
	measure: Rect,
	text: Text,
	text_wrap_width: f32,
}

@(private)
Layout_Input :: struct {
	pivot: Vec2,
	sprite: Sprite,
	sprite_size: [2]int,
	text: Text,
	text_stamp: Text_Stamp,
	font: u64,
	fallback: u64,
}

@(private)
Layout_Box :: struct {
	size: Vec2,
	padding: Insets,
	data: rawptr,
	apply: proc(data: rawptr, size: Maybe(Vec2)),
}

// Attaches one root to a live host. The host can itself occupy a slot in another root.
layout_root :: proc(
	layout: ^Layout,
	host: ^Object,
	bounds: Layout_Bounds = nil,
	options: Layout_Options = {},
) -> (
	^Layout_Node,
	Layout_Error,
) {
	if host == nil || host.layout_root != nil || disposed(layout.scope) { return nil, .Invalid_Host }

	if !layout_options_valid(options) || !layout_bounds_valid(bounds) { return nil, .Invalid_Options }

	node := layout_node(layout.scope, host)

	node.root, node.runtime = node, layout
	node.bounds, node.options, node.dirty = bounds, options, true
	host.layout_root = node
	layout_link_root(layout, node)

	return node, .None
}

// Registers a direct child as a slot. Positions are independent of the object's x and y.
layout_add :: proc(
	parent: ^Layout_Node,
	object: ^Object,
	options: Layout_Options = {},
) -> (
	^Layout_Node,
	Layout_Error,
) {
	if object == nil || object.parent != parent.object || object.layout_item != nil { return nil, .Invalid_Host }

	if !layout_options_valid(options) { return nil, .Invalid_Options }

	node := layout_node(parent.scope, object)

	node.root, node.parent = parent.root, parent
	node.options, node.previous = options, parent.last

	if parent.last == nil {
		parent.first = node
	} else {
		parent.last.next = node
	}

	parent.last = node
	object.layout_item = node
	layout_invalidate(node)

	return node, .None
}

// Replaces the options atomically. Invalid values leave the previous options usable.
layout_update :: proc(node: ^Layout_Node, options: Layout_Options) -> Layout_Error {
	if !layout_options_valid(options) { return .Invalid_Options }

	if options != node.options {
		node.options = options

		layout_invalidate(node)
	}

	return .None
}

// Switches root bounds between the viewport, safe area and a fixed rectangle.
layout_set_bounds :: proc(root: ^Layout_Node, bounds: Layout_Bounds) -> Layout_Error {
	if root.parent != nil { return .Invalid_Host }

	if !layout_bounds_valid(bounds) { return .Invalid_Options }

	if root.bounds != bounds {
		root.bounds = bounds

		layout_invalidate(root)
	}

	return .None
}

// Marks a root for measurement before the next draw, for example after a raw graphics edit.
layout_invalidate :: proc(node: ^Layout_Node) {
	node.root.dirty = true
}

// Releases a slot or root and restores its objects' standalone positioning and sizing.
layout_detach :: proc(node: ^Layout_Node) {
	dispose(node.scope)
}

@(private)
layout_node :: proc(owner: Scope, object: ^Object) -> ^Layout_Node {
	node := new(Layout_Node, object.allocator)
	scope := create_child(owner)

	node^ = {
		scope = scope,
		object = object,
	}
	node.owner_link = on_destroy(object.scope, node, layout_detach)
	on_destroy(scope, node, layout_release)
	node.observed = layout_input(object)

	return node
}

@(private)
layout_release :: proc(node: ^Layout_Node) {
	object := node.object

	unregister(node.owner_link)

	if node.parent == nil {
		object.layout_root = nil
		layout_unlink_root(node)
	} else {
		layout_unlink_item(node)
		object.layout_item = nil

		if object.layout_offset != {} || node.text_wrap_width > 0 {
			object.layout_offset = {}
			object_redraw(object)
		}
	}

	if !disposed(object.scope) { layout_restore_object(node) }

	free(node, object.allocator)
}

@(private)
layout_restore_object :: proc(node: ^Layout_Node) {
	object := node.object

	if object.layout_item != nil { return }

	layout_apply_box(object, nil)

	if object.label != nil { label_apply(object.label, object.label.style.text) }

	if object.layout_root != nil { layout_invalidate(object.layout_root) }
}

@(private)
layout_unlink_item :: proc(node: ^Layout_Node) {
	parent := node.parent

	if node.previous == nil {
		parent.first = node.next
	} else {
		node.previous.next = node.next
	}

	if node.next == nil {
		parent.last = node.previous
	} else {
		node.next.previous = node.previous
	}

	layout_invalidate(parent)
}

@(private)
layout_input :: proc(object: ^Object) -> Layout_Input {
	input: Layout_Input

	input.pivot = object.pivot

	#partial switch object.kind {
	case .Sprite:
		input.sprite = object.sprite

		if texture := object.sprite.texture; texture != nil {
			input.sprite_size = {texture.width, texture.height}
		}
	case .Text:
		text := object.text if object.label == nil else object.label.style.text

		input.text_stamp = text_stamp(text.value) if object.label == nil else object.label.preferred
		input.text = text_attributes(text)

		if input.text.font != nil { input.font = input.text.font.identity }

		if input.text.fallback != nil { input.fallback = input.text.fallback.identity }
	}

	return input
}

@(private)
layout_observe :: proc(node: ^Layout_Node) {
	input := layout_input(node.object)

	if node.observed != input {
		node.observed = input
		layout_invalidate(node)

		if node.object.kind == .Text && node.object.label == nil { object_redraw(node.object) }
	}

	for child := node.first; child != nil; child = child.next { layout_observe(child) }
}

@(private)
layout_object_changed :: proc(object: ^Object) {
	if object.layout_item != nil { layout_invalidate(object.layout_item) }

	if object.layout_root != nil { layout_invalidate(object.layout_root) }
}

@(private)
layout_link_root :: proc(runtime: ^Layout, root: ^Layout_Node) {
	root.next = runtime.first_root

	if root.next != nil { root.next.previous = root }

	runtime.first_root = root
}

@(private)
layout_unlink_root :: proc(root: ^Layout_Node) {
	if root.previous == nil {
		root.runtime.first_root = root.next
	} else {
		root.previous.next = root.next
	}

	if root.next != nil { root.next.previous = root.previous }
}

@(private)
Layout_Attachment :: enum {
	Unknown,
	Attached,
	Detached,
}

@(private)
layout_flush :: proc(runtime: ^Layout) -> bool {
	runtime.changed = false

	for root := runtime.first_root; root != nil; root = root.next { root.attachment = .Unknown }

	for root := runtime.first_root; root != nil; root = root.next { layout_arrange_attached(root) }

	return runtime.changed
}

@(private)
layout_arrange_attached :: proc(root: ^Layout_Node) -> Layout_Attachment {
	if root.attachment != .Unknown { return root.attachment }

	root.attachment = layout_find_stage(root)

	if root.attachment == .Attached { layout_arrange_root(root) }

	return root.attachment
}

@(private)
layout_find_stage :: proc(root: ^Layout_Node) -> Layout_Attachment {
	runtime := root.runtime

	if root.object == runtime.stage { return .Attached }

	for parent := root.object.parent; parent != nil; parent = parent.parent {
		if outer := parent.layout_root; outer != nil && outer.runtime == runtime {
			return layout_arrange_attached(outer)
		}

		if parent == runtime.stage { return .Attached }
	}

	return .Detached
}

@(private)
layout_arrange_root :: proc(root: ^Layout_Node) {
	bounds := layout_root_rect(root)
	snap := layout_snap_root(root)

	layout_observe(root)

	if !root.dirty && root.root_rect == bounds && root.snap == snap { return }

	root.dirty, root.root_rect, root.snap = false, bounds, snap
	root.error = layout_measure(root, {bounds.size.x, bounds.size.y})

	if root.error != .None { return }

	root.pending.origin = bounds.origin
	layout_place(root, {})
}

@(private)
layout_root_rect :: proc(root: ^Layout_Node) -> Rect {
	if rect, fixed := root.bounds.(Rect); fixed { return rect }

	view := root.runtime.viewport

	if mode, viewport := root.bounds.(Layout_Viewport); viewport && mode == .Safe_Area {
		return peek(view.safe_area)
	}

	return {{}, Vec2(peek(view.size))}
}
