package main

import "core:fmt"
import "core:os"

import desktop "pixora:desktop"

import harbor "../src"

main :: proc() {
	view: harbor.Patrol_View

	if !harbor.patrol_display_init(&view) { os.exit(1) }

	ok := desktop.run(
		&view.display,
		{title = "Lantern Harbor", size = {harbor.WIDTH, harbor.HEIGHT}},
		&view,
		{start = start},
	)

	harbor.patrol_view_destroy(&view)

	if !ok { os.exit(1) }
}

start :: proc(view: ^harbor.Patrol_View, touch: bool) -> bool {
	error := harbor.patrol_view_init(view, touch)

	if error != "" { fmt.eprintln(error) }

	return error == ""
}
