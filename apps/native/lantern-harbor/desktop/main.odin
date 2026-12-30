package main

import desktop "pixora:desktop"

import harbor "../src"

when ODIN_PLATFORM_SUBTARGET == .Android {
	// SDL runs the app on its own thread. Odin's generated Android main is a stub.
	@(export)
	pixora_main :: proc "c" (argc: i32, argv: [^]cstring) -> i32 {
		return desktop.android_run(run_game, argc, argv)
	}
}

run_game :: proc() -> bool {
	view: harbor.Patrol_View

	if error := harbor.patrol_view_init(&view, false); error != "" {
		desktop.report_error(error)

		return false
	}

	ok := desktop.run(&view.app.display, {title = "Lantern Harbor", size = {harbor.WIDTH, harbor.HEIGHT}}, &view.app, {
		back_exits = proc(app: ^harbor.App) -> bool { return harbor.app_screen(app) == .Menu },
		start = proc(app: ^harbor.App, touch: bool) -> bool {
			app.controls.touch = touch

			return true
		},
	})

	harbor.patrol_view_destroy(&view)

	return ok
}
