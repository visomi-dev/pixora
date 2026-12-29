package main

import "core:os"

import desktop "pixora:desktop"
import px "pixora:src"

// Opens a fluid viewport with one static rectangle.
main :: proc() {
	app: px.App(struct {})

	if !px.app_create(&app, {background = 0x102038}) { os.exit(1) }

	box := px.object_add(app.root, .Graphics)

	px.rect(&box.graphics, 40, 30, 120, 80)
	px.fill(&box.graphics, 0x80cca8)
	ok := desktop.run(&app, {title = "Pixora example", size = {320, 240}}, &app)

	px.app_destroy(&app)

	if !ok { os.exit(1) }
}
