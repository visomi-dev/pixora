package harbor

import stb "vendor:stb/image"

import px "pixora:src"

// The scene borrows the background texture, so keep the view at a stable address.
Patrol_View :: struct {
	app: App,
	display: px.App(struct {}),
	background: px.Texture,
}

patrol_display_init :: proc(view: ^Patrol_View) -> bool {
	return px.app_create(&view.display, {viewport = {mode = .Fit, design = {WIDTH, HEIGHT}}, background = 0x070f1c})
}

patrol_view_init :: proc(view: ^Patrol_View, touch: bool) -> string {
	png := #load("../assets/harbor.png", []byte)
	width, height: i32
	pixels := stb.load_from_memory(raw_data(png), i32(len(png)), &width, &height, nil, 4)

	if pixels == nil { return "Could not decode the harbor background" }

	view.background = {
		width = int(width),
		height = int(height),
		format = .Rgba,
		pixels = pixels[:int(width) * int(height) * 4],
		revision = 1,
	}

	if !app_init(&view.app, &view.background, touch) {
		stb.image_free(pixels)
		view.background = {}

		return "Could not open a patrol font"
	}

	view.app.redraw_pending = &view.display.dirty
	view.app.scene.root.redraw_pending = view.app.redraw_pending

	bridge := px.object_add(view.display.root, .Frame_Draw)

	px.frame_draw(bridge, &view.app, proc(game: ^App, draw: ^px.Frame_Draw) {
		px.frame_place_object(draw, game.scene.root)
	})
	px.app_on_tick(&view.display, view, patrol_tick)

	for channel in ([]px.Input_Channel{.Key, .Pointer, .Reset}) {
		px.input_on(&view.display.input.view, channel, view.display.scope, view, patrol_input)
	}

	px.effect(view.display.scope, view, proc(view: ^Patrol_View) {
		app_touch_size(&view.app, f32(px.get(view.display.viewport.scale)))
	})

	return ""
}

patrol_view_destroy :: proc(view: ^Patrol_View) {
	px.app_destroy(&view.display)
	app_destroy(&view.app)
	stb.image_free(raw_data(view.background.pixels))
	view^ = {}
}

patrol_tick :: proc(view: ^Patrol_View, tick: px.App_Tick) {
	if tick.hidden { return }

	screen := app_screen(&view.app)

	if screen == .Play || (screen != .Pause && view.app.scene.tweens.first != nil) {
		px.request_render(&view.display)
	}

	patrol_advance(&view.app, tick.elapsed_ms)
}

patrol_input :: proc(view: ^Patrol_View, notice: px.Input_Notice) -> string {
	#partial switch event in notice {
	case px.Key_Event:
		if !event.down || event.modifiers & {.Alt, .Control, .Meta} == {} {
			app_key(&view.app, event.key, event.down, event.repeat)
		}
	case px.Pointer_Event:
		view.display.pointer_cursor = app_pointer(
			&view.app,
			{event.phase, event.id, event.position.x, event.position.y, event.device},
		)
	case px.Input_Reset:
		app_blur(&view.app)
		view.display.pointer_cursor = false
	}

	return ""
}
