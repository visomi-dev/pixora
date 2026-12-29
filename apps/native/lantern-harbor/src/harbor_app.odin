package harbor

import "base:runtime"

import px "pixora:src"

Screen :: enum {
	Menu,
	Instructions,
	Play,
	Pause,
	Game_Over,
	Victory,
}

App_Store :: struct {
	screen: px.Signal(Screen),
	best_score: px.Signal(int),
}

App :: struct {
	scope: px.Scope,
	store: App_Store,
	allocator: runtime.Allocator,
	background: ^px.Texture,
	redraw_pending: ^bool,
	fonts: Fonts,
	scene: Scene,
	menu: Menu_Scene,
	play: Play_Scene,
	pause: Pause_Scene,
	debrief: Debrief_Scene,
	controls: Controls,
}

Scene :: struct {
	scope: px.Scope,
	allocator: runtime.Allocator,
	root: ^px.Object,
	fonts: ^Fonts,
	buttons: [Action]Button,
	tweens: px.Tweens,
}

app_init :: proc(app: ^App, background: ^px.Texture, touch: bool) -> bool {
	app^ = {
		allocator = context.allocator,
		background = background,
	}

	if !fonts_init(&app.fonts) { return false }

	app.scope = px.scope_create()
	app.store = {px.signal(app.scope, Screen.Menu), px.signal(app.scope, 0)}
	app.controls = {
		touch = touch,
		stick = NO_POINTER,
		pilot = NO_POINTER,
		size = 72,
	}
	open_menu(app)

	return true
}

app_destroy :: proc(app: ^App) {
	px.dispose(app.scope)
	px.tweens_destroy(&app.scene.tweens)
	delete(app.controls.presses)
	app^ = {}
}

app_screen :: proc(app: ^App) -> Screen {
	return px.get(app.store.screen)
}

open_screen :: proc(app: ^App, screen: Screen) {
	reset_controls(app)
	px.dispose(app.scene.scope)
	px.tweens_destroy(&app.scene.tweens)
	delete(app.controls.presses)
	app.controls.presses = make([dynamic]Press, app.allocator)
	app.scene = {
		scope = px.create_child(app.scope),
		allocator = app.allocator,
		fonts = &app.fonts,
	}
	app.play = {}
	app.pause = {}
	px.set(app.store.screen, screen)
	app.scene.root = px.object_create(app.scene.scope)
	app.scene.root.redraw_pending = app.redraw_pending

	if app.redraw_pending != nil { app.redraw_pending^ = true }

	background := px.object_add(app.scene.root, .Sprite)

	background.sprite.texture = app.background
	background.scale = 0.5
}

open_menu :: proc(app: ^App) {
	open_screen(app, .Menu)
	build_menu(&app.menu, &app.scene, px.get(app.store.best_score))
}

open_instructions :: proc(app: ^App) {
	open_screen(app, .Instructions)
	build_instructions(&app.scene)
}

patrol_start :: proc(app: ^App) {
	open_screen(app, .Play)
	build_play(&app.play, &app.scene, &app.controls)
}

patrol_pause :: proc(app: ^App) {
	if app_screen(app) != .Play { return }

	reset_controls(app)
	px.set(app.store.screen, .Pause)
	build_pause(&app.pause, &app.scene)
}

patrol_resume :: proc(app: ^App) {
	if app_screen(app) != .Pause { return }

	reset_controls(app)
	px.destroy(app.pause.card)
	app.pause = {}
	app.scene.buttons[.Resume] = {}
	app.scene.buttons[.Return_To_Menu] = {}
	px.set(app.store.screen, .Play)
}

app_blur :: proc(app: ^App) {
	if app_screen(app) == .Play {
		patrol_pause(app)
	} else {
		reset_controls(app)
	}
}

patrol_advance :: proc(app: ^App, ms: f64) {
	dt := px.ticker_delta({}, ms)

	px.tweens_advance(&app.scene.tweens, f32(dt), app_screen(app) == .Pause)

	if app_screen(app) != .Play { return }

	play := &app.play

	game_advance(&play.game, dt, flight_input(&app.controls, play.store.fire_pressed))
	app.controls.shot_requested = false
	outcome := px.get(play.game.store.outcome)

	if outcome == .In_Progress { return }

	score, wave := px.get(play.game.store.score), px.get(play.game.store.wave) + 1
	best := max(score, px.get(app.store.best_score))
	won := outcome == .Victory

	px.set(app.store.best_score, best)
	open_screen(app, .Victory if won else .Game_Over)
	build_debrief(&app.debrief, &app.scene, {won, score, wave, best})
}
