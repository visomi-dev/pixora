package main

import desktop "pixora:desktop"
import px "pixora:src"

import bench "../src"

when ODIN_PLATFORM_SUBTARGET == .Android {
	// SDL runs the app on its own thread. Odin's generated Android main is a stub.
	@(export)
	pixora_main :: proc "c" (argc: i32, argv: [^]cstring) -> i32 {
		return desktop.android_run(run_game, argc, argv)
	}
}

run_game :: proc() -> bool {
	host: Workbench_Host

	if !bench.init(&host.workbench, desktop.sound_output(&host.audio)) {
		desktop.report_error("Could not initialize Pixora Workbench")

		return false
	}

	options := desktop.Options {
		title = "Pixora Workbench",
		size = {bench.WIDTH, bench.HEIGHT},
	}
	ok := desktop.run(&host.workbench.app, options, &host, {stop = stop_workbench, back_exits = back_workbench})

	px.app_destroy(&host.workbench.app)

	return ok
}

Workbench_Host :: struct {
	workbench: bench.Workbench,
	audio: desktop.Audio,
}

stop_workbench :: proc(host: ^Workbench_Host) {
	px.app_destroy(&host.workbench.app)
	desktop.sound_close(&host.audio)
}

back_workbench :: proc(host: ^Workbench_Host) -> bool {
	if host.workbench.screen == .Menu { return true }

	scenes := &host.workbench.app.scenes

	if len(px.scene_stack(scenes)) > 1 {
		px.scene_pop(scenes)
	} else {
		px.scene_go_to(scenes, "screen", .Menu)
	}

	return false
}
