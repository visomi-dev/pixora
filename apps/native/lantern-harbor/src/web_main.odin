#+build js

package harbor

import "core:fmt"

import px "pixora:src"
import web "pixora:web"

Web_Status :: struct {
	announced: bool,
	screen: Screen,
	wave: int,
}

view: Patrol_View
last_status: Web_Status
ready: bool

main :: proc() {
	web.init()

	if !patrol_display_init(&view) { return }

	error := patrol_view_init(&view, web.has_touch())

	if error != "" {
		web.set_status(error, visible = true)
		patrol_view_destroy(&view)

		return
	}

	ready = true
	px.app_on_tick(&view.display, &view, web_tick)
}

@(export)
step :: proc(seconds: f64) -> bool {
	if !ready { return false }

	if web.run(&view.display, seconds) { return true }

	harbor_destroy()

	return false
}

web_tick :: proc(view: ^Patrol_View, tick: px.App_Tick) {
	if tick.hidden { return }

	patrol_tick(view, tick)
	for action in Action {
		if action == .None { continue }

		button := &view.app.scene.buttons[action]

		bounds := px.Rect{{button.bounds.x, button.bounds.y}, {button.bounds.width, button.bounds.height}}

		web.set_button(
			int(action) - 1,
			&bounds if button_available(&view.app.scene, app_screen(&view.app), action) else nil,
		)
	}
	update_web_status(&view.app)

}

update_web_status :: proc(app: ^App) {
	status := Web_Status {
		announced = true,
		screen = app_screen(app),
	}

	if status.screen == .Play || status.screen == .Pause { status.wave = px.get(app.play.game.store.wave) + 1 }

	if status == last_status { return }

	last_status = status
	buffer: [256]byte
	message := web_status_text(app, status, buffer[:])

	web.set_status(message)
}

web_status_text :: proc(app: ^App, status: Web_Status, buffer: []byte) -> string {
	switch status.screen {
	case .Menu:
		return fmt.bprintf(buffer, "Lantern Harbor menu. Best score: %d.", px.get(app.store.best_score))
	case .Instructions:
		return(
			"How to play. Protect the harbor through three waves. Use Left and Right or A and D to steer, and Space to fire. On touch, use the stick and hold FIRE to shoot, or drag in the water to steer and fire." \
		)
	case .Play:
		hint := " Use the stick to steer. Hold FIRE to shoot." if app.controls.touch else ""

		return fmt.bprintf(buffer, "Wave %d of %d.%s", status.wave, len(waves), hint)
	case .Pause:
		return fmt.bprintf(buffer, "Patrol paused. Wave %d of %d.", status.wave, len(waves))
	case .Game_Over:
		result := app.debrief.result

		return fmt.bprintf(
			buffer,
			"Lights out. Your patrol ended in wave %d. Score: %d. Best: %d.",
			result.wave,
			result.score,
			result.best,
		)
	case .Victory:
	}
	result := app.debrief.result

	return fmt.bprintf(
		buffer,
		"Harbor secured. All three waves complete. Score: %d. Best: %d.",
		result.score,
		result.best,
	)
}

@(export)
harbor_pointer :: proc(phase: Pointer_Phase, id: i32, x, y: f64, device: Pointer_Device) -> bool {
	if !ready { return false }

	px.request_render(&view.display)

	return app_pointer(&view.app, {phase, id, x, y, device})
}

@(export)
harbor_key :: proc(key: Key, down, repeat: bool) {
	if !ready { return }

	app_key(&view.app, key, down, repeat)
	px.request_render(&view.display)
}

@(export)
harbor_blur :: proc() {
	if !ready { return }

	app_blur(&view.app)
	px.request_render(&view.display)
}

@(export)
harbor_activate :: proc(index: i32) {
	if !ready { return }

	activate_button(&view.app, Action(index + 1))
	px.request_render(&view.display)
}

@(export)
harbor_destroy :: proc() {
	if !ready { return }

	patrol_view_destroy(&view)
	ready = false
}
