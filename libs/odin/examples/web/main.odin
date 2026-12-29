package main

import px "pixora:src"
import web "pixora:web"

@(private)
app: px.App(struct {})

// Builds the scene once when WebAssembly starts.
main :: proc() {
	web.init()

	if !px.app_create(&app, {background = 0x102038}) { return }

	box := px.object_add(app.root, .Graphics)

	px.rect(&box.graphics, 40, 30, 120, 80)
	px.fill(&box.graphics, 0x80cca8)
}

// Lets the browser host advance the app on each animation frame.
@(export)
step :: proc(seconds: f64) -> bool {
	if web.run(&app, seconds) { return true }

	close()

	return false
}

// Releases the scene when the browser host unmounts.
@(export)
close :: proc() {
	px.app_destroy(&app)
}
