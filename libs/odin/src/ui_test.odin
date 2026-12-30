#+build !js

package pixora

import "core:math"
import "core:testing"

import "../test_support"

@(private)
Ui_Test :: struct {
	app: App(Empty_Payload),
	probe: App_Probe,
	taps: int,
	time: f64,
}

@(private)
ui_test_init :: proc(game: ^Ui_Test) {
	app_create(&game.app, {initial = {size = {320, 240}}})
	game.probe.app = &game.app
}

@(private)
ui_test_frame :: proc(game: ^Ui_Test, ms: f64 = 16) {
	game.time += ms
	app_run(&game.app, {ms, false}, &game.probe, app_probe_submit)
}

@(private)
ui_test_pointer :: proc(game: ^Ui_Test, phase: Pointer_Phase, point: [2]f64, ms: f64 = 16) {
	app_queue_input(&game.app, Pointer_Event{phase, 1, point, .Mouse, game.time, true})
	ui_test_frame(game, ms)
}

@(private)
ui_test_activate :: proc(game: ^Ui_Test) { game.taps += 1 }

@(private)
ui_test_key :: proc(game: ^Ui_Test, key: Key_Code) {
	app_queue_input(&game.app, Key_Event{key = key, down = true})
	app_queue_input(&game.app, Key_Event{key = key, down = false})
	ui_test_frame(game)
}

@(test)
button_states_pointer_keyboard_and_accessibility_follow_the_display :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	button: Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	style := Button_Style {
		panel = {size = {100, 30}},
		caption = {text = {value = "Go"}},
		accessible_name = "Launch",
	}

	button_create(&button, game.app.root, style, &game, ui_test_activate)
	button.panel.object.x, button.panel.object.y = 20, 10
	ui_test_frame(&game)
	controls := ui_controls(&game.app.ui)
	id := controls[0].id

	testing.expect_value(t, controls[0].name, "Launch")
	testing.expect_value(t, controls[0].bounds, Rect{{20, 10}, {100, 30}})
	ui_test_pointer(&game, .Move, {22, 12})
	testing.expect_value(t, peek(button.state), .Hovered)
	ui_test_pointer(&game, .Down, {22, 12})
	testing.expect_value(t, peek(button.state), .Pressed)
	ui_test_pointer(&game, .Up, {22, 12})
	testing.expect_value(t, game.taps, 1)
	testing.expect(t, !button.focused)
	ui_test_key(&game, .Tab)
	testing.expect(t, button.focused)
	ui_test_key(&game, .Space)
	testing.expect_value(t, game.taps, 2)
	app_queue_input(&game.app, Ui_Event{.Activate, id})
	ui_test_frame(&game)
	testing.expect_value(t, game.taps, 3)
	ui_test_pointer(&game, .Down, {22, 12})
	style.disabled = true
	button_style(&button, style)
	ui_test_frame(&game)
	testing.expect_value(t, peek(button.state), .Disabled)
	testing.expect(t, ui_controls(&game.app.ui)[0].disabled)
	style.disabled = false
	button_style(&button, style)
	ui_test_pointer(&game, .Up, {22, 12})
	testing.expect_value(t, game.taps, 3)
	destroy(button.panel.object)
	app_queue_input(&game.app, Ui_Event{.Activate, id})
	ui_test_frame(&game)
	testing.expect_value(t, game.taps, 3)
	testing.expect_value(t, len(ui_controls(&game.app.ui)), 0)
}

@(private)
ui_test_list :: proc(game: ^Ui_Test, list: ^Scroll_List, rows: []Button) {
	scroll_list_create(
		list,
		&game.app.layout,
		game.app.root,
		{panel = {size = {180, 120}, padding = {10, 10, 10, 10}}, gap = 5, accessible_name = "Rows"},
	)

	for &row in rows {
		button_create(&row, list.content, {caption = {text = {value = "Row"}}}, game, ui_test_activate)
		layout_add(list.items, row.panel.object, {width = Percent(100), height = f32(50)})
	}

	ui_test_frame(game)
}

@(test)
scroll_list_clips_items_cancels_presses_and_stops_exactly_at_its_boundary :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	list: Scroll_List
	rows: [6]Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	ui_test_list(&game, &list, rows[:])
	testing.expect_value(t, list.max_position, 225)
	testing.expect_value(t, rows[0].panel.size, Vec2{160, 50})
	ui_test_pointer(&game, .Down, {50, 32})
	ui_test_pointer(&game, .Up, {52, 33})
	testing.expect_value(t, game.taps, 1)
	ui_test_pointer(&game, .Down, {50, 32})
	ui_test_pointer(&game, .Move, {50, 28})
	testing.expect_value(t, list.position, 0)
	testing.expect_value(t, peek(rows[0].state), .Pressed)
	ui_test_pointer(&game, .Move, {50, 20})
	testing.expect_value(t, list.position, 8)
	testing.expect(t, peek(rows[0].state) != .Pressed)
	ui_test_pointer(&game, .Up, {50, 20})
	testing.expect_value(t, game.taps, 1)
	scroll_to(&list, 0)
	ui_test_pointer(&game, .Down, {40, 80})
	ui_test_pointer(&game, .Move, {40, 54})
	ui_test_pointer(&game, .Move, {40, 24})
	ui_test_pointer(&game, .Up, {40, 24})
	position := list.position

	ui_test_frame(&game)
	testing.expect(t, list.position > position)

	for _ in 0 ..< 100 { ui_test_frame(&game) }

	testing.expect_value(t, list.position, list.max_position)
	count := game.probe.submissions

	ui_test_frame(&game)
	testing.expect_value(t, game.probe.submissions, count)
	scroll_to(&list, 48)
	ui_test_pointer(&game, .Down, {50, 7})
	ui_test_pointer(&game, .Up, {50, 7})
	testing.expect_value(t, game.taps, 1)
}

@(test)
scroll_list_queues_wheel_and_reveals_off_window_focus_then_clamps_on_shrink :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	list: Scroll_List
	rows: [6]Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	ui_test_list(&game, &list, rows[:])
	wheel := Wheel_Event {
		position = {50, 35},
		delta = {0, 25},
		inside = true,
	}

	app_queue_input(&game.app, wheel)
	testing.expect_value(t, list.position, 0)
	ui_test_frame(&game)
	testing.expect_value(t, list.position, 25)
	controls := ui_controls(&game.app.ui)
	last := controls[len(controls) - 1]

	testing.expect_value(t, last.bounds.size.y, 1)
	app_queue_input(&game.app, Ui_Event{.Focus, last.id})
	ui_test_frame(&game)
	testing.expect_value(t, list.position, 225)
	ui_test_key(&game, .Up)
	testing.expect_value(t, list.position, 185)
	destroy(rows[5].panel.object)
	ui_test_frame(&game)
	testing.expect_value(t, list.position, 170)
	testing.expect_value(t, list.max_position, 170)
	testing.expect(t, !scroll_to(&list, math.inf_f32(1)) && !scroll_into_view(&list, list.panel.object))
}

@(test)
nested_lists_claim_the_nearest_vertical_drag_and_chain_wheel_at_the_edge :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	outer, inner: Scroll_List
	rows: [8]Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	scroll_list_create(&outer, &game.app.layout, game.app.root, {panel = {size = {180, 120}}})
	scroll_list_create(&inner, &game.app.layout, outer.content, {panel = {size = {180, 100}, padding = {5, 5, 5, 5}}})
	layout_add(outer.items, inner.panel.object, {width = Percent(100), height = f32(140)})

	for &row, i in rows {
		list := &inner if i < 5 else &outer

		button_create(&row, list.content, {caption = {text = {value = "Item"}}}, &game, ui_test_activate)
		layout_add(list.items, row.panel.object, {width = Percent(100), height = f32(50)})
	}

	ui_test_frame(&game)
	ui_test_pointer(&game, .Down, {40, 70})
	ui_test_pointer(&game, .Move, {40, 46})
	testing.expect_value(t, inner.position, 20)
	testing.expect_value(t, outer.position, 0)
	ui_test_pointer(&game, .Cancel, {40, 46})
	scroll_to(&inner, inner.max_position)
	app_queue_input(&game.app, Wheel_Event{position = {40, 70}, delta = {0, 20}, inside = true})
	ui_test_frame(&game)
	testing.expect_value(t, outer.position, 20)
	testing.expect_value(t, inner.position, inner.max_position)
	scroll_to(&outer, 0)
	scroll_to(&inner, 0)
	ui_test_frame(&game)

	controls := ui_controls(&game.app.ui)

	app_queue_input(&game.app, Ui_Event{.Focus, controls[6].id})

	ui_test_frame(&game)
	testing.expect(t, inner.position > 0 && outer.position > 0)
}

@(test)
button_fits_an_icon_caption_and_panel_reuses_nine_slice_geometry :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	button: Button
	font: Font
	bytes := #load("../fixtures/inter-400.ttf", []byte)
	pixels: [32 * 32 * 4]byte
	art := Texture {
		width = 32,
		height = 32,
		pixels = pixels[:],
	}

	ui_test_init(&game)
	defer app_destroy(&game.app)

	font_init(&font, bytes)
	style := Button_Style {
		panel = {size = {120, 44}, art = Panel_Art{&art, {8, 8, 8, 8}, 0.75}},
		caption = {text = {value = "ABCDE\nFGHI", font = &font, size = 20, wrap_width = 10}, minimum = 8},
		icon = &art,
	}

	testing.expect(t, button_create(&button, game.app.root, style, &game, ui_test_activate))
	ui_test_frame(&game)
	testing.expect_value(t, button.caption.text.value, "ABCDE FGHI")
	testing.expect_value(t, button.caption.text.wrap_width, 0)
	testing.expect(t, button.caption.text.size < 20 && button.caption.text.size >= 8)
	testing.expect_value(t, button.icon.sprite.size, Vec2{24, 24})
	testing.expect_value(t, object_local_bounds(button.panel.object).size, Vec2{120, 44})
	style.panel.art = Panel_Art{&art, {8, 8, 8, 8}, 0}
	testing.expect(t, !button_style(&button, style))
	style.panel.art = nil
	style.caption.text.value = "Go"
	style.icon = nil
	testing.expect(t, button_style(&button, style))
	ui_test_frame(&game)
	testing.expect_value(t, button.caption.text.size, 20)
	testing.expect_value(t, button.caption.x, 60)
}

@(test)
modal_routes_queued_accessibility_and_wheel_away_from_the_previous_scene :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	list: Scroll_List
	rows: [6]Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	ui_test_list(&game, &list, rows[:])
	controls := ui_controls(&game.app.ui)
	button := controls[1].id

	scene_register(&game.app.scenes, "base", &game, ui_empty_scene)
	scene_register(&game.app.scenes, "modal", &game, ui_empty_scene)
	scene_go_to(&game.app.scenes, "base", {})
	ui_test_frame(&game)
	app_queue_input(&game.app, Ui_Event{.Activate, button})
	app_queue_input(&game.app, Wheel_Event{position = {40, 40}, delta = {0, 40}, inside = true})
	scene_push(&game.app.scenes, "modal", {}, true)
	ui_test_frame(&game)
	testing.expect_value(t, game.taps, 0)
	testing.expect_value(t, list.position, 0)
	testing.expect_value(t, len(ui_controls(&game.app.ui)), 0)
	scene_pop(&game.app.scenes)
	ui_test_frame(&game)
	testing.expect_value(t, len(ui_controls(&game.app.ui)), 7)
}

@(private)
ui_empty_scene :: proc(_: ^Ui_Test, _: ^Scene, _: Empty_Payload) -> string {
	return ""
}

@(private)
ui_test_touch :: proc(game: ^Ui_Test, phase: Pointer_Phase, point: [2]f64, id: i32 = 1) {
	app_queue_input(&game.app, Pointer_Event{phase, id, point, .Touch, game.time, true})
	ui_test_frame(game)
}

@(test)
touch_release_wakes_inertia_and_a_later_tap_activates_a_row :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	list: Scroll_List
	rows: [6]Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	ui_test_list(&game, &list, rows[:])
	ui_test_touch(&game, .Down, {8, 90})
	ui_test_touch(&game, .Move, {8, 65})
	ui_test_touch(&game, .Move, {8, 40})
	position := list.position

	testing.expect(t, position > 0 && position < list.max_position)
	ui_test_touch(&game, .Up, {8, 40})
	ui_test_frame(&game)
	testing.expect(t, list.position > position)

	for _ in 0 ..< 100 { ui_test_frame(&game) }

	ui_test_touch(&game, .Down, {50, 35}, 2)
	ui_test_touch(&game, .Up, {50, 35}, 2)
	testing.expect_value(t, game.taps, 1)

	scroll_to(&list, 0)
	ui_test_pointer(&game, .Down, {8, 90})
	ui_test_pointer(&game, .Up, {8, 90})
	ui_test_key(&game, .Down)
	testing.expect_value(t, list.position, 40)
}

@(test)
button_click_and_tap_activate_without_leaving_keyboard_focus :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	button: Button

	ui_test_init(&game)
	defer app_destroy(&game.app)

	button_create(&button, game.app.root, {panel = {size = {60, 30}}}, &game, ui_test_activate)
	ui_test_frame(&game)
	app_queue_input(&game.app, Key_Event{key = .Space, down = true})
	ui_test_frame(&game)
	ui_test_pointer(&game, .Down, {12, 12})
	ui_test_pointer(&game, .Up, {12, 12})
	app_queue_input(&game.app, Key_Event{key = .Space})
	ui_test_frame(&game)
	testing.expect(t, !key_held(&game.app.input.view, .Space))
	testing.expect(t, key_released(&game.app.input.view, .Space))
	testing.expect(t, !button.focused)
	testing.expect_value(t, game.taps, 1)

	ui_test_key(&game, .Tab)
	testing.expect(t, button.focused)
	ui_test_touch(&game, .Down, {12, 12})
	ui_test_touch(&game, .Up, {12, 12})
	testing.expect(t, !button.focused)
	testing.expect_value(t, game.taps, 2)

	ui_test_key(&game, .Tab)
	testing.expect(t, button.focused)
	ui_test_pointer(&game, .Down, {90, 90})
	testing.expect(t, !button.focused)
}

@(private)
Closing_Modal_Test :: struct {
	game: Ui_Test,
	button: Button,
}

@(test)
modal_can_close_during_input_with_events_still_queued :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fixture: Closing_Modal_Test
	game := &fixture.game

	ui_test_init(game)
	defer app_destroy(&game.app)

	scene_register(&game.app.scenes, "base", game, ui_empty_scene)
	scene_register(
		&game.app.scenes,
		"modal",
		&fixture,
		proc(data: ^Closing_Modal_Test, scene: ^Scene, _: Empty_Payload) -> string {
			button_create(&data.button, scene.root, {panel = {size = {60, 30}}}, &scene.scope, dispose_modal)

			return ""
		},
	)
	scene_go_to(&game.app.scenes, "base", {})
	ui_test_frame(game)
	scene_push(&game.app.scenes, "modal", {}, true)
	ui_test_frame(game)
	app_queue_input(&game.app, Ui_Event{.Activate, ui_controls(&game.app.ui)[0].id})
	app_queue_input(&game.app, Wheel_Event{position = {12, 12}, delta = {0, 30}, inside = true})
	app_queue_input(&game.app, Pointer_Event{.Down, 1, {12, 12}, .Touch, game.time, true})
	app_queue_input(&game.app, Key_Event{key = .Enter, down = true})
	ui_test_frame(game)
	testing.expect_value(t, len(scene_stack(&game.app.scenes)), 1)
	testing.expect_value(t, len(ui_controls(&game.app.ui)), 0)
}

@(private)
dispose_modal :: proc(scope: ^Scope) { dispose(scope^) }
