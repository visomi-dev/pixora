#+build !js

package pixora

import "core:mem"
import "core:mem/virtual"
import "core:strings"
import "core:testing"

import "../test_support"

@(private)
Borrowed_Text_Test :: struct {
	game: Ui_Test,
	font: Font,
	button: Button,
	list: Scroll_List,
	label: Label,
	raw: ^Object,
	slot: ^Layout_Node,
}

@(private)
borrowed_text_test_init :: proc(fixture: ^Borrowed_Text_Test, value: string) {
	game := &fixture.game

	ui_test_init(game)
	font_init(&fixture.font, #load("../fixtures/inter-400.ttf", []byte))

	app := &game.app
	text := Text {
		value = value,
		size = 20,
		font = &fixture.font,
	}
	style := Label_Style{text, 8}

	button_create(&fixture.button, app.root, {accessible_name = value, caption = style}, game, ui_test_activate)
	scroll_list_create(&fixture.list, &app.layout, app.root, {panel = {size = {100, 40}}, accessible_name = value})
	fixture.list.panel.object.x = 170
	layout_add(fixture.list.items, object_add(fixture.list.content), {height = f32(200)})
	label_create(&fixture.label, app.root, style)
	fixture.raw = object_add(app.root, .Text)
	fixture.raw.text = text

	root, _ := layout_root(&app.layout, app.root)

	layout_add(root, fixture.label.object, {width = f32(30), offset = {0, 80}})
	fixture.slot, _ = layout_add(root, fixture.raw, {offset = {110, 80}})
	ui_test_frame(game)
}

@(private)
borrowed_text_test_replace :: proc(fixture: ^Borrowed_Text_Test, value: string) {
	button := fixture.button.style
	label := fixture.label.style

	button.accessible_name, button.caption.text.value = value, value
	label.text.value = value
	fixture.raw.text.value = value

	button_style(&fixture.button, button)
	label_style(&fixture.label, label)
	scroll_list_style(&fixture.list, {panel = fixture.list.panel.style, accessible_name = value})
	ui_test_frame(&fixture.game)
}

@(private)
borrowed_text_test_expect :: proc(t: ^testing.T, fixture: ^Borrowed_Text_Test, width: f32, version: u64) {
	controls := ui_controls(&fixture.game.app.ui)

	testing.expect(t, fixture.game.app.ui.version > version)
	testing.expect_value(t, controls[0].name, "iiii")
	testing.expect_value(t, controls[1].name, "iiii")
	testing.expect_value(t, fixture.button.caption.text.value, "iiii")
	testing.expect_value(t, fixture.label.object.text.size, 20)
	testing.expect(t, fixture.slot.rect.?.size.x < width)
}

@(test)
ui_and_layout_detect_in_place_text_rewrites_without_allocating_when_idle :: proc(t: ^testing.T) {
	heap := test_support.heap_tracker(t)

	context.allocator = mem.tracking_allocator(heap)

	fixture: Borrowed_Text_Test
	buffer := [?]byte{'W', 'W', 'W', 'W'}

	borrowed_text_test_init(&fixture, string(buffer[:]))
	defer app_destroy(&fixture.game.app)

	width, version := fixture.slot.rect.?.size.x, fixture.game.app.ui.version

	copy(buffer[:], "iiii")
	borrowed_text_test_replace(&fixture, string(buffer[:]))
	borrowed_text_test_expect(t, &fixture, width, version)

	allocations := heap.total_allocation_count

	for _ in 0 ..< 20 { ui_test_frame(&fixture.game) }

	testing.expect_value(t, heap.total_allocation_count, allocations)
}

@(test)
a_fitted_caption_and_raw_slot_refresh_without_another_style_change :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fixture: Borrowed_Text_Test
	caption := [?]byte{'M', 'M', 'M', 'M'}
	raw := [?]byte{'M', 'M', 'M', 'M'}

	borrowed_text_test_init(&fixture, "WWWW")
	defer app_destroy(&fixture.game.app)

	style := fixture.button.style

	style.caption.text.value = string(caption[:])
	fixture.raw.text.value = string(raw[:])

	button_style(&fixture.button, style)
	ui_test_frame(&fixture.game)

	width := fixture.slot.rect.?.size.x

	copy(caption[:], "iiii")
	button_style(&fixture.button, style)
	ui_test_frame(&fixture.game)
	testing.expect_value(t, fixture.button.caption.text.value, "iiii")

	copy(raw[:], "iiii")
	ui_test_frame(&fixture.game)
	testing.expect(t, fixture.slot.rect.?.size.x < width)
}

@(test)
ui_and_layout_never_read_released_text_during_replacement :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fixture: Borrowed_Text_Test
	original, original_error := virtual.reserve_and_commit(4096)
	equal, equal_error := virtual.reserve_and_commit(4096)
	replacement := strings.clone("iiii")

	testing.expect(t, original_error == nil && equal_error == nil)

	if original_error != nil || equal_error != nil { return }

	defer virtual.release(raw_data(original), uint(len(original)))
	defer virtual.release(raw_data(equal), uint(len(equal)))
	defer delete(replacement)

	copy(original, "WWWW")
	copy(equal, "WWWW")
	borrowed_text_test_init(&fixture, string(original[:4]))
	defer app_destroy(&fixture.game.app)

	width, version := fixture.slot.rect.?.size.x, fixture.game.app.ui.version

	// Keep freed pages reserved so an old read faults on every allocator.
	virtual.decommit(raw_data(original), uint(len(original)))
	borrowed_text_test_replace(&fixture, string(equal[:4]))
	testing.expect_value(t, fixture.game.app.ui.version, version)
	virtual.decommit(raw_data(equal), uint(len(equal)))
	borrowed_text_test_replace(&fixture, replacement)
	borrowed_text_test_expect(t, &fixture, width, version)
}

@(test)
held_scroll_keys_repeat_without_repeating_activation_or_tab :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	list: Scroll_List
	rows: [10]Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	ui_test_list(&game, &list, rows[:])
	region := ui_controls(&game.app.ui)[0]

	app_queue_input(&game.app, Ui_Event{.Focus, region.id})
	app_queue_input(&game.app, Key_Event{key = .Down, down = true})
	app_queue_input(&game.app, Key_Event{key = .Down, down = true, repeat = true})
	app_queue_input(&game.app, Key_Event{key = .Page_Down, down = true, repeat = true})
	ui_test_frame(&game)
	testing.expect_value(t, list.position, 170)
	testing.expect(t, !key_held(&game.app.input.view, .Down) && !key_pressed(&game.app.input.view, .Page_Down))

	first := ui_controls(&game.app.ui)[1].id

	app_queue_input(&game.app, Ui_Event{.Focus, first})
	app_queue_input(&game.app, Key_Event{key = .Tab, down = true, repeat = true})
	app_queue_input(&game.app, Key_Event{key = .Enter, down = true})
	app_queue_input(&game.app, Key_Event{key = .Enter, down = true, repeat = true})
	app_queue_input(&game.app, Key_Event{key = .Space, down = true})
	app_queue_input(&game.app, Key_Event{key = .Space, down = true, repeat = true})
	app_queue_input(&game.app, Key_Event{key = .Space})
	ui_test_frame(&game)
	testing.expect(t, rows[0].focused && !rows[1].focused)
	testing.expect_value(t, game.taps, 2)
	testing.expect(t, !key_pressed(&game.app.input.view, .Tab) && !key_pressed(&game.app.input.view, .Enter))
}

@(test)
each_accessible_name_updates_the_snapshot_after_its_own_buffer_rewrite :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	button: Button
	list: Scroll_List
	button_name := [?]byte{'P', 'l', 'a', 'y'}
	list_name := [?]byte{'R', 'o', 'w', 's'}

	ui_test_init(&game)
	defer app_destroy(&game.app)

	button_style_source := Button_Style {
		accessible_name = string(button_name[:]),
	}
	list_style_source := Scroll_Style {
		panel = {size = {60, 30}},
		accessible_name = string(list_name[:]),
	}

	button_create(&button, game.app.root, button_style_source, &game, ui_test_activate)
	scroll_list_create(&list, &game.app.layout, game.app.root, list_style_source)
	layout_add(list.items, object_add(list.content), {height = f32(120)})
	ui_test_frame(&game)

	version := game.app.ui.version

	copy(button_name[:], "Stop")
	button_style(&button, button_style_source)
	ui_test_frame(&game)
	expect_ui_names(t, &game, {"Stop", "Rows"})
	testing.expect(t, game.app.ui.version > version)
	version = game.app.ui.version

	copy(list_name[:], "List")
	scroll_list_style(&list, list_style_source)
	ui_test_frame(&game)
	expect_ui_names(t, &game, {"Stop", "List"})
	testing.expect(t, game.app.ui.version > version)
}

@(test)
ui_order_follows_scene_reorder_and_cross_parent_moves :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	a, b, c: Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	stage := game.app.root
	front := object_add(stage)

	object_add(stage, .Graphics)

	back := object_add(stage)

	button_create(&a, front, {accessible_name = "A"}, &game, ui_test_activate)
	button_create(&b, back, {accessible_name = "B"}, &game, ui_test_activate)
	button_create(&c, back, {accessible_name = "C"}, &game, ui_test_activate)
	ui_test_frame(&game)
	expect_ui_names(t, &game, {"A", "B", "C"})
	object_move_before(back, front)
	ui_test_frame(&game)
	expect_ui_names(t, &game, {"B", "C", "A"})
	object_reparent(b.panel.object, front)
	ui_test_frame(&game)
	expect_ui_names(t, &game, {"C", "A", "B"})
	destroy(back)
	destroy(front)
	ui_test_frame(&game)
	expect_ui_names(t, &game, {})
}

@(private)
expect_ui_names :: proc(t: ^testing.T, game: ^Ui_Test, names: []string) {
	controls := ui_controls(&game.app.ui)

	testing.expect_value(t, len(controls), len(names))

	for i in 0 ..< min(len(controls), len(names)) { testing.expect_value(t, controls[i].name, names[i]) }
}

@(test)
changing_layout_and_scrolling_five_controls_allocate_nothing_after_warmup :: proc(t: ^testing.T) {
	heap := test_support.heap_tracker(t)

	context.allocator = mem.tracking_allocator(heap)

	game: Ui_Test
	list: Scroll_List
	rows: [5]Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	ui_test_list(&game, &list, rows[:])
	root, _ := layout_root(&game.app.layout, game.app.root)
	slot, _ := layout_add(root, list.panel.object)

	for frame in 0 ..< 8 { move_warm_scroll_frame(&game, &list, slot, frame) }

	allocations := heap.total_allocation_count
	bytes := heap.total_memory_allocated
	submissions := game.probe.submissions

	for frame in 0 ..< 40 { move_warm_scroll_frame(&game, &list, slot, frame) }

	testing.expect_value(t, game.probe.submissions, submissions + 40)
	testing.expect_value(t, len(ui_controls(&game.app.ui)), 6)
	testing.expect_value(t, list.position, 80)
	testing.expect_value(t, slot.rect.?.origin, Vec2{12, 0})
	testing.expect_value(t, heap.total_allocation_count, allocations)
	testing.expect_value(t, heap.total_memory_allocated, bytes)
}

@(private)
move_warm_scroll_frame :: proc(game: ^Ui_Test, list: ^Scroll_List, slot: ^Layout_Node, frame: int) {
	shift := frame % 2 != 0

	layout_update(slot, {offset = {12 if shift else 0, 0}})
	scroll_to(list, 80 if shift else 20)
	ui_test_frame(game)
}
