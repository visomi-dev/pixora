package harbor

import "base:runtime"
import "core:fmt"
import px "pixora:src"

Screen :: enum {Menu, Instructions, Play, Pause, Game_Over, Victory}

Patrol :: struct {
	session: px.Scope,
	allocator: runtime.Allocator,
	root, field, card, hud, touch_hud, keyboard_hint: ^px.Object,
	game: Game,
	tweens: px.Tweens,
	background: ^px.Texture,
	display_font, body_font, fire_font: px.Font,
	screen: Screen,
	best_score: int,
	notice: px.Signal(string),
	wave_alpha, ship_alpha, alarm_alpha: px.Signal(f32),
	score_label, wave_label: ^px.Object,
	score_buffer, wave_buffer, best_buffer: [32]byte,
	result_buffer: [48]byte,
	diamonds: [STARTING_LIVES]Diamond,
	buttons: [Action]Button,
	controls: Controls,
	touch_size: px.Signal(f32),
	stick_knob, fire_label: ^px.Object,
}

patrol_init :: proc(p: ^Patrol, background: ^px.Texture, touch: bool) -> bool {
	p^ = {allocator = context.allocator, background = background}
	if !px.font_init(&p.display_font, #load("../assets/orbitron-600.ttf", []byte)) ||
	   !px.font_init(&p.body_font, #load("../assets/inter-400.ttf", []byte)) ||
	   !px.font_init(&p.fire_font, #load("../assets/inter-700.ttf", []byte)) {
		return false
	}
	p.controls = {touch = touch, stick = NO_POINTER, pilot = NO_POINTER, size = 72}
	open_menu(p)
	return true
}

patrol_destroy :: proc(p: ^Patrol) {
	px.dispose(p.session)
	px.tweens_destroy(&p.tweens)
	delete(p.controls.presses)
	p^ = {}
}

open_screen :: proc(p: ^Patrol, screen: Screen) {
	reset_controls(p)
	px.dispose(p.session)
	px.tweens_destroy(&p.tweens)
	delete(p.controls.presses)
	p.controls.presses = make([dynamic]Press, p.allocator)
	p.session = px.scope_create()
	p.screen = screen
	p.card = nil
	p.buttons = {}
	p.game = {}
	p.touch_hud = nil
	p.controls.fire_pressed = {}
	p.root = px.object_create(p.session)
	background := px.object_add(p.root, .Sprite)
	background.sprite.texture = p.background
	background.scale = 0.5
}

patrol_start :: proc(p: ^Patrol) {
	open_screen(p, .Play)
	p.touch_size = px.signal(p.session, p.controls.size)
	p.notice = px.signal(p.session, "")
	p.wave_alpha = px.signal(p.session, f32(0))
	p.ship_alpha = px.signal(p.session, f32(1))
	p.alarm_alpha = px.signal(p.session, f32(0))
	game_init(&p.game, px.create_child(p.session), p, patrol_event)

	px.draw(px.object_add(p.root, .Graphics), rawptr(nil), draw_field)
	p.field = px.object_add(p.root)
	ship := px.object_add(p.field, .Graphics)
	ship.y = SHIP_Y
	px.bind(ship, &ship.x, p.game.ship_x)
	px.bind(ship, &ship.alpha, p.ship_alpha)
	px.draw(ship, rawptr(nil), draw_ship)
	alarm := px.object_add(p.root, .Graphics)
	px.bind(alarm, &alarm.alpha, p.alarm_alpha)
	px.draw(alarm, rawptr(nil), draw_alarm)
	build_hud(p)
	game_start(&p.game)
}

patrol_pause :: proc(p: ^Patrol) {
	if p.screen == .Play {
		reset_controls(p)
		p.screen = .Pause
		build_pause(p)
	}
}

patrol_resume :: proc(p: ^Patrol) {
	if p.screen != .Pause {return}
	reset_controls(p)
	px.destroy(p.card)
	p.card = nil
	p.buttons[.Resume] = {}
	p.buttons[.Return_To_Menu] = {}
	p.screen = .Play
}

patrol_blur :: proc(p: ^Patrol) {
	if p.screen == .Play {
		patrol_pause(p)
	} else {
		reset_controls(p)
	}
}

patrol_advance :: proc(p: ^Patrol, ms: f64) {
	// Pixi's default 10 FPS minimum caps the time passed to a frame at 100 ms.
	dt := clamp(ms, 0, 100)
	px.tweens_advance(&p.tweens, f32(dt), p.screen == .Pause)
	if p.screen != .Play {return}
	game_advance(&p.game, dt, flight_input(&p.controls))
	p.controls.shot_requested = false
	outcome := px.get(p.game.outcome)
	if outcome != .In_Progress {
		score, wave := px.get(p.game.score), px.get(p.game.wave) + 1
		p.best_score = max(score, p.best_score)
		open_debrief(p, outcome == .Victory, score, wave)
	}
}

patrol_event :: proc(data: rawptr, _: ^Game, event: Event) {
	p := (^Patrol)(data)
	switch event.kind {
	case .Spawn:
		body := event.body
		obj := px.object_add(p.field, .Graphics)
		body.drawing = obj
		px.bind(obj, &obj.x, body.x)
		px.bind(obj, &obj.y, body.y)
		px.draw(obj, body, draw_body)
	case .Remove:
		px.destroy(event.body.drawing)
	case .Burst:
		add_burst(p, event.position, event.points)
	case .Damage:
		px.set(p.ship_alpha, 0.25)
		px.set(p.alarm_alpha, 0.9)
		px.tween(&p.tweens, p.session, p.ship_alpha, {{to = 1, duration_ms = 650}})
		px.tween(&p.tweens, p.session, p.alarm_alpha, {{to = 0, duration_ms = 450}})
	case .Wave:
		px.set(p.notice, WAVES[event.wave].name)
		px.set(p.wave_alpha, 0)
		px.tween(&p.tweens, p.session, p.wave_alpha, {
			{to = 1, duration_ms = 240, easing = .Ease_Out},
			{to = 0, delay_ms = 650, duration_ms = 260},
		})
	}
}

Burst :: struct {
	progress: px.Signal(f32),
	buffer: [16]byte,
	allocator: runtime.Allocator,
}

add_burst :: proc(p: ^Patrol, location: Point, points: int) {
	flash := px.object_add(p.field)
	flash.x, flash.y = f32(location.x), f32(location.y)
	burst := new(Burst, p.allocator)
	burst.allocator = p.allocator
	burst.progress = px.signal(flash.scope, f32(0))
	px.on_destroy(flash.scope, burst, proc(b: ^Burst) {free(b, b.allocator)})
	fade := px.computed(flash.scope, burst, proc(b: ^Burst) -> f32 {return 1 - px.get(b.progress)})
	px.bind(flash, &flash.alpha, fade)
	px.draw(px.object_add(flash, .Graphics), burst, proc(b: ^Burst, g: ^px.Graphics) {
		px.circle(g, 0, 0, 6 + px.get(b.progress) * 28)
		px.stroke(g, MINT, 1.75)
	})
	if points > 0 {
		text := label(p, flash, fmt.bprintf(burst.buffer[:], "+%d", points), 0, -21, 11, INK, .Center)
		text.text.anchor.y = 0.5
	}
	px.tween(&p.tweens, flash.scope, burst.progress, {{
		to = 1, duration_ms = 310, easing = .Ease_Out, data = flash,
		on_complete = proc(data: rawptr) {px.destroy((^px.Object)(data))},
	}})
}
