package harbor

import "core:math"
import px "pixora:src"

NO_POINTER :: -1

Key :: enum {Left, Right, A, D, Space, Escape, P, Enter, I}
Pointer_Phase :: enum {Down, Move, Up, Cancel, Leave}

Press :: struct {
	id: i32,
	action: Action,
}

Controls :: struct {
	keys: bit_set[Key],
	shot_requested, touch: bool,
	stick, pilot: i32,
	stick_direction: [2]f64,
	pilot_target: f64,
	presses: [dynamic]Press,
	hover: Action,
	size: f32,
	fire_pressed: px.Signal(bool),
}

reset_controls :: proc(p: ^Patrol) {
	c := &p.controls
	c.keys = {}
	c.shot_requested = false
	c.stick, c.pilot = NO_POINTER, NO_POINTER
	c.stick_direction = {}
	c.hover = .None
	clear(&c.presses)
	if p.touch_hud != nil {
		px.set(c.fire_pressed, false)
		place_knob(p)
	}
	update_buttons(p)
}

flight_input :: proc(c: ^Controls) -> Flight_Input {
	right := .Right in c.keys || .D in c.keys
	left := .Left in c.keys || .A in c.keys
	keys := int(right) - int(left)
	input := Flight_Input{
		axis = f64(keys) if keys != 0 else c.stick_direction.x,
		fire = c.shot_requested || .Space in c.keys || px.get(c.fire_pressed) || c.pilot != NO_POINTER,
	}
	if c.pilot != NO_POINTER {input.target = c.pilot_target}
	return input
}

patrol_key :: proc(p: ^Patrol, key: Key, down, repeat: bool) {
	if !down {
		p.controls.keys -= {key}
		return
	}
	if repeat {return}
	switch p.screen {
	case .Menu:
		if key == .Enter {patrol_start(p)}
		if key == .I {open_instructions(p)}
	case .Instructions, .Victory:
		if key == .Enter || key == .Escape {open_menu(p)}
	case .Play:
		#partial switch key {
		case .Escape, .P: patrol_pause(p)
		case .Left, .Right, .A, .D, .Space:
			p.controls.keys += {key}
			if key == .Space {p.controls.shot_requested = true}
		}
	case .Pause:
		if key == .Enter || key == .Escape || key == .P {patrol_resume(p)}
	case .Game_Over:
		if key == .Enter {patrol_start(p)}
		if key == .Escape {open_menu(p)}
	}
}

patrol_touch_size :: proc(p: ^Patrol, css_scale: f32) {
	size := clamp(math.ceil(44 / max(0.01, css_scale)), 72, 84)
	if size == p.controls.size {return}
	p.controls.size = size
	if p.touch_hud != nil {
		px.set(p.touch_size, size)
		place_knob(p)
	}
}

button_available :: proc(p: ^Patrol, action: Action) -> bool {
	return p.buttons[action].width > 0 && !(p.screen == .Pause && action == .Pause)
}

activate_button :: proc(p: ^Patrol, action: Action) {
	if !button_available(p, action) {return}
	switch action {
	case .Start, .Retry, .Play_Again: patrol_start(p)
	case .Instructions: open_instructions(p)
	case .Pause: patrol_pause(p)
	case .Resume: patrol_resume(p)
	case .Return_To_Menu, .Back_To_Menu: open_menu(p)
	case .None:
	}
}

button_at :: proc(p: ^Patrol, x, y: f64) -> Action {
	for action in Action {
		if !button_available(p, action) {continue}
		b := &p.buttons[action]
		if x >= f64(b.x) && x <= f64(b.x + b.width) &&
		   y >= f64(b.y) && y <= f64(b.y + b.height) {return action}
	}
	return .None
}

update_buttons :: proc(p: ^Patrol) {
	for action in Action {
		b := &p.buttons[action]
		if b.width == 0 {continue}
		value: Button_State = .Hover if p.controls.hover == action else .Idle
		for press in p.controls.presses {
			if press.action == action {
				value = .Pressed
				break
			}
		}
		px.set(b.visual, value)
	}
}

place_knob :: proc(p: ^Patrol) {
	size := p.controls.size
	p.stick_knob.x = 19 + size / 2 + f32(p.controls.stick_direction.x) * size * 0.3
	p.stick_knob.y = FOOTER_Y + 50 + f32(p.controls.stick_direction.y) * size * 0.3
}

move_stick :: proc(p: ^Patrol, x, y: f64) {
	size := f64(p.controls.size)
	dx, dy := x - 19 - size / 2, y - (FOOTER_Y + 50)
	length := math.sqrt(dx * dx + dy * dy)
	radius := size * 0.3
	p.controls.stick_direction = {}
	if length > radius * 0.3 {
		p.controls.stick_direction = [2]f64{dx, dy} / max(length, radius)
	}
	place_knob(p)
}

patrol_pointer :: proc(p: ^Patrol, phase: Pointer_Phase, id: i32, x, y: f64, mouse, touch: bool) -> bool {
	c := &p.controls
	if touch && !c.touch {
		c.touch = true
		if p.touch_hud != nil {
			p.touch_hud.visible = true
			p.keyboard_hint.visible = false
		}
	}
	action := button_at(p, x, y)
	if mouse {
		c.hover = .None if phase == .Cancel || phase == .Leave else action
	}
	switch phase {
	case .Down:
		if action != .None {
			append(&c.presses, Press{id, action})
		} else if p.screen == .Play && c.touch {
			size := f64(c.size)
			dy := y - (FOOTER_Y + 50)
			if circles_touch(x - (WIDTH - 19 - size / 2), dy, size / 2) {
				append(&c.presses, Press{id, .None})
				px.set(c.fire_pressed, true)
			} else if c.stick == NO_POINTER && circles_touch(x - (19 + size / 2), dy, size / 2) {
				c.stick = id
				move_stick(p, x, y)
			} else if c.pilot == NO_POINTER && 0 <= x && x <= WIDTH && 105 <= y && y <= 638 {
				c.pilot, c.pilot_target = id, x
			}
		}
	case .Move:
		if c.stick == id {move_stick(p, x, y)}
		if c.pilot == id {c.pilot_target = x}
	case .Up, .Cancel:
		if c.stick == id {
			c.stick = NO_POINTER
			c.stick_direction = {}
			place_knob(p)
		}
		if c.pilot == id {c.pilot = NO_POINTER}
		for press, i in c.presses {
			if press.id != id {continue}
			ordered_remove(&c.presses, i)
			if press.action == .None {
				fire := false
				for remaining in c.presses {fire = fire || remaining.action == .None}
				px.set(c.fire_pressed, fire)
			} else if phase == .Up && press.action == action {
				activate_button(p, action)
			}
			break
		}
	case .Leave:
	}
	update_buttons(p)
	return c.hover != .None
}
