package harbor

import "core:math"

import px "pixora:src"

NO_POINTER :: -1

Key :: px.Key_Code
Pointer_Phase :: px.Pointer_Phase
Pointer_Device :: px.Pointer_Device

Flight_Key :: enum {
	Left  = int(Key.Left),
	Right = int(Key.Right),
	A     = int(Key.A),
	D     = int(Key.D),
	Space = int(Key.Space),
}

Press :: struct {
	id: i32,
	action: Action,
}

Controls :: struct {
	keys: bit_set[Flight_Key;u128],
	shot_requested, touch: bool,
	stick, pilot: i32,
	stick_direction: [2]f64,
	pilot_target: f64,
	presses: [dynamic]Press,
	hover: Action,
	size: f32,
}

reset_controls :: proc(app: ^App) {
	c := &app.controls

	c.keys = {}
	c.shot_requested = false
	c.stick, c.pilot = NO_POINTER, NO_POINTER
	c.stick_direction = {}
	c.hover = .None
	clear(&c.presses)

	if app.play.hud.touch.root != nil {
		px.set(app.play.store.fire_pressed, false)
		place_knob(app.play.hud.touch.stick_knob, c)
	}

	update_buttons(&app.scene, c)
}

flight_input :: proc(c: ^Controls, fire_pressed: px.Signal(bool)) -> Flight_Input {
	right := .Right in c.keys || .D in c.keys
	left := .Left in c.keys || .A in c.keys
	keys := int(right) - int(left)
	input := Flight_Input {
		axis = c.stick_direction.x if keys == 0 else f64(keys),
		fire = c.shot_requested || .Space in c.keys || px.get(fire_pressed) || c.pilot != NO_POINTER,
	}

	if c.pilot != NO_POINTER { input.target = c.pilot_target }

	return input
}

app_key :: proc(app: ^App, key: Key, down, repeat: bool) {
	if !down {
		#partial switch key {
		case .Left, .Right, .A, .D, .Space:
			app.controls.keys -= {Flight_Key(key)}
		}

		return
	}

	if repeat { return }

	if app_screen(app) == .Play {
		play_key(app, key)

		return
	}

	navigation_key(app, key)
}

play_key :: proc(app: ^App, key: Key) {
	#partial switch key {
	case .Escape, .P:
		patrol_pause(app)
	case .Left, .Right, .A, .D, .Space:
		app.controls.keys += {Flight_Key(key)}

		if key == .Space { app.controls.shot_requested = true }
	}
}

navigation_key :: proc(app: ^App, key: Key) {
	screen := app_screen(app)

	#partial switch screen {
	case .Menu, .Game_Over:
		if key == .Enter {
			patrol_start(app)

			return
		}

		if screen == .Menu && key == .I { open_instructions(app) }

		if screen == .Game_Over && key == .Escape { open_menu(app) }
	case .Instructions, .Victory:
		if key == .Enter || key == .Escape { open_menu(app) }
	case .Pause:
		if key == .Enter || key == .Escape || key == .P { patrol_resume(app) }
	}
}

app_touch_size :: proc(app: ^App, css_scale: f32) {
	size := clamp(math.ceil(44 / max(0.01, css_scale)), 72, 84)

	if size == app.controls.size { return }

	app.controls.size = size

	if app.play.hud.touch.root == nil { return }

	px.set(app.play.store.touch_size, size)
	place_knob(app.play.hud.touch.stick_knob, &app.controls)
}

button_available :: proc(scene: ^Scene, screen: Screen, action: Action) -> bool {
	return scene.buttons[action].width > 0 && (screen != .Pause || action != .Pause)
}

activate_button :: proc(app: ^App, action: Action) {
	if !button_available(&app.scene, app_screen(app), action) { return }

	switch action {
	case .Start, .Retry, .Play_Again:
		patrol_start(app)
	case .Instructions:
		open_instructions(app)
	case .Pause:
		patrol_pause(app)
	case .Resume:
		patrol_resume(app)
	case .Return_To_Menu, .Back_To_Menu:
		open_menu(app)
	case .None:
	}
}

button_at :: proc(scene: ^Scene, screen: Screen, x, y: f64) -> Action {
	for action in Action {
		if !button_available(scene, screen, action) { continue }

		b := &scene.buttons[action]

		if x >= f64(b.x) && x <= f64(b.x + b.width) && y >= f64(b.y) && y <= f64(b.y + b.height) { return action }
	}

	return .None
}

update_buttons :: proc(scene: ^Scene, controls: ^Controls) {
	for action in Action {
		b := &scene.buttons[action]

		if b.width == 0 { continue }

		value: Button_State = .Hover if controls.hover == action else .Idle

		for press in controls.presses {
			if press.action == action {
				value = .Pressed
				break
			}
		}
		px.set(b.visual, value)
	}
}

place_knob :: proc(knob: ^px.Object, controls: ^Controls) {
	size := controls.size

	knob.x = 19 + size / 2 + f32(controls.stick_direction.x) * size * 0.3
	knob.y = FOOTER_Y + 50 + f32(controls.stick_direction.y) * size * 0.3
}

move_stick :: proc(controls: ^Controls, knob: ^px.Object, x, y: f64) {
	size := f64(controls.size)
	dx, dy := x - 19 - size / 2, y - (FOOTER_Y + 50)
	length := math.sqrt(dx * dx + dy * dy)
	radius := size * 0.3

	controls.stick_direction = {}

	if length > radius * 0.3 {
		controls.stick_direction = [2]f64{dx, dy} / max(length, radius)
	}

	place_knob(knob, controls)
}

Pointer_Input :: struct {
	phase: Pointer_Phase,
	id: i32,
	x, y: f64,
	device: Pointer_Device,
}

app_pointer :: proc(app: ^App, input: Pointer_Input) -> bool {
	c := &app.controls

	if input.device == .Touch && !c.touch {
		c.touch = true

		if app.play.hud.touch.root != nil {
			app.play.hud.touch.root.visible = true
			app.play.hud.keyboard_hint.visible = false
		}
	}

	action := button_at(&app.scene, app_screen(app), input.x, input.y)

	if input.device == .Mouse {
		c.hover = .None if input.phase == .Cancel || input.phase == .Leave else action
	}

	switch input.phase {
	case .Down:
		pointer_down(app, input, action)
	case .Move:
		if c.stick == input.id { move_stick(c, app.play.hud.touch.stick_knob, input.x, input.y) }

		if c.pilot == input.id { c.pilot_target = input.x }
	case .Up, .Cancel:
		pointer_release(app, input, action)
	case .Leave:
	}

	update_buttons(&app.scene, c)

	return c.hover != .None
}

pointer_down :: proc(app: ^App, input: Pointer_Input, action: Action) {
	c := &app.controls

	if action != .None {
		append(&c.presses, Press{input.id, action})

		return
	}

	if app_screen(app) != .Play || !c.touch { return }

	x, y := input.x, input.y
	size := f64(c.size)
	dy := y - (FOOTER_Y + 50)

	if circles_touch(x - (WIDTH - 19 - size / 2), dy, size / 2) {
		append(&c.presses, Press{input.id, .None})
		px.set(app.play.store.fire_pressed, true)
	} else if c.stick == NO_POINTER && circles_touch(x - (19 + size / 2), dy, size / 2) {
		c.stick = input.id
		move_stick(c, app.play.hud.touch.stick_knob, x, y)
	} else if c.pilot == NO_POINTER && 0 <= x && x <= WIDTH && 105 <= y && y <= 638 {
		c.pilot, c.pilot_target = input.id, x
	}
}

pointer_release :: proc(app: ^App, input: Pointer_Input, action: Action) {
	c := &app.controls

	if c.stick == input.id {
		c.stick = NO_POINTER
		c.stick_direction = {}
		place_knob(app.play.hud.touch.stick_knob, c)
	}

	if c.pilot == input.id { c.pilot = NO_POINTER }

	for press, i in c.presses {
		if press.id != input.id { continue }

		ordered_remove(&c.presses, i)

		if press.action == .None {
			px.set(app.play.store.fire_pressed, has_fire_press(c.presses[:]))
		} else if input.phase == .Up && press.action == action {
			activate_button(app, action)
		}

		break
	}
}

has_fire_press :: proc(presses: []Press) -> bool {
	for press in presses {
		if press.action == .None { return true }
	}

	return false
}
