#+build js

package harbor

import "core:fmt"

import px "pixora:src"

foreign import browser "harbor"

Web_Texture :: struct {
	pixels: [^]u8,
	width, height, format: i32,
	revision: u32,
}

Web_Status :: struct {
	announced: bool,
	screen: Screen,
	wave: int,
}

foreign browser {
	begin_frame :: proc "c" () -> f32 ---

	css_scale :: proc "c" () -> f32 ---

	prefers_touch :: proc "c" () -> bool ---

	upload_mesh :: proc "c" (vertices: [^]px.Vertex, vertex_count: int, indices: [^]u32, index_count: int) ---

	use_texture :: proc "c" (texture: ^px.Texture, info: ^Web_Texture) ---

	use_blend :: proc "c" (blend: px.Blend_Mode) ---

	draw_mask :: proc "c" (first, count: int, push: bool) ---

	begin_layer :: proc "c" () ---

	prepare_layer :: proc "c" (bounds: ^px.Rect) -> bool ---

	apply_filter :: proc "c" (operation: i32, strength: f32, coefficients: ^px.Color_Matrix) ---

	end_layer :: proc "c" () ---

	submit :: proc "c" (first, count: int) ---

	action_bounds :: proc "c" (action: Action, bounds: ^Button_Bounds) ---

	announce :: proc "c" (text: [^]u8, length: int) ---
}

view: Patrol_View
last_status: Web_Status

main :: proc() {
	error := patrol_view_init(&view, prefers_touch())

	assert(error == "", error)
}

@(export)
step :: proc(seconds: f64) -> bool {
	resolution := begin_frame()

	if resolution <= 0 { return true }

	app_touch_size(&view.app, css_scale())
	patrol_advance(&view.app, seconds * 1000)
	for action in Action {
		if action == .None { continue }

		button := &view.app.scene.buttons[action]

		action_bounds(action, &button.bounds if button_available(&view.app.scene, app_screen(&view.app), action) else nil)
	}
	px.frame_build(&view.frame, view.app.scene.root, resolution)
	upload_mesh(
		raw_data(view.frame.vertices),
		len(view.frame.vertices),
		raw_data(view.frame.indices),
		len(view.frame.indices),
	)
	submit_frame(&view.frame)
	update_web_status(&view.app)

	return true
}

submit_frame :: proc(frame: ^px.Frame) {
	blend := px.Blend_Mode.Normal

	for command in frame.commands {
		switch command.kind {
		case .Draw:
			if command.blend != blend {
				blend = command.blend
				use_blend(blend)
			}

			submit_texture(command.texture)
			submit(command.first, command.count)
		case .Mask_Push, .Mask_Pop:
			draw_mask(command.first, command.count, command.kind == .Mask_Push)
		case .Layer_Begin:
			begin_layer()
		case .Layer_End:
			submit_layer(&frame.layers[command.first])
		}
	}

	if blend == .Normal { return }

	blend = .Normal
	use_blend(.Normal)
}

submit_texture :: proc(tex: ^px.Texture) {
	if tex == nil {
		use_texture(nil, nil)

		return
	}

	info := Web_Texture{raw_data(tex.pixels), i32(tex.width), i32(tex.height), i32(tex.format) + 1, tex.revision}

	use_texture(tex, &info)
}

submit_layer :: proc(layer: ^px.Frame_Layer) {
	defer end_layer()

	if !prepare_layer(&layer.bounds) { return }

	for filter in layer.filters {
		switch value in filter {
		case px.Alpha_Filter:
			apply_filter(1, f32(value), nil)
		case px.Color_Matrix:
			rows := value

			apply_filter(2, 0, &rows)
		case px.Blur_Filter:
			if f32(value) > 0 && f32(value) <= max(f32) / 4 { apply_filter(3, f32(value), nil) }
		}
	}
}

update_web_status :: proc(app: ^App) {
	status := Web_Status {
		announced = true,
		screen = app_screen(app),
	}

	if status.screen == .Play || status.screen == .Pause { status.wave = px.get(app.play.game.store.wave) + 1 }

	if status == last_status { return }

	last_status = status
	buffer: [256]byte
	message := web_status_text(app, status, buffer[:])

	announce(raw_data(message), len(message))
}

web_status_text :: proc(app: ^App, status: Web_Status, buffer: []byte) -> string {
	switch status.screen {
	case .Menu:
		return fmt.bprintf(buffer, "Lantern Harbor menu. Best score: %d.", px.get(app.store.best_score))
	case .Instructions:
		return(
			"How to play. Protect the harbor through three waves. Use Left and Right or A and D to steer, and Space to fire. On touch, use the stick and hold FIRE to shoot, or drag in the water to steer and fire." \
		)
	case .Play:
		hint := " Use the stick to steer. Hold FIRE to shoot." if app.controls.touch else ""

		return fmt.bprintf(buffer, "Wave %d of %d.%s", status.wave, len(waves), hint)
	case .Pause:
		return fmt.bprintf(buffer, "Patrol paused. Wave %d of %d.", status.wave, len(waves))
	case .Game_Over:
		result := app.debrief.result

		return fmt.bprintf(
			buffer,
			"Lights out. Your patrol ended in wave %d. Score: %d. Best: %d.",
			result.wave,
			result.score,
			result.best,
		)
	case .Victory:
	}
	result := app.debrief.result

	return fmt.bprintf(
		buffer,
		"Harbor secured. All three waves complete. Score: %d. Best: %d.",
		result.score,
		result.best,
	)
}

@(export)
harbor_pointer :: proc(phase: Pointer_Phase, id: i32, x, y: f64, device: Pointer_Device) -> bool {
	return app_pointer(&view.app, {phase, id, x, y, device})
}

@(export)
harbor_key :: proc(key: Key, down, repeat: bool) {
	app_key(&view.app, key, down, repeat)
}

@(export)
harbor_blur :: proc() {
	app_blur(&view.app)
}

@(export)
harbor_activate :: proc(action: Action) {
	activate_button(&view.app, action)
}
