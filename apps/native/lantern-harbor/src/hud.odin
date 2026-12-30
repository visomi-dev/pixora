package harbor

import "core:fmt"

import px "pixora:src"

Play_Hud :: struct {
	score, wave: Hud_Number,
	diamonds: [STARTING_LIVES]Diamond,
	keyboard_hint: ^px.Object,
	touch: Touch_Hud,
}

Hud_Number :: struct {
	label: ^px.Object,
	value: px.Signal(int),
	buffer: [32]byte,
}

Diamond :: struct {
	index: int,
	lives: px.Signal(int),
}

Touch_Hud :: struct {
	root, stick_knob, fire_label: ^px.Object,
	store: ^Play_Store,
}

build_hud :: proc(view: ^Play_Hud, scene: ^Scene, game: ^Game_Store, play: ^Play_Store, controls: ^Controls) {
	hud := px.object_add(scene.root)
	fonts := scene.fonts

	label(fonts, hud, "SCORE", {position = {19, 17}, size = 10, color = MUTED})
	view.score.label = label(fonts, hud, "", {position = {19, 35}, size = 20, color = INK})
	view.score.value = game.score
	px.effect(view.score.label.scope, &view.score, proc(n: ^Hud_Number) {
		n.label.text.value = fmt.bprintf(n.buffer[:], "%04d", px.get(n.value))
	})
	view.wave.label = label(fonts, hud, "", {position = {WIDTH / 2, 19}, size = 11, color = MINT, align = .Center})
	view.wave.value = game.wave
	px.effect(view.wave.label.scope, &view.wave, proc(n: ^Hud_Number) {
		n.label.text.value = fmt.bprintf(n.buffer[:], "WAVE  %d / %d", px.get(n.value) + 1, len(waves))
	})
	for i in 0 ..< STARTING_LIVES {
		view.diamonds[i] = {i, game.lives}
		obj := px.object_add(hud, .Graphics)

		obj.x, obj.y = f32(WIDTH / 2 - 30 + 23 * i), 41
		px.draw(obj, &view.diamonds[i], proc(d: ^Diamond, g: ^px.Graphics) {
			px.poly(g, {{7, 0}, {14, 7}, {7, 14}, {0, 7}})
			px.fill(g, MINT if d.index < px.get(d.lives) else 0x182f3f)
			px.stroke(g, MINT)
		})
	}
	add_button(scene, hud, .Pause, {caption = "Pause", bounds = {WIDTH - 19 - 102, 15, 102, 46}})
	label(fonts, hud, "TIDE LINE", {position = {WIDTH - 19, BREACH_Y + 5}, size = 9, color = AMBER, align = .Right})
	notice := label(fonts, hud, "", {position = {WIDTH / 2, 126}, size = 19, color = INK, align = .Center})

	notice.text.stroke_color = 0x0b1e2d
	notice.text.stroke_width = 4
	px.bind(notice, &notice.text.value, play.notice)
	px.bind(notice, &notice.alpha, play.wave_alpha)
	view.keyboard_hint = label(
		fonts,
		hud,
		"A / D   STEER     ·     SPACE   FIRE     ·     ESC   PAUSE",
		{position = {WIDTH / 2, HEIGHT - 45}, size = 11, color = MUTED, align = .Center},
	)
	view.keyboard_hint.text.anchor.y = 1
	view.keyboard_hint.visible = !controls.touch
	build_touch_hud(&view.touch, hud, fonts, play, controls)
}

build_touch_hud :: proc(touch: ^Touch_Hud, hud: ^px.Object, fonts: ^Fonts, play: ^Play_Store, controls: ^Controls) {
	root := px.object_add(hud)
	stick := px.object_add(root, .Graphics)
	knob := px.object_add(root, .Graphics)
	fire := px.object_add(root, .Graphics)

	root.visible = controls.touch
	touch^ = {
		root = root,
		stick_knob = knob,
		store = play,
	}
	px.draw(stick, play, proc(p: ^Play_Store, g: ^px.Graphics) {
		size := px.get(p.touch_size)

		draw_pad(g, 19 + size / 2, FOOTER_Y + 50, size / 2, 0x303e54)
	})
	px.draw(knob, play, proc(p: ^Play_Store, g: ^px.Graphics) {
		draw_pad(g, 0, 0, px.get(p.touch_size) * 0.2, 0xa4d5ff)
	})
	px.draw(fire, play, proc(p: ^Play_Store, g: ^px.Graphics) {
		size := px.get(p.touch_size)
		color: px.Color = 0xffffff if px.get(p.fire_pressed) else 0xb14e55

		draw_pad(g, WIDTH - 19 - size / 2, FOOTER_Y + 50, size / 2, color)
	})
	touch.fire_label = label(
		fonts,
		root,
		"FIRE",
		{position = {0, FOOTER_Y + 50}, size = controls.size * 0.22, color = 0xffffff, align = .Center, body = true},
	)
	touch.fire_label.text.font = &fonts.fire
	touch.fire_label.text.anchor.y = 0.5
	px.effect(touch.fire_label.scope, touch, proc(t: ^Touch_Hud) {
		size := px.get(t.store.touch_size)

		t.fire_label.x = WIDTH - 19 - size / 2
		t.fire_label.text.size = size * 0.22
		t.fire_label.text.line_height = size * 0.22 * 1.37
		t.fire_label.text.color = 0xb14e55 if px.get(t.store.fire_pressed) else 0xffffff
	})
	hint := label(
		fonts,
		root,
		"STICK TO STEER\nHOLD FIRE TO SHOOT",
		{position = {WIDTH / 2, HEIGHT - 38}, size = 10, color = MUTED, align = .Center},
	)

	hint.text.anchor.y = 1
	place_knob(knob, controls)
}

draw_pad :: proc(g: ^px.Graphics, x, y, radius: f32, color: px.Color) {
	px.circle(g, x, y, radius)
	px.fill(g, color, 0.85)
	px.stroke(g, 0x8894a6, 2)
}
