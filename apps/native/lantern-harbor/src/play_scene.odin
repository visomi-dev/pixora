package harbor

import "base:runtime"
import "core:fmt"

import px "pixora:src"

Play_Store :: struct {
	notice: px.Signal(string),
	wave_alpha, alarm_alpha, ship_damage_alpha: px.Signal(f32),
	touch_size: px.Signal(f32),
	fire_pressed: px.Signal(bool),
}

Play_Scene :: struct {
	scene: ^Scene,
	game: Game,
	store: Play_Store,
	flight_art: Flight_Art,
	hud: Play_Hud,
}

build_play :: proc(play: ^Play_Scene, scene: ^Scene, controls: ^Controls) {
	scope := scene.scope

	play.scene = scene
	play.store = {
		notice = px.signal(scope, ""),
		wave_alpha = px.signal(scope, f32(0)),
		ship_damage_alpha = px.signal(scope, f32(1)),
		alarm_alpha = px.signal(scope, f32(0)),
		touch_size = px.signal(scope, controls.size),
		fire_pressed = px.signal(scope, false),
	}
	game_init(&play.game, px.create_child(scope), play, patrol_event)
	px.draw(px.object_add(scene.root, .Graphics), rawptr(nil), draw_field)
	flight_art_init(&play.flight_art, scene.root, &play.game, play.store.ship_damage_alpha)
	alarm := px.object_add(scene.root, .Graphics)

	px.bind(alarm, &alarm.alpha, play.store.alarm_alpha)
	px.draw(alarm, rawptr(nil), draw_alarm)
	build_hud(&play.hud, scene, &play.game.store, &play.store, controls)
	game_start(&play.game)
}

patrol_event :: proc(data: rawptr, _: ^Game, event: Event) {
	play := (^Play_Scene)(data)
	store := &play.store
	scope, tweens := play.scene.scope, &play.scene.tweens

	switch event.kind {
	case .Spawn, .Remove:
	case .Burst:
		add_burst(play, event.position, event.points)
	case .Damage:
		px.set(store.ship_damage_alpha, 0.25)
		px.set(store.alarm_alpha, 0.9)
		px.tween(tweens, scope, store.ship_damage_alpha, {{to = 1, duration_ms = 650}})
		px.tween(tweens, scope, store.alarm_alpha, {{to = 0, duration_ms = 450}})
	case .Wave:
		px.set(store.notice, waves[event.wave].name)
		px.set(store.wave_alpha, 0)
		px.tween(
			tweens,
			scope,
			store.wave_alpha,
			{{to = 1, duration_ms = 240, easing = .Ease_Out}, {to = 0, delay_ms = 650, duration_ms = 260}},
		)
	}
}

Burst :: struct {
	art: ^Flight_Art,
	flash: ^px.Object,
	before: int,
	progress: px.Signal(f32),
	buffer: [16]byte,
	allocator: runtime.Allocator,
}

add_burst :: proc(play: ^Play_Scene, location: Point, points: int) {
	art := &play.flight_art
	flash := px.object_create(art.scope)

	flash.x, flash.y = f32(location.x), f32(location.y)
	allocator := play.scene.allocator
	burst := new(Burst, allocator)

	burst.art = art
	burst.flash = flash
	burst.before = play.game.next_draw_order
	burst.allocator = allocator
	burst.progress = px.signal(flash.scope, f32(0))
	append(&art.bursts, burst)
	px.on_destroy(flash.scope, burst, release_burst)
	fade := px.computed(flash.scope, burst, proc(b: ^Burst) -> f32 { return 1 - px.get(b.progress) })

	px.bind(flash, &flash.alpha, fade)
	px.draw(px.object_add(flash, .Graphics), burst, proc(b: ^Burst, g: ^px.Graphics) {
		px.circle(g, 0, 0, 6 + px.get(b.progress) * 28)
		px.stroke(g, MINT, 1.75)
	})

	if points > 0 {
		text := label(
			play.scene.fonts,
			flash,
			fmt.bprintf(burst.buffer[:], "+%d", points),
			{position = {0, -21}, size = 11, color = INK, align = .Center},
		)

		text.text.anchor.y = 0.5
	}

	px.tween(
		&play.scene.tweens,
		flash.scope,
		burst.progress,
		{
			{
				to = 1,
				duration_ms = 310,
				easing = .Ease_Out,
				data = flash,
				on_complete = proc(data: rawptr) { px.destroy((^px.Object)(data)) },
			},
		},
	)
}

release_burst :: proc(burst: ^Burst) {
	for active, index in burst.art.bursts {
		if active == burst {
			ordered_remove(&burst.art.bursts, index)
			break
		}
	}
	free(burst, burst.allocator)
}
