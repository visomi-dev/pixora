#+build js

package workbench

import px "pixora:src"
import web "pixora:web"

@(private)
workbench: Workbench

@(private)
announced: string

main :: proc() {
	web.init()

	if !init(&workbench, web.sound_output()) { web.set_status("Could not start Workbench.", visible = true) }
}

@(export)
step :: proc(seconds: f64) -> bool {
	if web.run(&workbench.app, seconds) {
		if announced != workbench.sound_status {
			announced = workbench.sound_status
			web.set_status(announced)
		}

		return true
	}

	close()

	return false
}

@(export)
close :: proc() {
	px.app_destroy(&workbench.app)
	web.sound_close()
}
