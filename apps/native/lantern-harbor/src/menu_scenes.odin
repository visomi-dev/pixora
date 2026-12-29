package harbor

import "core:fmt"

import px "pixora:src"

Menu_Scene :: struct {
	best_buffer: [32]byte,
}

Pause_Scene :: struct {
	card: ^px.Object,
}

Debrief_Scene :: struct {
	result: Patrol_Result,
	score_buffer, best_buffer: [32]byte,
	result_buffer: [48]byte,
}

Patrol_Result :: struct {
	won: bool,
	score, wave, best: int,
}

build_menu :: proc(menu: ^Menu_Scene, scene: ^Scene, best_score: int) {
	px.draw(px.object_add(scene.root, .Graphics), rawptr(nil), draw_menu_art)
	ship := px.object_add(scene.root, .Graphics)

	ship.x, ship.scale = 210, 1.55
	y := px.signal(scene.scope, f32(335))

	px.bind(ship, &ship.y, y)
	px.draw(ship, rawptr(nil), draw_ship)
	px.tween(
		&scene.tweens,
		scene.scope,
		y,
		{{to = 322, duration_ms = 550, easing = .Ease_Out}, {to = 333, duration_ms = 600, easing = .Ease_In_Out}},
	)

	label(scene.fonts, scene.root, "A PIXORA GAME", {position = {210, 83}, size = 11, color = MINT, align = .Center})
	label(scene.fonts, scene.root, "Lantern Harbor", {position = {210, 110}, size = 34, color = INK, align = .Center})
	label(
		scene.fonts,
		scene.root,
		"Keep the glass above the tide line.",
		{position = {210, 169}, size = 17, color = MUTED, align = .Center, body = true},
	)
	px.draw(px.object_add(scene.root, .Graphics), rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {
		draw_panel(g, {26, 455, 368, 212}, 17, 0x0a1b29, 0.94)
	})
	add_button(scene, scene.root, .Start, {caption = "Start patrol", bounds = {50, 473, 320, 52}, primary = true})
	add_button(scene, scene.root, .Instructions, {caption = "How to play", bounds = {50, 540, 320, 52}})
	best := fmt.bprintf(menu.best_buffer[:], "BEST  %04d", best_score)

	label(scene.fonts, scene.root, best, {position = {210, 622}, size = 12, color = AMBER, align = .Center})
}

draw_menu_art :: proc(_: rawptr, g: ^px.Graphics) {
	px.vertical_gradient_rect(
		g,
		{0, 0},
		{WIDTH, 255},
		{
			{0, 0x081320, 0.38},
			{0.6, 0x081320, 0.38},
			{0.69, 0x081320, 0.33},
			{0.8, 0x081320, 0.19},
			{0.91, 0x081320, 0.04},
			{0.98, 0x081320, 0},
			{1, 0x081320, 0},
		},
	)
	px.move_to(g, 42, 91)
	px.line_to(g, 126, 91)
	px.move_to(g, 294, 91)
	px.line_to(g, 378, 91)
	px.stroke(g, LINE)
	px.circle(g, 210, 335, 52)
	px.stroke(g, MINT, 1, 0.38)
	px.circle(g, 210, 335, 72)
	px.stroke(g, MINT, 1, 0.16)
	px.move_to(g, 129, 335)
	px.line_to(g, 169, 335)
	px.move_to(g, 251, 335)
	px.line_to(g, 291, 335)
	px.stroke(g, MINT, 1, 0.42)
}

build_instructions :: proc(scene: ^Scene) {
	px.draw(
		px.object_add(scene.root, .Graphics),
		rawptr(nil),
		proc(_: rawptr, g: ^px.Graphics) {
			draw_panel(g, {23, 54, 374, 632}, 18, 0x0d2231)
			px.rect(g, 49, 399, 322, 1)
			px.fill(g, LINE)
			// The bundled fonts omit the left and right arrow glyphs.
			px.move_to(g, 55, 453)
			px.line_to(g, 51, 457)
			px.line_to(g, 55, 461)
			px.move_to(g, 51, 457)
			px.line_to(g, 62, 457)
			px.move_to(g, 75, 453)
			px.line_to(g, 79, 457)
			px.line_to(g, 75, 461)
			px.move_to(g, 79, 457)
			px.line_to(g, 68, 457)
			px.stroke(g, INK, 1.1)
		},
	)
	label(scene.fonts, scene.root, "How to play", {position = {210, 87}, size = 30, color = INK, align = .Center})
	label(
		scene.fonts,
		scene.root,
		"Protect the harbor through three waves.",
		{position = {210, 147}, size = 16, color = MUTED, align = .Center, body = true},
	)

	lantern := px.object_add(scene.root, .Graphics)

	lantern.x, lantern.y = 70, 227
	px.draw(lantern, rawptr(nil), proc(_: rawptr, g: ^px.Graphics) { draw_glass(.Lantern, g) })
	label(
		scene.fonts,
		scene.root,
		"Any glass that crosses the tide line\ncosts a life. Shoot it first.",
		{position = {109, 206}, size = 15, color = INK, body = true},
	)
	splitter := px.object_add(scene.root, .Graphics)

	splitter.x, splitter.y = 70, 288
	px.draw(splitter, rawptr(nil), proc(_: rawptr, g: ^px.Graphics) { draw_glass(.Splitter, g) })
	label(
		scene.fonts,
		scene.root,
		"Pink glass splits into two shards. Clear\nboth before they drift past.",
		{position = {109, 267}, size = 15, color = INK, body = true},
	)
	ember := px.object_add(scene.root, .Graphics)

	ember.x, ember.y = 70, 349
	px.draw(ember, rawptr(nil), proc(_: rawptr, g: ^px.Graphics) { draw_glass(.Ember, g) })
	label(
		scene.fonts,
		scene.root,
		"Amber glass drops sparks. Dodge\nthem or shoot them down.",
		{position = {109, 328}, size = 15, color = INK, body = true},
	)

	label(scene.fonts, scene.root, "KEYBOARD", {position = {49, 425}, size = 11, color = MINT})
	label(
		scene.fonts,
		scene.root,
		"or A / D to steer. Space to fire.",
		{position = {84, 445}, size = 15, color = INK, body = true},
	)
	label(scene.fonts, scene.root, "Esc or P to pause.", {position = {49, 466}, size = 15, color = INK, body = true})
	label(scene.fonts, scene.root, "TOUCH", {position = {49, 501}, size = 11, color = MINT})
	label(
		scene.fonts,
		scene.root,
		"Use the stick and hold FIRE to shoot,\nor drag in the water to steer and fire.",
		{position = {49, 521}, size = 15, color = INK, body = true},
	)
	add_button(scene, scene.root, .Back_To_Menu, {caption = "Back to menu", bounds = {50, 601, 320, 52}, primary = true})
}

build_pause :: proc(pause: ^Pause_Scene, scene: ^Scene) {
	pause.card = px.object_add(scene.root)
	px.draw(px.object_add(pause.card, .Graphics), rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {
		px.rect(g, 0, 0, WIDTH, HEIGHT)
		px.fill(g, 0x060e17, 0.76)
		draw_panel(g, {32, 229, 356, 282}, 18, PANEL)
	})
	label(scene.fonts, pause.card, "Patrol paused", {position = {210, 271}, size = 27, color = INK, align = .Center})
	label(
		scene.fonts,
		pause.card,
		"The harbor can wait.",
		{position = {210, 320}, size = 16, color = MUTED, align = .Center, body = true},
	)
	add_button(scene, pause.card, .Resume, {caption = "Resume patrol", bounds = {67, 373, 286, 52}, primary = true})
	add_button(scene, pause.card, .Return_To_Menu, {caption = "Return to menu", bounds = {67, 441, 286, 52}})
}

build_debrief :: proc(debrief: ^Debrief_Scene, scene: ^Scene, result: Patrol_Result) {
	won := result.won
	color: px.Color = MINT if won else AMBER

	debrief.result = result
	px.draw(px.object_add(scene.root, .Graphics), rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {
		draw_panel(g, {26, 102, 368, 536}, 18, 0x0b1e2d, 0.96)
		px.rect(g, 55, 357, 310, 1)
		px.rect(g, 55, 427, 310, 1)
		px.fill(g, LINE)
	})
	label(
		scene.fonts,
		scene.root,
		"PATROL COMPLETE" if won else "PATROL ENDED",
		{position = {210, 141}, size = 11, color = color, align = .Center},
	)
	icon := px.object_add(scene.root, .Graphics)

	icon.x, icon.y, icon.scale = 210, 204, 1.15
	px.draw(icon, rawptr(nil), draw_ship if won else proc(_: rawptr, g: ^px.Graphics) { draw_glass(.Ember, g) })
	label(
		scene.fonts,
		scene.root,
		"Harbor secured" if won else "Lights out",
		{position = {210, 249}, size = 30, color = INK, align = .Center},
	)
	message :=
		"All three waves are behind you." if won else fmt.bprintf(debrief.result_buffer[:], "Your patrol ended in wave %d.", result.wave)

	label(
		scene.fonts,
		scene.root,
		message,
		{position = {210, 300}, size = 16, color = MUTED, align = .Center, body = true},
	)

	label(scene.fonts, scene.root, "SCORE", {position = {62, 375}, size = 10, color = MUTED})
	label(
		scene.fonts,
		scene.root,
		fmt.bprintf(debrief.score_buffer[:], "%d", result.score),
		{position = {62, 393}, size = 18, color = INK},
	)
	label(scene.fonts, scene.root, "BEST", {position = {358, 375}, size = 10, color = MUTED, align = .Right})
	label(
		scene.fonts,
		scene.root,
		fmt.bprintf(debrief.best_buffer[:], "%d", result.best),
		{position = {358, 393}, size = 18, color = color, align = .Right},
	)

	if won {
		add_button(
			scene,
			scene.root,
			.Back_To_Menu,
			{caption = "Back to menu", bounds = {50, 462, 320, 52}, primary = true},
		)
		add_button(scene, scene.root, .Play_Again, {caption = "Play again", bounds = {50, 529, 320, 52}})
	} else {
		add_button(scene, scene.root, .Retry, {caption = "Retry patrol", bounds = {50, 462, 320, 52}, primary = true})
		add_button(scene, scene.root, .Back_To_Menu, {caption = "Back to menu", bounds = {50, 529, 320, 52}})
	}
}

draw_panel :: proc(g: ^px.Graphics, bounds: Button_Bounds, radius: f32, color: px.Color, alpha: f32 = 1) {
	px.round_rect(g, bounds.x, bounds.y, bounds.width, bounds.height, radius)
	px.fill(g, color, alpha)
	px.stroke(g, LINE)
}
