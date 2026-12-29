#+build !js

package harbor

import "base:runtime"
import "core:math"
import "core:mem"
import "core:testing"
import px "pixora:src"

Patrol_Events :: struct {
	active: [dynamic]^Body,
	hits: [dynamic]Event,
	waves: [dynamic]int,
	damage: [dynamic]int,
	shards: int,
}

test_game :: proc(game: ^Game, events: ^Patrol_Events) -> px.Scope {
	context.allocator = runtime.heap_allocator()
	scope := px.scope_create()
	game_init(game, scope, events, proc(data: rawptr, game: ^Game, event: Event) {
		events := (^Patrol_Events)(data)
		switch event.kind {
		case .Spawn:
			append(&events.active, event.body)
			if event.body.kind == .Shard {events.shards += 1}
		case .Remove:
			for body, i in events.active {
				if body == event.body {
					ordered_remove(&events.active, i)
					break
				}
			}
		case .Burst:
			append(&events.hits, event)
		case .Wave:
			append(&events.waves, event.wave)
		case .Damage:
			append(&events.damage, px.get(game.lives))
		}
	})
	events.active = make([dynamic]^Body)
	events.hits = make([dynamic]Event)
	events.waves = make([dynamic]int)
	events.damage = make([dynamic]int)
	px.on_destroy(scope, events, proc(events: ^Patrol_Events) {
		delete(events.active)
		delete(events.hits)
		delete(events.waves)
		delete(events.damage)
	})
	game_start(game)
	return scope
}

@(test)
uses_circle_edges_and_expires_pulses :: proc(t: ^testing.T) {
	testing.expect(t, circles_touch(3, 4, 5))
	testing.expect(t, !circles_touch(4, 4, 5))
	game: Game
	events: Patrol_Events
	scope := test_game(&game, &events)
	defer px.dispose(scope)
	game_advance(&game, 16, {fire = true})
	testing.expect_value(t, len(events.active), 1)
	if len(events.active) == 1 {testing.expect_value(t, events.active[0].kind, Kind.Pulse)}
	game_advance(&game, 850, {})
	testing.expect_value(t, len(events.active), 0)
}

lead :: proc(body: ^Body) -> f64 {
	return body.origin.x + math.sin((body.age + 0.47) * 1.35) * body.curve
}

@(test)
scores_lanterns_shards_and_embers_splits_glass_and_clears_all_waves :: proc(t: ^testing.T) {
	game: Game
	events: Patrol_Events
	scope := test_game(&game, &events)
	defer px.dispose(scope)
	for _ in 0 ..< 3600 {
		if px.get(game.outcome) != .In_Progress {break}
		input := Flight_Input{fire = true}
		for body in events.active {
			if body.kind != .Pulse {
				input.target = lead(body)
				break
			}
		}
		game_advance(&game, 16, input)
	}
	testing.expect_value(t, len(events.waves), len(WAVES))
	for wave, index in events.waves {testing.expect_value(t, wave, index)}
	score, splitters := 0, 0
	kinds: bit_set[Kind]
	for hit in events.hits {
		kinds += {hit.hit}
		score += hit.points
		switch hit.hit {
		case .Lantern: testing.expect_value(t, hit.points, 100)
		case .Splitter:
			testing.expect_value(t, hit.points, 150)
			splitters += 1
		case .Shard: testing.expect_value(t, hit.points, 50)
		case .Ember: testing.expect_value(t, hit.points, 200)
		case .Spark, .Pulse: testing.expect_value(t, hit.points, 0)
		}
	}
	testing.expect(t, bit_set[Kind]{.Lantern, .Splitter, .Shard, .Ember} <= kinds)
	testing.expect_value(t, events.shards, 2 * splitters)
	testing.expect(t, events.shards > 0)
	testing.expect_value(t, px.get(game.score), score)
	testing.expect_value(t, px.get(game.lives), STARTING_LIVES)
	testing.expect_value(t, px.get(game.outcome), Outcome.Victory)
}

@(test)
loses_lives_to_breaches_and_ends_an_abandoned_patrol :: proc(t: ^testing.T) {
	game: Game
	events: Patrol_Events
	scope := test_game(&game, &events)
	defer px.dispose(scope)
	game_advance(&game, 12_000, {})
	testing.expect_value(t, len(events.damage), 3)
	for lives, i in events.damage {testing.expect_value(t, lives, 2 - i)}
	testing.expect_value(t, px.get(game.outcome), Outcome.Game_Over)
	testing.expect_value(t, px.get(game.score), 0)
	for body in events.active {testing.expect(t, body.age < 6)}
}

@(test)
moves_equal_distances_over_equal_elapsed_time_and_clamps_ship :: proc(t: ^testing.T) {
	first, second: Game
	one_events, two_events: Patrol_Events
	one := test_game(&first, &one_events)
	defer px.dispose(one)
	two := test_game(&second, &two_events)
	defer px.dispose(two)
	right := Flight_Input{axis = 1}
	game_advance(&first, 210, right)
	for _ in 0 ..< 7 {game_advance(&second, 30, right)}
	testing.expect(t, abs(px.get(first.ship_x) - px.get(second.ship_x)) < 0.000001)
	game_advance(&first, 1500, right)
	testing.expect_value(t, px.get(first.ship_x), f64(396))
}

@(test)
full_patrol_restart_reclaims_drawings_signals_and_tweens :: proc(t: ^testing.T) {
	tracker: mem.Tracking_Allocator
	mem.tracking_allocator_init(&tracker, runtime.heap_allocator())
	defer mem.tracking_allocator_destroy(&tracker)
	context.allocator = mem.tracking_allocator(&tracker)
	p: Patrol
	testing.expect(t, patrol_init(&p, nil, false))
	patrol_key(&p, .Enter, true, false)
	frame: px.Frame
	px.frame_init(&frame)
	baseline: i64
	for run in 0 ..< 3 {
		for _ in 0 ..< 3600 {
			if p.screen == .Victory {break}
			if len(p.game.threats) > 0 {
				p.controls.pilot = 1
				p.controls.pilot_target = lead(p.game.threats[0])
			} else {
				p.controls.pilot = NO_POINTER
			}
			p.controls.keys = {.Space}
			patrol_advance(&p, 16)
			px.frame_build(&frame, p.root, 2)
		}
		testing.expect_value(t, p.screen, Screen.Victory)
		activate_button(&p, .Play_Again)
		testing.expect_value(t, p.screen, Screen.Play)
		testing.expect_value(t, px.get(p.game.lives), STARTING_LIVES)
		testing.expect_value(t, px.get(p.game.score), 0)
		testing.expect_value(t, len(p.game.threats) + len(p.game.pulses), 0)
		if run == 0 {
			baseline = tracker.current_memory_allocated
		} else {
			testing.expect_value(t, tracker.current_memory_allocated, baseline)
		}
	}
	px.frame_destroy(&frame)
	patrol_destroy(&p)
	testing.expect_value(t, tracker.current_memory_allocated, 0)
}

@(test)
touch_controls_handle_independent_pointers_and_pause_clears_input :: proc(t: ^testing.T) {
	context.allocator = runtime.heap_allocator()
	p: Patrol
	testing.expect(t, patrol_init(&p, nil, true))
	defer patrol_destroy(&p)
	patrol_key(&p, .Enter, true, false)
	patrol_touch_size(&p, 0.4)
	testing.expect_value(t, p.controls.size, f32(84))

	patrol_pointer(&p, .Down, 1, 61, 690, false, true)
	patrol_pointer(&p, .Move, 1, 100, 690, false, true)
	patrol_pointer(&p, .Down, 2, 359, 690, false, true)
	patrol_pointer(&p, .Down, 3, 360, 690, false, true)
	input := flight_input(&p.controls)
	testing.expect_value(t, input.axis, f64(1))
	testing.expect(t, input.fire)
	patrol_pointer(&p, .Up, 2, 359, 690, false, true)
	testing.expect(t, flight_input(&p.controls).fire)
	patrol_pointer(&p, .Cancel, 3, 0, 0, false, true)
	testing.expect(t, !flight_input(&p.controls).fire)

	patrol_pointer(&p, .Down, 4, 200, 450, false, true)
	patrol_pointer(&p, .Move, 4, 90, 530, false, true)
	target, valid := flight_input(&p.controls).target.?
	testing.expect(t, valid)
	testing.expect_value(t, target, f64(90))
	patrol_advance(&p, 16)
	testing.expect(t, px.get(p.game.ship_x) < WIDTH / 2)

	patrol_pointer(&p, .Move, 5, 350, 40, true, false)
	testing.expect_value(t, px.get(p.buttons[.Pause].visual), Button_State.Hover)
	patrol_pointer(&p, .Down, 5, 350, 40, true, false)
	testing.expect_value(t, px.get(p.buttons[.Pause].visual), Button_State.Pressed)
	patrol_pointer(&p, .Up, 5, 350, 40, true, false)
	testing.expect_value(t, p.screen, Screen.Pause)
	elapsed := p.game.elapsed
	patrol_advance(&p, 500)
	testing.expect_value(t, p.game.elapsed, elapsed)
	patrol_key(&p, .Enter, true, false)
	testing.expect_value(t, p.screen, Screen.Play)
	input = flight_input(&p.controls)
	testing.expect(t, !input.fire)
	testing.expect_value(t, input.axis, f64(0))
	testing.expect(t, input.target == nil)
}
