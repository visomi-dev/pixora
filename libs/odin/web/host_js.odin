#+build js

package web

import px "pixora:src"

foreign import browser "pixora"

@(private)
Web_Texture :: struct {
	pixels: [^]u8,
	width, height, format: i32,
	revision: u32,
}

@(private)
SHADERS :: [4]string {
	#load("../shaders/mesh.vert", string),
	#load("../shaders/mesh.frag", string),
	#load("../shaders/layer.vert", string),
	#load("../shaders/layer.frag", string),
}

@(private)
Web_Surface :: struct {
	size: px.Vec2,
	ratio: f32,
	safe: px.Rect,
	pixels: [2]i32,
}

@(private)
Web_Render :: struct {
	viewport: px.App_Pixel_Viewport,
	logical_size: px.Vec2,
	background: px.Color,
}

@(private)
Surface_Flags :: bit_set[enum {
	Hidden,
	Redraw,
};u32]

foreign browser {
	@(private)
	initialize :: proc "c" (shaders: ^[4]string) ---

	@(private)
	read_surface :: proc "c" (surface: ^Web_Surface) -> Surface_Flags ---

	@(private)
	running :: proc "c" () -> bool ---

	@(private)
	sync_viewport :: proc "c" (x, y, scale: f64) ---

	@(private)
	begin_draw :: proc "c" (render: ^Web_Render) -> bool ---

	@(private)
	prefers_touch :: proc "c" () -> bool ---

	@(private)
	upload_mesh :: proc "c" (vertices: [^]px.Vertex, vertex_count: int, indices: [^]u32, index_count: int) ---

	@(private)
	use_texture :: proc "c" (texture: ^px.Texture, info: ^Web_Texture, managed: bool) -> bool ---

	@(private)
	delete_texture :: proc "c" (texture: ^px.Texture) ---

	@(private)
	use_blend :: proc "c" (blend: px.Blend_Mode) ---

	@(private)
	draw_mask :: proc "c" (first, count: int, push: bool) ---

	@(private)
	begin_layer :: proc "c" () ---

	@(private)
	prepare_layer :: proc "c" (bounds: ^px.Rect) -> bool ---

	@(private)
	apply_filter :: proc "c" (operation: i32, strength: f32, coefficients: ^px.Color_Matrix) ---

	@(private)
	apply_blur :: proc "c" (steps: ^[4]f32) ---

	@(private)
	end_layer :: proc "c" () ---

	@(private)
	submit :: proc "c" (first, count: int) ---

	@(private)
	button_bounds :: proc "c" (button: i32, bounds: ^px.Rect) ---

	@(private)
	announce :: proc "c" (text: [^]u8, length: int, visible: bool) ---
}

// Starts the renderer with the shared shader sources embedded in this WASM module.
init :: proc() {
	shaders := SHADERS

	initialize(&shaders)
}

// Drives one browser tick of the caller's initialized app. Returns false when the host or app closes.
run :: proc(app: ^px.App($Payload), seconds: f64) -> bool {
	if !running() || px.disposed(app.scope) { return false }

	surface: Web_Surface
	flags := read_surface(&surface)

	px.viewport_measure(&app.viewport, {([2]f64)(surface.size), surface.ratio, surface.safe})

	if .Redraw in flags { px.request_render(app) }

	app.ui.external_tab = true
	drain_input(app)

	result := px.app_run(app, {seconds * 1000, .Hidden in flags}, &surface.pixels, submit_frame)

	pointer_cursor(.Hidden not_in flags && app.pointer_cursor)
	placement := app.viewport.placement

	sync_viewport(placement.offset.x, placement.offset.y, placement.scale)
	sync_controls(&app.ui, placement, .Hidden in flags)

	if result.scene_error != "" { set_status(result.scene_error, visible = true) }

	return !px.disposed(app.scope)
}

// Reports whether the browser has touch input.
has_touch :: proc() -> bool { return prefers_touch() }

// Places an accessible button at logical bounds, or hides it with nil. Button indexes start at zero.
set_button :: proc(index: int, bounds: ^px.Rect) { button_bounds(i32(index), bounds) }

// Updates the host's live status region with caller-provided text.
set_status :: proc(text: string, visible := false) { announce(raw_data(text), len(text), visible) }

@(private)
submit_frame :: proc(pixels: ^[2]i32, render: px.App_Render) -> bool {
	data := Web_Render{px.app_pixel_viewport(render.placement, pixels^), px.Vec2(render.logical_size), render.background}
	frame := render.frame

	if !begin_draw(&data) { return false }

	draw_frame(frame)

	return true
}

@(private)
draw_frame :: proc(frame: ^px.Frame) {
	upload_mesh(raw_data(frame.vertices), len(frame.vertices), raw_data(frame.indices), len(frame.indices))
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

@(private)
submit_texture :: proc(tex: ^px.Texture) {
	if tex == nil {
		use_texture(nil, nil, false)

		return
	}

	info := Web_Texture{raw_data(tex.pixels), i32(tex.width), i32(tex.height), i32(tex.format) + 1, tex.revision}

	if use_texture(tex, &info, !px.disposed(tex.lifetime)) {
		px.on_destroy(tex.lifetime, tex, forget_texture)
	}
}

@(private)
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
			steps := px.blur_steps(value)

			if steps[0] > 0 { apply_blur(&steps) }
		}
	}
}

@(private)
forget_texture :: proc(texture: ^px.Texture) {
	delete_texture(texture)
}
