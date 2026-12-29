package main

import "core:fmt"
import "core:os"
import sdl "vendor:sdl3"

import desktop "pixora:desktop"
import px "pixora:src"

import harbor "../src"

Patrol :: struct {
	view: harbor.Patrol_View,
	input: Input,
}

main :: proc() {
	patrol: Patrol

	if !harbor.patrol_display_init(&patrol.view) { os.exit(1) }

	ok := desktop.run(
		&patrol.view.display,
		{title = "Lantern Harbor", size = {harbor.WIDTH, harbor.HEIGHT}},
		&patrol,
		{start, stop, resize, event},
	)

	harbor.patrol_view_destroy(&patrol.view)

	if !ok { os.exit(1) }
}

start :: proc(patrol: ^Patrol, touch: bool) -> bool {
	error := harbor.patrol_view_init(&patrol.view, touch)

	if error != "" {
		fmt.eprintln(error)

		return false
	}

	patrol.input = {
		app = &patrol.view.app,
		cursor = sdl.CreateSystemCursor(.POINTER),
	}

	if patrol.input.cursor != nil { return true }

	fmt.eprintf("Could not create the pointer cursor: %s\n", sdl.GetError())

	return false
}

stop :: proc(patrol: ^Patrol) {
	_ = sdl.SetCursor(sdl.GetDefaultCursor())
	sdl.DestroyCursor(patrol.input.cursor)
	delete(patrol.input.fingers)
}

resize :: proc(patrol: ^Patrol, size: [2]i32) {
	input_resize(&patrol.input, size.x, size.y)
}

event :: proc(patrol: ^Patrol, event: ^sdl.Event) {
	handle_event(&patrol.input, event)
	px.request_render(&patrol.view.display)
}
