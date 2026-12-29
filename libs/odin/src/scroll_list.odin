package pixora

import "core:math"

// The padded window comes from panel size and padding. Items form a vertical stack.
Scroll_Style :: struct {
	panel: Panel_Style,
	gap: f32,
	accessible_name: string,
}

// A caller-owned scroll window. Add items to content and register them with layout_add(items, ...).
Scroll_List :: struct {
	panel: Panel,
	content: ^Object,
	items: ^Layout_Node,
	position, max_position: f32,
	window: Rect,
	root: ^Layout_Node,
	clip, track: ^Object,
	drag: Scroll_Drag,
	wheel_preview: Scroll_Wheel_Preview,
	velocity: f32,
	content_height, window_height: f32,
	name: string,
	name_stamp: Text_Stamp,
}

@(private)
Scroll_Drag :: struct {
	active, claimed: bool,
	id: i32,
	start: [2]f64,
	previous_y: f32,
	samples: [16]Scroll_Sample,
	count: int,
	last_motion: f64,
}

@(private)
Scroll_Sample :: struct {
	y: f32,
	time: f64,
}

// Adds a vertical list with a retained clip and a content column.
scroll_list_create :: proc(list: ^Scroll_List, layout: ^Layout, parent: ^Object, style: Scroll_Style) -> bool {
	item_options := Layout_Options {
		width = Percent(100),
		direction = .Column,
		gap = style.gap,
	}

	if !layout_options_valid(item_options) || !panel_style_valid(style.panel) { return false }

	list^ = {
		name = style.accessible_name,
		name_stamp = text_stamp(style.accessible_name),
	}
	panel_create(&list.panel, parent, style.panel)
	object := list.panel.object

	object.scroll, object.interaction = list, .Static
	ui_link_branch(object)
	list.clip = object_add(object)
	list.track = object_add(list.clip)
	list.content = object_add(list.track)
	list.root, _ = layout_root(layout, list.track, Rect{})
	list.items, _ = layout_add(list.root, list.content, item_options)
	scroll_resize(list)

	return true
}

// Changes window appearance, padding, spacing and accessible name.
scroll_list_style :: proc(list: ^Scroll_List, style: Scroll_Style) -> bool {
	if list.panel.object == nil || !panel_style_valid(style.panel) { return false }

	options := list.items.options

	options.gap = style.gap

	if layout_update(list.items, options) != .None { return false }

	panel_style(&list.panel, style.panel)

	stamp := text_stamp(style.accessible_name)

	list.name = style.accessible_name

	if list.name_stamp != stamp {
		list.name_stamp = stamp
		object_redraw(list.panel.object)
	}

	return true
}

// Sets and clamps an offset. Returns false for nonfinite input or a disposed window.
scroll_to :: proc(list: ^Scroll_List, position: f32) -> bool {
	if list.panel.object == nil || !layout_number(position) { return false }

	list.velocity = 0
	scroll_position(list, position)

	return true
}

// Reveals a live descendant by the shortest movement. An oversized item aligns at its top.
scroll_into_view :: proc(list: ^Scroll_List, object: ^Object) -> bool {
	if list.panel.object == nil || !object_descends(object, list.content) || object == list.content { return false }

	transform, ok := transform_relative_to(object, list.content)

	if !ok { return false }

	bounds := object_local_bounds(object)

	if object.button != nil { bounds = {{}, object.button.panel.size} }

	if object.scroll != nil { bounds = {{}, object.scroll.panel.size} }

	rect := box_rect(rect_box(bounds, transform))
	target := max(list.position, rect.origin.y + rect.size.y - list.window.size.y)

	if rect.size.y > list.window.size.y || rect.origin.y < list.position { target = rect.origin.y }

	return scroll_to(list, target)
}

@(private)
object_descends :: proc(object, ancestor: ^Object) -> bool {
	for node := object; node != nil; node = node.parent {
		if node == ancestor { return true }
	}

	return false
}

@(private)
scroll_resize :: proc(list: ^Scroll_List) {
	start, end := layout_insets(list.panel.style.padding)
	size := list.panel.size
	window := Rect{start, vec_max({}, size - start - end)}

	list.panel.object.hit_rect = Rect{{}, size}

	if list.window == window && list.clip.mask != nil { return }

	list.window = window
	list.clip.x, list.clip.y = start.x, start.y
	object_set_mask(list.clip, Rect{{}, window.size})
	layout_set_bounds(list.root, Rect{{}, window.size})
}

@(private)
scroll_position :: proc(list: ^Scroll_List, position: f32) -> bool {
	value := clamp(position, 0, list.max_position)

	if list.position == value { return false }

	list.position = value
	list.track.y = -value
	object_redraw(list.track)

	return true
}

@(private)
scroll_sync :: proc(list: ^Scroll_List) {
	content := (list.items.rect.? or_else {}).size.y
	height := list.window.size.y

	if content < list.content_height || height > list.window_height { list.velocity = 0 }

	list.content_height, list.window_height = content, height
	list.max_position = max(0, content - height)
	scroll_position(list, list.position)
}

@(private)
scroll_advance :: proc(list: ^Scroll_List, ms: f64) {
	if list.velocity == 0 || ms <= 0 { return }

	FRICTION: f32 : 325
	MINIMUM: f32 : 0.01
	old := list.velocity
	next := old * math.exp(-f32(ms) / FRICTION)

	if abs(next) < MINIMUM { next = MINIMUM * math.sign(old) }

	scroll_position(list, list.position + (old - next) * FRICTION)
	list.velocity = next

	if abs(next) <= MINIMUM || list.position == 0 || list.position == list.max_position { list.velocity = 0 }
}

@(private)
scroll_shift :: proc(list: ^Scroll_List, delta: f32) -> bool {
	value := scroll_destination(list, list.position, delta)

	return value != list.position && scroll_to(list, value)
}

@(private)
scroll_destination :: proc(list: ^Scroll_List, position, delta: f32) -> f32 {
	if !layout_number(delta) { return position }

	return clamp(position + delta, 0, list.max_position)
}
