package main

import "core:os"

import desktop "pixora:desktop"
import px "pixora:src"

import bench "../src"

main :: proc() {
	workbench: bench.Workbench

	if !bench.init(&workbench) { os.exit(1) }

	options := desktop.Options {
		title = "Pixora Workbench",
		size = {bench.WIDTH, bench.HEIGHT},
	}
	ok := desktop.run(&workbench.app, options, &workbench)

	px.app_destroy(&workbench.app)

	if !ok { os.exit(1) }
}
