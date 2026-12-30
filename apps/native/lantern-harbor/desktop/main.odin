package main

import "core:fmt"
import "core:os"

import desktop "pixora:desktop"

import harbor "../src"

main :: proc() {
	view: harbor.Patrol_View

	if error := harbor.patrol_view_init(&view, false); error != "" {
		fmt.eprintln(error)
		os.exit(1)
	}

	ok := desktop.run(&view.app.display, {title = "Lantern Harbor", size = {harbor.WIDTH, harbor.HEIGHT}}, &view.app, {
		start = proc(app: ^harbor.App, touch: bool) -> bool {
			app.controls.touch = touch

			return true
		},
	})

	harbor.patrol_view_destroy(&view)

	if !ok { os.exit(1) }
}
