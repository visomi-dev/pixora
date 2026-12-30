package workbench

import px "pixora:src"

register_assets :: proc(workbench: ^Workbench) -> bool {
	workbench.frames = {{"Amber", {{0, 0}, {4, 4}}}, {"Mint", {{4, 0}, {4, 4}}}}
	workbench.definitions[0] = {
		name = "tiles",
		kind = .Spritesheet,
		source = #load("../assets/tiles.png", []byte),
		frames = workbench.frames[:],
	}

	workbench.definitions[1] = px.sound_asset("loop", #load("../assets/loop.wav", []byte))
	workbench.definitions[2] = px.sound_asset("effect", #load("../assets/effect.ogg", []byte))

	return px.asset_registry_init(&workbench.assets, workbench.app.scope, {assets = workbench.definitions[:]}) == .Ready
}

build_assets :: proc(view: ^Screen_View) {
	for &sprite, i in view.sprites {
		x := 64 + f32(i) * 176

		text(view, view.root, view.workbench.frames[i].name, {x, 136})
		box(view.root, {{x, 176}, {128, 128}}, 0x203044)
		sprite = px.object_add(view.root, .Sprite)
		sprite.x, sprite.y = x, 176
	}

	px.button_create(&view.asset_button, view.root, button_style(view, "Load tiles", {168, 44}), view, toggle_assets)
	view.asset_button.panel.object.x, view.asset_button.panel.object.y = 64, 336
}

toggle_assets :: proc(view: ^Screen_View) {
	caption := "Load tiles"

	if view.lease.result.status == .Ready {
		for sprite in view.sprites { sprite.sprite = {} }

		px.asset_unload(&view.lease)
	} else if load_tiles(view) {
		caption = "Unload tiles"
	}

	px.button_style(&view.asset_button, button_style(view, caption, {168, 44}))
	px.request_render(&view.workbench.app)
}

load_tiles :: proc(view: ^Screen_View) -> bool {
	result := px.asset_load(&view.workbench.assets, &view.lease, view.scope, "tiles")

	if result.status != .Ready { return false }

	sheet := px.asset_get(&view.lease, "tiles").(^px.Spritesheet)

	for sprite, i in view.sprites {
		sprite.sprite, _ = px.sheet_frame(sheet, view.workbench.frames[i].name)
		sprite.sprite.size = {128, 128}
	}

	return true
}
