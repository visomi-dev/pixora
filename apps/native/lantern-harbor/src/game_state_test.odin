#+build !js

package harbor

import "core:math"
import "core:mem"
import "core:testing"

import px "pixora:src"
import "pixora:test_support"

Patrol_Events :: struct {
	hits, spawned, removed: [dynamic]Event,
	waves: [dynamic]int,
	damage: [dynamic]int,
	shards: int,
}

test_game :: proc(game: ^Game, events: ^Patrol_Events) -> px.Scope {
	scope := px.scope_create()

	game_init(game, scope, events, proc(data: rawptr, game: ^Game, event: Event) {
		events := (^Patrol_Events)(data)

		switch event.kind {
		case .Spawn:
			append(&events.spawned, event)

			if event.body_kind == .Shard { events.shards += 1 }
		case .Remove:
			append(&events.removed, event)
		case .Burst:
			append(&events.hits, event)
		case .Wave:
			append(&events.waves, event.wave)
		case .Damage:
			append(&events.damage, px.get(game.store.lives))
		}
	})
	events.spawned = make([dynamic]Event)
	events.removed = make([dynamic]Event)
	events.hits = make([dynamic]Event)
	events.waves = make([dynamic]int)
	events.damage = make([dynamic]int)
	px.on_destroy(scope, events, proc(events: ^Patrol_Events) {
		delete(events.spawned)
		delete(events.removed)
		delete(events.hits)
		delete(events.waves)
		delete(events.damage)
	})
	game_start(game)

	return scope
}

@(test)
uses_circle_edges_and_expires_pulses :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	testing.expect(t, circles_touch(3, 4, 5))
	testing.expect(t, !circles_touch(4, 4, 5))
	game: Game
	events: Patrol_Events
	scope := test_game(&game, &events)
	defer px.dispose(scope)

	game_advance(&game, 16, {fire = true})
	testing.expect_value(t, len(game.pulses), 1)
	testing.expect_value(t, events.spawned[0].body_kind, Kind.Pulse)
	testing.expect_value(t, events.spawned[0].position, Point{WIDTH / 2, SHIP_Y - 20})
	game_advance(&game, 850, {})
	testing.expect_value(t, len(game.pulses), 0)
	testing.expect_value(t, events.removed[0].body_kind, Kind.Pulse)
	testing.expect(t, events.removed[0].position.y < 108)
}

lead :: proc(body: Body) -> f64 {
	return body.origin.x + math.sin((body.age + 0.47) * 1.35) * body.curve
}

@(test)
scores_lanterns_shards_and_embers_splits_glass_and_clears_all_waves :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Game
	events: Patrol_Events
	scope := test_game(&game, &events)
	defer px.dispose(scope)

	for _ in 0 ..< 3600 {
		if px.get(game.store.outcome) != .In_Progress { break }

		input := Flight_Input {
			fire = true,
		}

		if len(game.threats) > 0 { input.target = lead(game.threats[0]) }

		game_advance(&game, 16, input)
	}
	testing.expect_value(t, len(events.waves), len(waves))
	for wave, index in events.waves { testing.expect_value(t, wave, index) }
	score, splitters := 0, 0
	kinds: bit_set[Kind]

	for hit in events.hits {
		kinds += {hit.hit}
		score += hit.points
		switch hit.hit {
		case .Lantern:
			testing.expect_value(t, hit.points, 100)
		case .Splitter:
			testing.expect_value(t, hit.points, 150)
			splitters += 1
		case .Shard:
			testing.expect_value(t, hit.points, 50)
		case .Ember:
			testing.expect_value(t, hit.points, 200)
		case .Spark, .Pulse:
			testing.expect_value(t, hit.points, 0)
		}
	}
	testing.expect(t, bit_set[Kind]{.Lantern, .Splitter, .Shard, .Ember} <= kinds)
	testing.expect_value(t, events.shards, 2 * splitters)
	testing.expect(t, events.shards > 0)
	testing.expect_value(t, px.get(game.store.score), score)
	testing.expect_value(t, px.get(game.store.lives), STARTING_LIVES)
	testing.expect_value(t, px.get(game.store.outcome), Outcome.Victory)
}

@(test)
loses_lives_to_breaches_and_ends_an_abandoned_patrol :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Game
	events: Patrol_Events
	scope := test_game(&game, &events)
	defer px.dispose(scope)

	game_advance(&game, 12_000, {})
	testing.expect_value(t, len(events.damage), 3)
	for lives, i in events.damage { testing.expect_value(t, lives, 2 - i) }
	testing.expect_value(t, px.get(game.store.outcome), Outcome.Game_Over)
	testing.expect_value(t, px.get(game.store.score), 0)
	for body in game.threats { testing.expect(t, body.age < 6) }
}

@(test)
moves_equal_distances_over_equal_elapsed_time_and_clamps_ship :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	first, second: Game
	one_events, two_events: Patrol_Events
	one := test_game(&first, &one_events)
	defer px.dispose(one)
	two := test_game(&second, &two_events)
	defer px.dispose(two)
	right := Flight_Input {
		axis = 1,
	}

	game_advance(&first, 210, right)
	for _ in 0 ..< 7 { game_advance(&second, 30, right) }
	testing.expect(t, abs(first.ship_x - second.ship_x) < 0.000001)
	game_advance(&first, 1500, right)
	testing.expect_value(t, first.ship_x, f64(396))
}

@(test)
full_patrol_restart_reclaims_drawings_signals_and_tweens :: proc(t: ^testing.T) {
	tracker := test_support.heap_tracker(t)

	context.allocator = mem.tracking_allocator(tracker)
	p: App

	testing.expect(t, app_init(&p, nil, false))
	app_key(&p, .Enter, true, false)
	frame: px.Frame

	px.frame_init(&frame)
	baseline: i64

	for run in 0 ..< 3 {
		for _ in 0 ..< 3600 {
			if app_screen(&p) == .Victory { break }

			if len(p.play.game.threats) > 0 {
				p.controls.pilot = 1
				p.controls.pilot_target = lead(p.play.game.threats[0])
			} else {
				p.controls.pilot = NO_POINTER
			}

			p.controls.keys = {.Space}
			patrol_advance(&p, 16)
			px.frame_build(&frame, p.scene.root, 2)
		}
		testing.expect_value(t, app_screen(&p), Screen.Victory)
		activate_button(&p, .Play_Again)
		testing.expect_value(t, app_screen(&p), Screen.Play)
		testing.expect_value(t, px.get(p.play.game.store.lives), STARTING_LIVES)
		testing.expect_value(t, px.get(p.play.game.store.score), 0)
		testing.expect_value(t, len(p.play.game.threats) + len(p.play.game.pulses), 0)

		if run == 0 {
			baseline = tracker.current_memory_allocated
		} else {
			testing.expect_value(t, tracker.current_memory_allocated, baseline)
		}
	}
	px.frame_destroy(&frame)
	app_destroy(&p)
	testing.expect_value(t, tracker.current_memory_allocated, 0)
}

@(test)
touch_controls_handle_independent_pointers_and_pause_clears_input :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)
	p: App

	testing.expect(t, app_init(&p, nil, true))
	defer app_destroy(&p)

	app_key(&p, .Enter, true, false)
	app_touch_size(&p, 0.4)
	testing.expect_value(t, p.controls.size, f32(84))

	app_pointer(&p, {.Down, 1, 61, 690, .Touch})
	app_pointer(&p, {.Move, 1, 100, 690, .Touch})
	app_pointer(&p, {.Down, 2, 359, 690, .Touch})
	app_pointer(&p, {.Down, 3, 360, 690, .Touch})
	input := flight_input(&p.controls, p.play.store.fire_pressed)

	testing.expect_value(t, input.axis, f64(1))
	testing.expect(t, input.fire)
	app_pointer(&p, {.Up, 2, 359, 690, .Touch})
	testing.expect(t, flight_input(&p.controls, p.play.store.fire_pressed).fire)
	app_pointer(&p, {.Cancel, 3, 0, 0, .Touch})
	testing.expect(t, !flight_input(&p.controls, p.play.store.fire_pressed).fire)

	app_pointer(&p, {.Down, 4, 200, 450, .Touch})
	app_pointer(&p, {.Move, 4, 90, 530, .Touch})
	target, valid := flight_input(&p.controls, p.play.store.fire_pressed).target.?

	testing.expect(t, valid)
	testing.expect_value(t, target, f64(90))
	patrol_advance(&p, 16)
	testing.expect(t, p.play.game.ship_x < WIDTH / 2)

	app_pointer(&p, {.Move, 5, 350, 40, .Mouse})
	testing.expect_value(t, px.get(p.scene.buttons[.Pause].visual), Button_State.Hover)
	app_pointer(&p, {.Down, 5, 350, 40, .Mouse})
	testing.expect_value(t, px.get(p.scene.buttons[.Pause].visual), Button_State.Pressed)
	app_pointer(&p, {.Up, 5, 350, 40, .Mouse})
	testing.expect_value(t, app_screen(&p), Screen.Pause)
	elapsed := p.play.game.elapsed

	patrol_advance(&p, 500)
	testing.expect_value(t, p.play.game.elapsed, elapsed)
	app_key(&p, .Enter, true, false)
	testing.expect_value(t, app_screen(&p), Screen.Play)
	input = flight_input(&p.controls, p.play.store.fire_pressed)
	testing.expect(t, !input.fire)
	testing.expect_value(t, input.axis, f64(0))
	testing.expect(t, input.target == nil)
}
