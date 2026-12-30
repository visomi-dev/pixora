package main

import "core:os"

import desktop "pixora:desktop"
import px "pixora:src"

import bench "../src"

main :: proc() {
	host: Workbench_Host

	if !bench.init(&host.workbench, desktop.sound_output(&host.audio)) {
		desktop.report_error("Could not initialize Pixora Workbench")
		os.exit(1)
	}

	options := desktop.Options {
		title = "Pixora Workbench",
		size = {bench.WIDTH, bench.HEIGHT},
	}
	ok := desktop.run(&host.workbench.app, options, &host, {stop = stop_workbench})

	px.app_destroy(&host.workbench.app)

	if !ok { os.exit(1) }
}

Workbench_Host :: struct {
	workbench: bench.Workbench,
	audio: desktop.Audio,
}

stop_workbench :: proc(host: ^Workbench_Host) {
	px.app_destroy(&host.workbench.app)
	desktop.sound_close(&host.audio)
}
