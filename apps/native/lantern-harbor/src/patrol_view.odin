package harbor

import stb "vendor:stb/image"

import px "pixora:src"

// The scene borrows the background texture, so keep the view at a stable address.
Patrol_View :: struct {
	app: App,
	background: px.Texture,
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

	px.app_on_tick(&view.app.display, view, patrol_tick)

	for channel in ([]px.Input_Channel{.Key, .Pointer, .Reset}) {
		px.input_on(&view.app.display.input.view, channel, view.app.display.scope, view, patrol_input)
	}

	px.effect(view.app.display.scope, view, proc(view: ^Patrol_View) {
		app_touch_size(&view.app, f32(px.get(view.app.display.viewport.scale)))
	})

	return ""
}

patrol_view_destroy :: proc(view: ^Patrol_View) {
	app_destroy(&view.app)
	stb.image_free(raw_data(view.background.pixels))
	view^ = {}
}

patrol_tick :: proc(view: ^Patrol_View, tick: px.App_Tick) {
	if tick.hidden { return }

	activate_pending(&view.app)

	screen := app_screen(&view.app)

	if screen == .Play || (screen != .Pause && view.app.scene.tweens.first != nil) {
		px.request_render(&view.app.display)
	}

	patrol_advance(&view.app, tick.elapsed_ms)
}

activate_pending :: proc(app: ^App) {
	action := app.pending_action

	if action == .None { return }

	app.pending_action = .None
	activate_button(app, action)
}

patrol_input :: proc(view: ^Patrol_View, notice: px.Input_Notice) -> string {
	activate_pending(&view.app)

	#partial switch event in notice {
	case px.Key_Event:
		if !event.down || event.modifiers & {.Alt, .Control, .Meta} == {} {
			app_key(&view.app, event.key, event.down, event.repeat)
		}
	case px.Pointer_Event:
		view.app.display.pointer_cursor = app_pointer(
			&view.app,
			{event.phase, event.id, event.position.x, event.position.y, event.device},
		)
	case px.Input_Reset:
		app_blur(&view.app)
		view.app.display.pointer_cursor = false
	}

	return ""
}
