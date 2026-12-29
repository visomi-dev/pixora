package harbor

import "core:fmt"
import px "pixora:src"

Action :: enum {None, Pause, Resume, Restart, Play_Again}
Button_State :: enum {Idle, Hover, Pressed}

Button_Bounds :: struct {
	x, y, width, height: f32,
}

Button :: struct {
	using bounds: Button_Bounds,
	primary: bool,
	visual: px.Signal(Button_State),
}

Diamond :: struct {
	index: int,
	lives: px.Signal(int),
}

label :: proc(p: ^Patrol, parent: ^px.Object, value: string, x, y, size: f32, color: px.Color, align: px.Text_Align = .Left, body := false) -> ^px.Object {
	obj := px.object_add(parent, .Text)
	obj.x, obj.y = x, y
	obj.text = {
		value = value,
		font = &p.body_font if body else &p.display_font,
		fallback = &p.display_font if body else &p.body_font,
		size = size, color = color, align = align, line_height = size * 1.37,
		spacing = 1.15 if !body && size < 17 else 0,
		anchor = {f32(int(align)) / 2, 0},
	}
	return obj
}

add_button :: proc(p: ^Patrol, parent: ^px.Object, action: Action, caption: string, x, y, width, height: f32, primary := false) {
	obj := px.object_add(parent, .Graphics)
	obj.x, obj.y = x, y
	button := &p.buttons[action]
	button^ = {{x, y, width, height}, primary, px.signal(obj.scope, Button_State.Idle)}
	px.draw(obj, button, draw_button)
	color: px.Color = 0x091e24 if primary else INK
	text := label(p, obj, caption, width / 2, height / 2, 11 if height < 48 else 15, color, .Center)
	text.text.anchor.y = 0.5
}

draw_button :: proc(b: ^Button, g: ^px.Graphics) {
	secondary := [Button_State]px.Color{.Idle = PANEL, .Hover = 0x244957, .Pressed = 0x183b4b}
	primary := [Button_State]px.Color{.Idle = MINT, .Hover = 0xbaf7e8, .Pressed = 0x69ceb8}
	state := px.get(b.visual)
	px.round_rect(g, 0, 0, b.width, b.height, 9)
	px.fill(g, primary[state] if b.primary else secondary[state])
	px.stroke(g, MINT if b.primary else LINE, 1.25)
}

build_hud :: proc(p: ^Patrol) {
	hud := px.object_add(p.root)
	p.hud = hud
	label(p, hud, "SCORE", 19, 17, 10, MUTED)
	p.score_label = label(p, hud, "", 19, 35, 20, INK)
	px.effect(p.score_label.scope, p, proc(p: ^Patrol) {
		p.score_label.text.value = fmt.bprintf(p.score_buffer[:], "%04d", px.get(p.game.score))
	})
	p.wave_label = label(p, hud, "", WIDTH / 2, 19, 11, MINT, .Center)
	px.effect(p.wave_label.scope, p, proc(p: ^Patrol) {
		p.wave_label.text.value = fmt.bprintf(p.wave_buffer[:], "WAVE  %d / %d", px.get(p.game.wave) + 1, len(WAVES))
	})
	for i in 0 ..< STARTING_LIVES {
		p.diamonds[i] = {i, p.game.lives}
		obj := px.object_add(hud, .Graphics)
		obj.x, obj.y = f32(WIDTH / 2 - 30 + 23 * i), 41
		px.draw(obj, &p.diamonds[i], proc(d: ^Diamond, g: ^px.Graphics) {
			px.poly(g, {{7, 0}, {14, 7}, {7, 14}, {0, 7}})
			px.fill(g, MINT if d.index < px.get(d.lives) else 0x182f3f)
			px.stroke(g, MINT)
		})
	}
	add_button(p, hud, .Pause, "Pause", WIDTH - 19 - 102, 15, 102, 46)
	label(p, hud, "TIDE LINE", WIDTH - 19, BREACH_Y + 5, 9, AMBER, .Right)
	notice := label(p, hud, "", WIDTH / 2, 126, 19, INK, .Center)
	notice.text.stroke_color = 0x0b1e2d
	notice.text.stroke_width = 4
	px.bind(notice, &notice.text.value, p.notice)
	px.bind(notice, &notice.alpha, p.wave_alpha)
	p.keyboard_hint = label(p, hud, "A / D   STEER     ·     SPACE   FIRE     ·     ESC   PAUSE", WIDTH / 2, HEIGHT - 45, 11, MUTED, .Center)
	p.keyboard_hint.text.anchor.y = 1
	build_touch_hud(p)
}

build_touch_hud :: proc(p: ^Patrol) {
	controls := px.object_add(p.hud)
	p.touch_hud = controls
	p.touch_hud.visible = p.controls.touch
	p.keyboard_hint.visible = !p.controls.touch
	stick := px.object_add(controls, .Graphics)
	p.stick_knob = px.object_add(controls, .Graphics)
	fire := px.object_add(controls, .Graphics)
	fire_pressed := px.signal(fire.scope, false)
	p.controls.fire_pressed = fire_pressed
	px.draw(stick, p, proc(p: ^Patrol, g: ^px.Graphics) {
		size := px.get(p.touch_size)
		draw_pad(g, 19 + size / 2, FOOTER_Y + 50, size / 2, 0x303e54)
	})
	px.draw(p.stick_knob, p, proc(p: ^Patrol, g: ^px.Graphics) {
		draw_pad(g, 0, 0, px.get(p.touch_size) * 0.2, 0xa4d5ff)
	})
	px.draw(fire, p, proc(p: ^Patrol, g: ^px.Graphics) {
		size := px.get(p.touch_size)
		color: px.Color = 0xffffff if px.get(p.controls.fire_pressed) else 0xb14e55
		draw_pad(g, WIDTH - 19 - size / 2, FOOTER_Y + 50, size / 2, color)
	})
	p.fire_label = label(p, controls, "FIRE", 0, FOOTER_Y + 50, p.controls.size * 0.22, 0xffffff, .Center, true)
	p.fire_label.text.font = &p.fire_font
	p.fire_label.text.anchor.y = 0.5
	px.effect(p.fire_label.scope, p, proc(p: ^Patrol) {
		size := px.get(p.touch_size)
		p.fire_label.x = WIDTH - 19 - size / 2
		p.fire_label.text.size = size * 0.22
		p.fire_label.text.line_height = size * 0.22 * 1.37
		p.fire_label.text.color = 0xb14e55 if px.get(p.controls.fire_pressed) else 0xffffff
	})
	hint := label(p, controls, "STICK TO STEER\nHOLD FIRE TO SHOOT", WIDTH / 2, HEIGHT - 38, 10, MUTED, .Center)
	hint.text.anchor.y = 1
	place_knob(p)
}

draw_pad :: proc(g: ^px.Graphics, x, y, radius: f32, color: px.Color) {
	px.circle(g, x, y, radius)
	px.fill(g, color, 0.85)
	px.stroke(g, 0x8894a6, 2)
}

build_card :: proc(p: ^Patrol) {
	p.card = px.object_add(p.root)
	px.draw(px.object_add(p.card, .Graphics), rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {
		px.rect(g, 0, 0, WIDTH, HEIGHT)
		px.fill(g, 0x060e17, 0.76)
	})
	panel := px.object_add(p.card, .Graphics)
	panel.x = 32
	if p.screen == .Pause {
		panel.y = 229
		px.draw(panel, rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {draw_card(g, 282)})
		label(p, p.card, "Patrol paused", WIDTH / 2, 271, 27, INK, .Center)
		label(p, p.card, "The harbor can wait.", WIDTH / 2, 320, 16, MUTED, .Center, true)
		add_button(p, p.card, .Resume, "Resume patrol", 67, 373, 286, 52, true)
		add_button(p, p.card, .Restart, "Restart patrol", 67, 441, 286, 52)
	} else {
		panel.y = 267
		px.draw(panel, rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {draw_card(g, 206)})
		won := px.get(p.game.outcome) == .Victory
		label(p, p.card, "Harbor secured" if won else "Lights out", WIDTH / 2, 295, 27, MINT if won else AMBER, .Center)
		score := fmt.bprintf(p.result_buffer[:], "SCORE  %04d", px.get(p.game.score))
		label(p, p.card, score, WIDTH / 2, 350, 15, INK, .Center)
		add_button(p, p.card, .Play_Again, "Play again", 67, 397, 286, 52, true)
	}
}

draw_card :: proc(g: ^px.Graphics, height: f32) {
	px.round_rect(g, 0, 0, 356, height, 18)
	px.fill(g, PANEL)
	px.stroke(g, LINE)
}
