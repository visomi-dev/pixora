#+build js

package harbor

import px "pixora:src"

foreign import browser "harbor"

Web_Texture :: struct {
	pixels: [^]u8,
	width, height, format: i32,
	revision: u32,
}

foreign browser {
	begin_frame :: proc "c" () -> f32 ---

	css_scale :: proc "c" () -> f32 ---

	prefers_touch :: proc "c" () -> bool ---

	upload_mesh :: proc "c" (vertices: [^]px.Vertex, vertex_count: int, indices: [^]u32, index_count: int) ---

	use_texture :: proc "c" (texture: ^px.Texture, info: ^Web_Texture) ---

	submit :: proc "c" (first, count: int) ---

	action_bounds :: proc "c" (action: Action, bounds: ^Button_Bounds) ---
}

view: Patrol_View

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
	for command in view.frame.commands {
		tex := command.texture

		if tex == nil {
			use_texture(nil, nil)
		} else {
			info := Web_Texture{raw_data(tex.pixels), i32(tex.width), i32(tex.height), i32(tex.format) + 1, tex.revision}

			use_texture(tex, &info)
		}

		submit(command.first, command.count)
	}

	return true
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
