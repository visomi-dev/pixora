package main

import "core:os"

import desktop "pixora:desktop"
import px "pixora:src"

// Uses the shared app without scene payloads.
Example_App :: px.App(struct {})

// Supplies the scene node and app to the key callback.
Controls :: struct {
	app: ^Example_App,
	box: ^px.Object,
}

// Moves a retained rectangle and invalidates its frame on a press.
move_box :: proc(controls: ^Controls, notice: px.Input_Notice) -> string {
	key := notice.(px.Key_Event)

	if key.key == .Right && key.down {
		controls.box.x += 8
		px.request_render(controls.app)
	}

	return ""
}

// Opens a fluid viewport. Right moves the rectangle one step per press.
main :: proc() {
	app: Example_App

	if !px.app_create(&app, {background = 0x102038}) { os.exit(1) }

	box := px.object_add(app.root, .Graphics)

	px.rect(&box.graphics, 40, 30, 120, 80)
	px.fill(&box.graphics, 0x80cca8)
	controls := Controls{&app, box}

	px.input_on(&app.input.view, .Key, app.scope, &controls, move_box)

	ok := desktop.run(&app, {title = "Pixora example", size = {320, 240}}, &app)

	px.app_destroy(&app)

	if !ok { os.exit(1) }
}
