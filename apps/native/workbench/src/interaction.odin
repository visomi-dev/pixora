package workbench

import px "pixora:src"

List_Row :: struct {
	button: px.Button,
	view: ^Screen_View,
	name: string,
}

@(private)
rows := [10]string{"Row 1", "Row 2", "Row 3", "Row 4", "Row 5", "Row 6", "Row 7", "Row 8", "Row 9", "Row 10"}

build_list :: proc(view: ^Screen_View) {
	style := px.Scroll_Style {
		panel = {size = {320, 264}, padding = px.Insets{12, 12, 12, 12}},
		gap = 8,
		accessible_name = "Sample rows",
	}

	text(view, view.root, "Last activated", {416, 120})
	view.feedback = text(view, view.root, "No row selected", {416, 154})
	px.scroll_list_create(&view.list, &view.workbench.app.layout, view.root, style)
	view.list.panel.object.x, view.list.panel.object.y = 64, 120

	for &row, i in view.rows {
		row.view, row.name = view, rows[i]
		px.button_create(&row.button, view.list.content, row_style(view, row.name), &row, select_row)
		px.layout_add(view.list.items, row.button.panel.object)
	}
}

row_style :: proc(view: ^Screen_View, name: string) -> px.Button_Style {
	style := button_style(view, name, {296, 48})

	style.panel.fill = 0x31475e

	return style
}

select_row :: proc(row: ^List_Row) {
	view := row.view

	if view.selected != nil {
		previous := view.selected

		px.button_style(&previous.button, row_style(view, previous.name))
	}

	view.selected = row
	view.feedback.text.value = row.name
	style := row_style(view, row.name)

	style.panel.fill = 0x386e68
	px.button_style(&row.button, style)
	px.request_render(&view.workbench.app)
}

@(private)
gesture_names := [px.Gesture_Kind]string {
	.Tap = "Tap",
	.Long_Press = "Long press",
	.Swipe_Left = "Swipe left",
	.Swipe_Right = "Swipe right",
	.Swipe_Up = "Swipe up",
	.Swipe_Down = "Swipe down",
	.Pinch = "Pinch",
	.Spread = "Spread",
}

build_gestures :: proc(view: ^Screen_View, input: ^px.Input_View) {
	zone := box(view.root, {{64, 120}, {512, 288}}, 0x203044)

	view.feedback = text(view, zone, "Tap, hold, swipe, pinch or spread", {24, 24})
	view.marker = box(zone, {{24, 64}, {40, 40}}, MINT)
	view.marker.visible = false
	px.input_on(input, .Gesture, view.scope, view, show_gesture)
}

show_gesture :: proc(view: ^Screen_View, notice: px.Input_Notice) -> string {
	gesture := notice.(px.Gesture)

	view.feedback.text.value = gesture_names[gesture.kind]
	view.marker.visible = true
	view.marker.x = 24 + f32(gesture.kind) * 56
	px.request_render(&view.workbench.app)

	return ""
}

build_gamepad :: proc(view: ^Screen_View, scene: ^px.Scene) {
	text(view, view.root, "Move the stick and hold a button", {64, 112})
	px.virtual_gamepad_create(&view.pad, view.root, {joystick_size = 104, button_size = 64, font = &view.workbench.font})
	view.pad.root.x, view.pad.root.y = 180, 168
	view.marker = box(view.root, {{200, 352}, {32, 32}}, MINT)
	view.feedback = text(view, view.root, "Fire released", {64, 410})
	px.scene_on_update(scene, view, update_gamepad)
}

update_gamepad :: proc(view: ^Screen_View, _: f64) -> string {
	firing := px.virtual_gamepad_pressed(&view.pad, "fire")

	view.marker.x = 200 + 90 * view.pad.joystick.direction.axes.x
	view.marker.alpha = 1 if firing else 0.35
	view.feedback.text.value = "Fire held" if firing else "Fire released"

	return ""
}
