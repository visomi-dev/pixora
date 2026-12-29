#+build !js

package pixora

import "core:mem"
import "core:testing"

import "../test_support"

@(test)
layout_resolves_safe_area_percentages_and_preserves_gameplay_transforms :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	init := Viewport_Measurement{{300, 200}, 1, Rect{{40, 0}, {260, 200}}}

	app_create(&app, {initial = init})
	defer app_destroy(&app)

	probe := App_Probe {
		app = &app,
	}
	host := object_add(app.root)

	host.x, host.scale = 10, 2

	root, _ := layout_root(&app.layout, host, Layout_Viewport.Safe_Area)
	wrapper := object_add(host)
	parent, _ := layout_add(
		root,
		wrapper,
		{width = Percent(50), height = f32(70), padding = Insets{10, 10, 10, 10}, anchor = {.End, .End}},
	)
	marker := object_add(wrapper)
	slot, _ := layout_add(parent, marker, {width = Percent(50), height = Percent(20), anchor = {.End, .Start}})

	marker.x = 5

	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, root.rect.?, Rect{{40, 0}, {260, 200}})
	testing.expect_value(t, parent.rect.?, Rect{{130, 130}, {130, 70}})
	testing.expect_value(t, slot.rect.?, Rect{{55, 0}, {55, 10}})
	testing.expect_value(t, object_to_world(marker, {}), Vec2{490, 280})

	init.safe_bounds = Rect{{0, 0}, {260, 200}}
	viewport_measure(&app.viewport, init)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, object_to_world(marker, {}), Vec2{410, 280})
	testing.expect_value(t, marker.x, 5)
	layout_detach(slot)
	testing.expect_value(t, object_to_world(marker, {}), Vec2{280, 260})
}

@(test)
layout_rows_margins_and_invalid_intrinsic_percentages_recover :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)

	app_create(&app, {initial = {size = {100, 60}}})
	defer app_destroy(&app)

	probe := App_Probe {
		app = &app,
	}
	root, _ := layout_root(
		&app.layout,
		app.root,
		nil,
		{direction = .Row, padding = Insets{5, 5, 5, 5}, gap = 6, align = .End, justify = .Center},
	)
	first, _ := layout_add(
		root,
		object_add(app.root),
		{width = f32(10), height = f32(10), margin = {0, 3, 2, 1}, offset = {2, -3}},
	)
	second, _ := layout_add(root, object_add(app.root), {height = f32(20), anchor = {.Inherit, .Center}})
	child, _ := layout_add(second, object_add(second.object), {width = Percent(50), height = Percent(50)})

	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, root.error, .Intrinsic_Parent)
	testing.expect(t, first.rect == nil && child.rect == nil)
	testing.expect_value(
		t,
		layout_update(second, {width = f32(10), height = f32(20), anchor = {.Inherit, .Center}}),
		.None,
	)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, first.rect.?, Rect{{33, 35}, {10, 10}})
	testing.expect_value(t, second.rect.?, Rect{{50, 15}, {10, 20}})
	testing.expect_value(t, child.rect.?.size, Vec2{5, 10})
	count := probe.submissions

	layout_invalidate(root)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, count)
}

@(test)
layout_measures_delayed_sprites_and_refits_wrapped_labels_without_idle_allocations :: proc(t: ^testing.T) {
	heap := test_support.heap_tracker(t)

	context.allocator = mem.tracking_allocator(heap)

	app: App(Empty_Payload)
	label: Label
	font: Font

	app_create(&app, {initial = {size = {200, 200}}})
	defer app_destroy(&app)

	probe := App_Probe {
		app = &app,
	}
	root, _ := layout_root(&app.layout, app.root, nil, {direction = .Column, gap = 4})
	sprite := object_add(app.root, .Sprite)
	slot, _ := layout_add(root, sprite)
	caption := Label_Style {
		text = {size = 20, value = "ABCDEFGHIJ"},
		minimum = 8,
	}

	label_create(&label, app.root, caption)
	text, _ := layout_add(root, label.object, {width = f32(30)})
	tail, _ := layout_add(root, object_add(app.root), {height = f32(5)})

	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, tail.rect.?.origin.y, 8)
	bytes := #load("../fixtures/inter-400.ttf", []byte)
	texture := Texture {
		width = 24,
		height = 10,
	}

	font_init(&font, bytes)
	sprite.sprite = {
		texture = &texture,
		anchor = {0.5, 0.5},
	}
	caption.text.font = &font
	label_style(&label, caption)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, slot.rect.?.size, Vec2{24, 10})
	testing.expect_value(t, label.object.text.size, 8)
	layout_update(text, {width = f32(190)})
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, label.object.text.size, 20)
	count, allocations := probe.submissions, heap.total_allocation_count

	for _ in 0 ..< 16 { app_run(&app, {16, false}, &probe, app_probe_submit) }

	testing.expect_value(t, probe.submissions, count)
	testing.expect_value(t, heap.total_allocation_count, allocations)
}

@(test)
layout_allocations_size_virtual_controls_and_detach_restores_intrinsic_size :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	button: Virtual_Button
	stick: Virtual_Joystick

	app_create(&app, {initial = {size = {200, 200}}})
	defer app_destroy(&app)

	probe := App_Probe {
		app = &app,
	}
	root, _ := layout_root(&app.layout, app.root, nil, {direction = .Row})

	virtual_button_create(&button, app.root)
	virtual_joystick_create(&stick, app.root)
	a, _ := layout_add(root, button.root, {width = f32(35), height = f32(40)})
	b, _ := layout_add(root, stick.root, {width = f32(50), height = f32(45)})

	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect(t, abs(object_local_bounds(button.root).size.x - 37) < 0.02)
	testing.expect_value(t, stick.size, 45)
	layout_detach(a)
	layout_detach(b)
	testing.expect_value(t, stick.size, 80)
}

@(test)
layout_snaps_shared_edges_at_fractional_density :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)

	app_create(&app, {initial = {size = {100, 60}, pixel_ratio = 1.5}})
	defer app_destroy(&app)

	probe := App_Probe {
		app = &app,
	}
	host := object_add(app.root)

	host.x, host.scale = 0.27, 1.25

	root, _ := layout_root(&app.layout, host, Rect{{0.2, 0.4}, {13, 8}}, {direction = .Row, snap = true})
	a, _ := layout_add(root, object_add(host), {width = f32(5.1), height = f32(3.2)})
	b, _ := layout_add(root, object_add(host), {width = f32(5.3), height = f32(3.2)})

	app_run(&app, {16, false}, &probe, app_probe_submit)

	left := object_to_world(a.object, {}).x
	right := object_to_world(b.object, {}).x

	testing.expect(t, abs(left * 1.5 - 1) < 0.0001)
	testing.expect(t, abs(left + a.rect.?.size.x * host.scale - right) < 0.0001)
}

@(test)
sprite_and_graphics_intrinsic_sizes_ignore_layout_child_positions :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}
	texture := Texture {
		width = 50,
		height = 20,
	}

	app_create(&app, {initial = {size = {200, 200}}})
	defer app_destroy(&app)

	root, _ := layout_root(&app.layout, app.root, nil)

	for kind in ([?]Object_Kind{.Sprite, .Graphics}) {
		parent := object_add(app.root, kind)

		parent.sprite.texture = &texture
		rect(&parent.graphics, 0, 0, 50, 20)
		fill(&parent.graphics, 0xffffff)

		slot, _ := layout_add(root, parent, {justify = .End, direction = .Row})
		child := object_add(parent, .Graphics)

		rect(&child.graphics, 0, 0, 10, 10)
		fill(&child.graphics, 0xffffff)
		layout_add(slot, child, {offset = {5, 0}})

		for _ in 0 ..< 3 {
			layout_invalidate(root)
			app_run(&app, {16, false}, &probe, app_probe_submit)
		}

		testing.expect_value(t, slot.rect.?.size, Vec2{50, 20})
	}
}
