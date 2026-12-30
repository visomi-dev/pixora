package harbor

import px "pixora:src"

INK :: 0xe9faf7
MINT :: 0x88ead2
MUTED :: 0xa9c8cb
AMBER :: 0xffc97e
PANEL :: 0x102635
LINE :: 0x3a6270
FOOTER_Y :: HEIGHT - 100

Flight_Art :: struct {
	scope: px.Scope,
	game: ^Game,
	ship_damage_alpha: px.Signal(f32),
	ship: px.Graphics,
	bodies: [Kind]px.Graphics,
	bursts: [dynamic]^Burst,
}

flight_art_init :: proc(art: ^Flight_Art, parent: ^px.Object, game: ^Game, ship_damage_alpha: px.Signal(f32)) {
	layer := px.object_add(parent, .Frame_Draw)

	art^ = {
		scope = layer.scope,
		game = game,
		ship_damage_alpha = ship_damage_alpha,
	}
	draw_ship(nil, &art.ship)
	for kind in Kind {
		draw_glass(kind, &art.bodies[kind])
	}
	px.on_destroy(art.scope, art, flight_art_destroy)
	px.frame_draw(layer, art, draw_flight)
}

flight_art_destroy :: proc(art: ^Flight_Art) {
	px.graphics_destroy(&art.ship)
	for &graphics in art.bodies { px.graphics_destroy(&graphics) }
	delete(art.bursts)
}

draw_flight :: proc(art: ^Flight_Art, draw: ^px.Frame_Draw) {
	px.frame_place_graphics(draw, &art.ship, {{f32(art.game.ship_x), SHIP_Y}, 1, px.get(art.ship_damage_alpha)})
	threats, pulses := art.game.threats[:], art.game.pulses[:]
	burst_index := 0

	// Merge the two simulation arrays and flashes in the old scene insertion order.
	for len(threats) > 0 || len(pulses) > 0 {
		body: Body

		if len(pulses) == 0 || (len(threats) > 0 && threats[0].draw_order < pulses[0].draw_order) {
			body, threats = threats[0], threats[1:]
		} else {
			body, pulses = pulses[0], pulses[1:]
		}

		for burst_index < len(art.bursts) && art.bursts[burst_index].before <= body.draw_order {
			px.frame_place_object(draw, art.bursts[burst_index].flash)
			burst_index += 1
		}
		px.frame_place_graphics(draw, &art.bodies[body.kind], {{f32(body.x), f32(body.y)}, 1, 1})
	}
	for burst in art.bursts[burst_index:] {
		px.frame_place_object(draw, burst.flash)
	}
}

draw_ship :: proc(_: rawptr, g: ^px.Graphics) {
	px.poly(g, {{-10, 8}, {-6, 22}, {0, 16}, {6, 22}, {10, 8}})
	px.fill(g, MINT, 0.36)
	px.poly(g, {{-23, 12}, {-18, 0}, {-9, -4}, {0, -22}, {9, -4}, {18, 0}, {23, 12}, {8, 9}, {0, 14}, {-8, 9}})
	px.fill(g, 0x194a57)
	px.stroke(g, MINT, 1.6)
	px.poly(g, {{0, -13}, {6, 1}, {0, 5}, {-6, 1}})
	px.fill(g, INK)
	px.move_to(g, -18, 6)
	px.line_to(g, -10, 4)
	px.move_to(g, 18, 6)
	px.line_to(g, 10, 4)
	px.stroke(g, MINT, 2)
	px.circle(g, 0, -22, 2)
	px.fill(g, INK)
}

draw_glass :: proc(kind: Kind, g: ^px.Graphics) {
	switch kind {
	case .Pulse:
		px.round_rect(g, -2, -9, 4, 18, 2)
		px.fill(g, MINT)
		px.round_rect(g, -1, -6, 2, 10, 1)
		px.fill(g, INK)

		return
	case .Spark:
		px.poly(g, {{0, -10}, {6, 1}, {0, 7}, {-6, 1}})
		px.fill(g, AMBER)
		px.circle(g, 0, 1, 2)
		px.fill(g, INK)

		return
	case .Shard:
		px.poly(g, {{0, -11}, {10, -3}, {5, 9}, {-7, 7}, {-10, -1}})
		px.fill(g, 0x493354)
		px.stroke(g, 0xf3a9e0, 1.5)

		return
	case .Lantern, .Splitter, .Ember:
	}
	glass: px.Color = 0xf3a9e0 if kind == .Splitter else 0x91dafa
	edge: px.Color = AMBER if kind == .Ember else glass
	w: f32 = 18 if kind == .Splitter else 15

	px.circle(g, 0, 0, 25)
	px.fill(g, edge, 0.09)
	px.poly(g, {{0, -20}, {w, -9}, {w, 8}, {0, 19}, {-w, 8}, {-w, -9}})
	px.fill(g, edge, 0.22)
	px.stroke(g, edge, 1.6)
	w *= 0.43
	px.poly(g, {{0, -20}, {w, -9}, {w, 8}, {0, 19}, {-w, 8}, {-w, -9}})
	px.stroke(g, edge, 0.75, 0.7)
	px.circle(g, 0, 0, 6 if kind == .Ember else 4)
	px.fill(g, edge)
	px.circle(g, 0, 0, 2)
	px.fill(g, INK)
}

draw_field :: proc(_: rawptr, g: ^px.Graphics) {
	px.rect(g, 0, 0, WIDTH, 101)
	px.rect(g, 0, FOOTER_Y, WIDTH, HEIGHT - FOOTER_Y)
	px.fill(g, 0x0b1e2d)
	px.move_to(g, 0, 100)
	px.line_to(g, WIDTH, 100)
	px.move_to(g, 0, FOOTER_Y)
	px.line_to(g, WIDTH, FOOTER_Y)
	px.stroke(g, LINE)
	for x := 12; x < WIDTH; x += 16 {
		px.move_to(g, f32(x), BREACH_Y)
		px.line_to(g, f32(x + 8), BREACH_Y)
	}
	px.stroke(g, AMBER, 1, 0.55)
	px.rect(g, 6, 105, WIDTH - 12, 528)
	px.stroke(g, 0x5a9b9d, 1, 0.19)
}

draw_alarm :: proc(_: rawptr, g: ^px.Graphics) {
	px.rect(g, 8, 107, WIDTH - 16, 524)
	px.stroke(g, AMBER, 4)
}
