package workbench

import "base:runtime"

import px "pixora:src"

WIDTH :: 640
HEIGHT :: 480
BACKGROUND :: 0x101b2b
MINT :: 0x63e0be
AMBER :: 0xf6ac46

Screen :: enum {
	Menu,
	Masks,
	Blend,
	Filters,
	Layout,
	Scroll,
	Gestures,
	Gamepad,
	Assets,
	Sound,
}

@(private)
titles := [Screen]string {
	.Menu = "Pixora Workbench",
	.Masks = "Masks",
	.Blend = "Blend modes",
	.Filters = "Filters",
	.Layout = "Layout",
	.Scroll = "Scroll list",
	.Gestures = "Gestures",
	.Gamepad = "Virtual gamepad",
	.Assets = "Assets",
	.Sound = "Sound",
}

Workbench :: struct {
	app: px.App(Screen),
	screen: Screen,
	font: px.Font,
	assets: px.Asset_Registry,
	definitions: [3]px.Asset_Definition,
	frames: [2]px.Sheet_Frame,
	mixer: px.Sound_Mixer,
	sound_status: string,
}

Screen_View :: struct {
	workbench: ^Workbench,
	scope: px.Scope,
	root: ^px.Object,
	allocator: runtime.Allocator,
	links: [Screen]Link,
	tiles: [3]px.Panel,
	list: px.Scroll_List,
	selected: ^List_Row,
	rows: [10]List_Row,
	feedback, marker: ^px.Object,
	pad: px.Virtual_Gamepad,
	lease: px.Asset_Lease,
	sprites: [2]^px.Object,
	asset_button: px.Button,
	sound: Sound_View,
}

Link :: struct {
	button: px.Button,
	workbench: ^Workbench,
	screen: Screen,
}

init :: proc(workbench: ^Workbench, output: px.Sound_Output) -> bool {
	if !px.font_init(&workbench.font, #load("../../../../libs/odin/examples/assets/inter-400.ttf", []byte)) {
		return false
	}

	options := px.App_Options {
		viewport = {mode = .Fit, design = {WIDTH, HEIGHT}},
		background = BACKGROUND,
	}

	if !px.app_create(&workbench.app, options) { return false }

	if !register_assets(workbench) {
		px.app_destroy(&workbench.app)

		return false
	}

	px.sound_mixer_init(&workbench.mixer, workbench.app.scope, output)
	px.app_on_tick(&workbench.app, &workbench.mixer, proc(mixer: ^px.Sound_Mixer, _: px.App_Tick) {
		px.sound_update(mixer)
	})
	px.scene_register(&workbench.app.scenes, "sound-pause", workbench, setup_sound_pause)
	px.scene_register(&workbench.app.scenes, "screen", workbench, setup_screen)
	px.scene_go_to(&workbench.app.scenes, "screen", .Menu)

	return true
}

setup_screen :: proc(workbench: ^Workbench, scene: ^px.Scene, screen: Screen) -> string {
	workbench.screen = screen
	view := new(Screen_View)

	view^ = {
		workbench = workbench,
		scope = scene.scope,
		root = scene.root,
		allocator = context.allocator,
	}
	px.on_destroy(scene.scope, view, proc(view: ^Screen_View) { free(view, view.allocator) })

	text(view, scene.root, titles[screen], {32, 28}, 28)

	if screen != .Menu { link(view, scene.root, .Menu, "Back to menu", {{456, 24}, {152, 44}}) }

	switch screen {
	case .Menu:
		build_menu(view)
	case .Masks:
		build_masks(view)
	case .Blend:
		build_blend(view)
	case .Filters:
		build_filters(view)
	case .Layout:
		build_layout(view)
	case .Scroll:
		build_list(view)
	case .Gestures:
		build_gestures(view, &scene.input)
	case .Gamepad:
		build_gamepad(view, scene)
	case .Assets:
		build_assets(view)
	case .Sound:
		build_sound(view, scene)
	}

	return ""
}

build_menu :: proc(view: ^Screen_View) {
	root, _ := px.layout_root(
		&view.workbench.app.layout,
		view.root,
		px.Rect{{32, 88}, {576, 392}},
		{direction = .Column, gap = 8},
	)

	for screen in Screen {
		if screen == .Menu { continue }

		button := link(view, view.root, screen, titles[screen], {{}, {240, 36}})

		px.layout_add(root, button)
	}
}

link :: proc(view: ^Screen_View, parent: ^px.Object, screen: Screen, caption: string, bounds: px.Rect) -> ^px.Object {
	entry := &view.links[screen]

	entry.workbench, entry.screen = view.workbench, screen
	px.button_create(&entry.button, parent, button_style(view, caption, bounds.size), entry, proc(entry: ^Link) {
		px.scene_go_to(&entry.workbench.app.scenes, "screen", entry.screen)
	})
	object := entry.button.panel.object

	object.x, object.y = bounds.origin.x, bounds.origin.y

	return object
}

button_style :: proc(view: ^Screen_View, caption: string, size: px.Vec2) -> px.Button_Style {
	return {
		panel = {size = size},
		caption = {text = {value = caption, font = &view.workbench.font, size = 17, color = 0xf2f6ff, align = .Center}},
	}
}

text :: proc(view: ^Screen_View, parent: ^px.Object, caption: string, at: px.Vec2, size: f32 = 17) -> ^px.Object {
	object := px.object_add(parent, .Text)

	object.x, object.y = at.x, at.y
	object.text = {
		value = caption,
		font = &view.workbench.font,
		size = size,
		color = 0xf2f6ff,
	}

	return object
}

box :: proc(parent: ^px.Object, area: px.Rect, color: px.Color) -> ^px.Object {
	object := px.object_add(parent, .Graphics)

	object.x, object.y = area.origin.x, area.origin.y
	px.rect(&object.graphics, 0, 0, area.size.x, area.size.y)
	px.fill(&object.graphics, color)

	return object
}
