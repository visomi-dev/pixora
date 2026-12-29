#+build !js

package harbor

import "base:runtime"
import "core:mem"
import "core:testing"
import px "pixora:src"

tap_button :: proc(p: ^Patrol, action: Action) {
	b := p.buttons[action]
	x, y := f64(b.x + b.width / 2), f64(b.y + b.height / 2)
	patrol_pointer(p, .Down, 1, x, y, true, false)
	patrol_pointer(p, .Up, 1, x, y, true, false)
}

finish_patrol :: proc(p: ^Patrol, score, wave: int, won: bool) {
	px.set(p.game.score, score)
	px.set(p.game.wave, wave - 1)
	if won {
		px.set(p.game.cleared, true)
	} else {
		px.set(p.game.lives, 0)
	}
	patrol_advance(p, 16)
}

@(test)
screen_shortcuts_match_the_web_game :: proc(t: ^testing.T) {
	context.allocator = runtime.heap_allocator()
	p: Patrol
	testing.expect(t, patrol_init(&p, nil, false))
	defer patrol_destroy(&p)
	Step :: struct {key: Key, screen: Screen}
	steps := [?]Step{
		{.Escape, .Menu}, {.I, .Instructions}, {.P, .Instructions}, {.Enter, .Menu},
		{.I, .Instructions}, {.Escape, .Menu}, {.Enter, .Play}, {.Enter, .Play},
		{.Escape, .Pause}, {.Escape, .Play}, {.P, .Pause}, {.P, .Play},
		{.Escape, .Pause}, {.Enter, .Play},
	}
	for step in steps {
		patrol_key(&p, step.key, true, false)
		testing.expect_value(t, p.screen, step.screen)
	}
	patrol_key(&p, .Escape, true, true)
	testing.expect_value(t, p.screen, Screen.Play)
	finish_patrol(&p, 0, 1, false)
	patrol_key(&p, .P, true, false)
	testing.expect_value(t, p.screen, Screen.Game_Over)
	patrol_key(&p, .Enter, true, false)
	testing.expect_value(t, p.screen, Screen.Play)
	finish_patrol(&p, 100, 2, false)
	patrol_key(&p, .Escape, true, false)
	testing.expect_value(t, p.screen, Screen.Menu)
	patrol_key(&p, .Enter, true, false)
	finish_patrol(&p, 750, 3, true)
	patrol_key(&p, .Enter, true, false)
	testing.expect_value(t, p.screen, Screen.Menu)
	patrol_key(&p, .Enter, true, false)
	finish_patrol(&p, 750, 3, true)
	patrol_key(&p, .Escape, true, false)
	testing.expect_value(t, p.screen, Screen.Menu)
}

@(test)
screen_buttons_and_blur_follow_the_active_screen :: proc(t: ^testing.T) {
	context.allocator = runtime.heap_allocator()
	p: Patrol
	testing.expect(t, patrol_init(&p, nil, false))
	defer patrol_destroy(&p)
	Step :: struct {action: Action, screen: Screen}
	steps := [?]Step{
		{.Instructions, .Instructions}, {.Back_To_Menu, .Menu}, {.Start, .Play},
		{.Pause, .Pause}, {.Resume, .Play}, {.Pause, .Pause}, {.Return_To_Menu, .Menu},
		{.Start, .Play},
	}
	patrol_blur(&p)
	testing.expect_value(t, p.screen, Screen.Menu)
	for step in steps {
		tap_button(&p, step.action)
		testing.expect_value(t, p.screen, step.screen)
		if p.screen != .Play {
			patrol_blur(&p)
			testing.expect_value(t, p.screen, step.screen)
		}
	}
	patrol_blur(&p)
	testing.expect_value(t, p.screen, Screen.Pause)
	activate_button(&p, .Pause)
	testing.expect_value(t, p.screen, Screen.Pause)
	tap_button(&p, .Resume)
	finish_patrol(&p, 100, 2, false)
	patrol_blur(&p)
	testing.expect_value(t, p.screen, Screen.Game_Over)
	testing.expect(t, p.buttons[.Retry].primary && p.buttons[.Retry].y < p.buttons[.Back_To_Menu].y)
	tap_button(&p, .Retry)
	testing.expect_value(t, p.screen, Screen.Play)
	finish_patrol(&p, 200, 2, false)
	tap_button(&p, .Back_To_Menu)
	testing.expect_value(t, p.screen, Screen.Menu)
	tap_button(&p, .Start)
	finish_patrol(&p, 700, 3, true)
	patrol_blur(&p)
	testing.expect_value(t, p.screen, Screen.Victory)
	testing.expect(t, p.buttons[.Back_To_Menu].primary && p.buttons[.Back_To_Menu].y < p.buttons[.Play_Again].y)
	tap_button(&p, .Play_Again)
	testing.expect_value(t, p.screen, Screen.Play)
	finish_patrol(&p, 700, 3, true)
	tap_button(&p, .Back_To_Menu)
	testing.expect_value(t, p.screen, Screen.Menu)
}

scene_label :: proc(p: ^Patrol, x, y: f32) -> string {
	for obj := p.root.first_child; obj != nil; obj = obj.next {
		if obj.kind == .Text && obj.x == x && obj.y == y {return obj.text.value}
	}
	return ""
}

@(test)
debrief_shows_score_best_and_wave_and_menu_keeps_the_best :: proc(t: ^testing.T) {
	context.allocator = runtime.heap_allocator()
	p: Patrol
	testing.expect(t, patrol_init(&p, nil, false))
	defer patrol_destroy(&p)
	testing.expect_value(t, scene_label(&p, 210, 622), "BEST  0000")
	tap_button(&p, .Start)
	px.set(p.game.score, 900)
	patrol_advance(&p, 16)
	testing.expect_value(t, p.best_score, 0)
	patrol_pause(&p)
	tap_button(&p, .Return_To_Menu)
	testing.expect_value(t, scene_label(&p, 210, 622), "BEST  0000")

	Result :: struct {score: int, text, best, menu_best: string, won: bool}
	results := [?]Result{
		{450, "450", "450", "BEST  0450", false},
		{100, "100", "450", "BEST  0450", false},
		{450, "450", "450", "BEST  0450", false},
		{600, "600", "600", "BEST  0600", true},
	}
	for result in results {
		tap_button(&p, .Start)
		finish_patrol(&p, result.score, 3 if result.won else 2, result.won)
		testing.expect_value(t, p.best_score, 600 if result.won else 450)
		testing.expect_value(t, scene_label(&p, 358, 393), result.best)
		testing.expect_value(t, scene_label(&p, 62, 393), result.text)
		message := "All three waves are behind you." if result.won else "Your patrol ended in wave 2."
		testing.expect_value(t, scene_label(&p, 210, 300), message)
		tap_button(&p, .Back_To_Menu)
		testing.expect_value(t, scene_label(&p, 210, 622), result.menu_best)
	}
}

@(test)
screen_changes_reclaim_scene_memory_and_cancel_tweens :: proc(t: ^testing.T) {
	tracker: mem.Tracking_Allocator
	mem.tracking_allocator_init(&tracker, runtime.heap_allocator())
	defer mem.tracking_allocator_destroy(&tracker)
	context.allocator = mem.tracking_allocator(&tracker)
	p: Patrol
	testing.expect(t, patrol_init(&p, nil, false))
	baseline := tracker.current_memory_allocated
	for _ in 0 ..< 3 {
		menu := p.session
		ship := p.root.first_child.next.next
		testing.expect_value(t, ship.y, f32(335))
		for _ in 0 ..< 5 {patrol_advance(&p, 100)}
		patrol_advance(&p, 50)
		testing.expect_value(t, ship.y, f32(322))
		tap_button(&p, .Instructions)
		testing.expect(t, px.disposed(menu) && p.tweens.first == nil)
		tap_button(&p, .Back_To_Menu)
		testing.expect_value(t, tracker.current_memory_allocated, baseline)
		tap_button(&p, .Start)
		play := p.session
		patrol_advance(&p, 100)
		tap_button(&p, .Pause)
		tap_button(&p, .Return_To_Menu)
		testing.expect(t, px.disposed(play))
		testing.expect_value(t, tracker.current_memory_allocated, baseline)
		tap_button(&p, .Start)
		play = p.session
		for _ in 0 ..< 120 {
			patrol_advance(&p, 100)
			if p.screen != .Play {break}
		}
		testing.expect_value(t, p.screen, Screen.Game_Over)
		testing.expect(t, px.disposed(play) && p.tweens.first == nil)
		tap_button(&p, .Back_To_Menu)
		testing.expect_value(t, tracker.current_memory_allocated, baseline)
	}
	patrol_destroy(&p)
	testing.expect_value(t, tracker.current_memory_allocated, 0)
}
