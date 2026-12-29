#+build js

package workbench

import px "pixora:src"
import web "pixora:web"

@(private)
workbench: Workbench

main :: proc() {
	web.init()

	if !init(&workbench) { web.set_status("Could not start Workbench.", visible = true) }
}

@(export)
step :: proc(seconds: f64) -> bool {
	if web.run(&workbench.app, seconds) { return true }

	close()

	return false
}

@(export)
close :: proc() {
	px.app_destroy(&workbench.app)
}
