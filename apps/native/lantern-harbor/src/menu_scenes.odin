package harbor

import "core:fmt"
import px "pixora:src"

open_menu :: proc(p: ^Patrol) {
	open_screen(p, .Menu)
	px.draw(px.object_add(p.root, .Graphics), rawptr(nil), draw_menu_art)
	ship := px.object_add(p.root, .Graphics)
	ship.x, ship.scale = 210, 1.55
	y := px.signal(p.session, f32(335))
	px.bind(ship, &ship.y, y)
	px.draw(ship, rawptr(nil), draw_ship)
	px.tween(&p.tweens, p.session, y, {
		{to = 322, duration_ms = 550, easing = .Ease_Out},
		{to = 333, duration_ms = 600, easing = .Ease_In_Out},
	})

	label(p, p.root, "A PIXORA GAME", 210, 83, 11, MINT, .Center)
	label(p, p.root, "Lantern Harbor", 210, 110, 34, INK, .Center)
	label(p, p.root, "Keep the glass above the tide line.", 210, 169, 17, MUTED, .Center, true)
	px.draw(px.object_add(p.root, .Graphics), rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {
		draw_panel(g, 26, 455, 368, 212, 17, 0x0a1b29, 0.94)
	})
	add_button(p, p.root, .Start, "Start patrol", 50, 473, 320, 52, true)
	add_button(p, p.root, .Instructions, "How to play", 50, 540, 320, 52)
	best := fmt.bprintf(p.best_buffer[:], "BEST  %04d", p.best_score)
	label(p, p.root, best, 210, 622, 12, AMBER, .Center)
}

draw_menu_art :: proc(_: rawptr, g: ^px.Graphics) {
	px.vertical_gradient_rect(g, 0, 0, WIDTH, 255, {
		{0, 0x081320, 0.38},
		{0.6, 0x081320, 0.38},
		{0.69, 0x081320, 0.33},
		{0.8, 0x081320, 0.19},
		{0.91, 0x081320, 0.04},
		{0.98, 0x081320, 0},
		{1, 0x081320, 0},
	})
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

open_instructions :: proc(p: ^Patrol) {
	open_screen(p, .Instructions)
	px.draw(px.object_add(p.root, .Graphics), rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {
		draw_panel(g, 23, 54, 374, 632, 18, 0x0d2231)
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
	})
	label(p, p.root, "How to play", 210, 87, 30, INK, .Center)
	label(p, p.root, "Protect the harbor through three waves.", 210, 147, 16, MUTED, .Center, true)

	lantern := px.object_add(p.root, .Graphics)
	lantern.x, lantern.y = 70, 227
	px.draw(lantern, rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {draw_glass(.Lantern, g)})
	label(p, p.root, "Any glass that crosses the tide line\ncosts a life. Shoot it first.", 109, 206, 15, INK, .Left, true)
	splitter := px.object_add(p.root, .Graphics)
	splitter.x, splitter.y = 70, 288
	px.draw(splitter, rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {draw_glass(.Splitter, g)})
	label(p, p.root, "Pink glass splits into two shards. Clear\nboth before they drift past.", 109, 267, 15, INK, .Left, true)
	ember := px.object_add(p.root, .Graphics)
	ember.x, ember.y = 70, 349
	px.draw(ember, rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {draw_glass(.Ember, g)})
	label(p, p.root, "Amber glass drops sparks. Dodge\nthem or shoot them down.", 109, 328, 15, INK, .Left, true)

	label(p, p.root, "KEYBOARD", 49, 425, 11, MINT)
	label(p, p.root, "or A / D to steer. Space to fire.", 84, 445, 15, INK, .Left, true)
	label(p, p.root, "Esc or P to pause.", 49, 466, 15, INK, .Left, true)
	label(p, p.root, "TOUCH", 49, 501, 11, MINT)
	label(p, p.root, "Use the stick and hold FIRE to shoot,\nor drag in the water to steer and fire.", 49, 521, 15, INK, .Left, true)
	add_button(p, p.root, .Back_To_Menu, "Back to menu", 50, 601, 320, 52, true)
}

build_pause :: proc(p: ^Patrol) {
	p.card = px.object_add(p.root)
	px.draw(px.object_add(p.card, .Graphics), rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {
		px.rect(g, 0, 0, WIDTH, HEIGHT)
		px.fill(g, 0x060e17, 0.76)
		draw_panel(g, 32, 229, 356, 282, 18, PANEL)
	})
	label(p, p.card, "Patrol paused", 210, 271, 27, INK, .Center)
	label(p, p.card, "The harbor can wait.", 210, 320, 16, MUTED, .Center, true)
	add_button(p, p.card, .Resume, "Resume patrol", 67, 373, 286, 52, true)
	add_button(p, p.card, .Return_To_Menu, "Return to menu", 67, 441, 286, 52)
}

open_debrief :: proc(p: ^Patrol, won: bool, score, wave: int) {
	open_screen(p, .Victory if won else .Game_Over)
	color: px.Color = MINT if won else AMBER
	px.draw(px.object_add(p.root, .Graphics), rawptr(nil), proc(_: rawptr, g: ^px.Graphics) {
		draw_panel(g, 26, 102, 368, 536, 18, 0x0b1e2d, 0.96)
		px.rect(g, 55, 357, 310, 1)
		px.rect(g, 55, 427, 310, 1)
		px.fill(g, LINE)
	})
	label(p, p.root, "PATROL COMPLETE" if won else "PATROL ENDED", 210, 141, 11, color, .Center)
	icon := px.object_add(p.root, .Graphics)
	icon.x, icon.y, icon.scale = 210, 204, 1.15
	px.draw(icon, rawptr(nil), draw_ship if won else proc(_: rawptr, g: ^px.Graphics) {draw_glass(.Ember, g)})
	label(p, p.root, "Harbor secured" if won else "Lights out", 210, 249, 30, INK, .Center)
	message := "All three waves are behind you." if won else fmt.bprintf(p.result_buffer[:], "Your patrol ended in wave %d.", wave)
	label(p, p.root, message, 210, 300, 16, MUTED, .Center, true)

	label(p, p.root, "SCORE", 62, 375, 10, MUTED)
	label(p, p.root, fmt.bprintf(p.score_buffer[:], "%d", score), 62, 393, 18, INK)
	label(p, p.root, "BEST", 358, 375, 10, MUTED, .Right)
	label(p, p.root, fmt.bprintf(p.best_buffer[:], "%d", p.best_score), 358, 393, 18, color, .Right)
	if won {
		add_button(p, p.root, .Back_To_Menu, "Back to menu", 50, 462, 320, 52, true)
		add_button(p, p.root, .Play_Again, "Play again", 50, 529, 320, 52)
	} else {
		add_button(p, p.root, .Retry, "Retry patrol", 50, 462, 320, 52, true)
		add_button(p, p.root, .Back_To_Menu, "Back to menu", 50, 529, 320, 52)
	}
}

draw_panel :: proc(g: ^px.Graphics, x, y, width, height, radius: f32, color: px.Color, alpha: f32 = 1) {
	px.round_rect(g, x, y, width, height, radius)
	px.fill(g, color, alpha)
	px.stroke(g, LINE)
}
