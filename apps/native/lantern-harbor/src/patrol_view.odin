package harbor

import stb "vendor:stb/image"

import px "pixora:src"

// The scene borrows the background texture, so keep the view at a stable address.
Patrol_View :: struct {
	app: App,
	frame: px.Frame,
	background: px.Texture,
}

patrol_view_init :: proc(view: ^Patrol_View, touch: bool) -> string {
	png := #load("../assets/harbor.png", []byte)
	width, height: i32
	pixels := stb.load_from_memory(raw_data(png), i32(len(png)), &width, &height, nil, 4)

	if pixels == nil { return "Could not decode the harbor background" }

	view.background = {int(width), int(height), .Rgba, pixels[:int(width) * int(height) * 4], 1}

	if !app_init(&view.app, &view.background, touch) {
		stb.image_free(pixels)
		view.background = {}

		return "Could not open a patrol font"
	}

	px.frame_init(&view.frame)

	return ""
}

patrol_view_destroy :: proc(view: ^Patrol_View) {
	px.frame_destroy(&view.frame)
	app_destroy(&view.app)
	stb.image_free(raw_data(view.background.pixels))
	view^ = {}
}
