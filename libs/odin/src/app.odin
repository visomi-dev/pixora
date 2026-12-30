package pixora

import "core:math"

// Configuration for the owned frame, viewport and background. Redraws are on demand by default.
App_Options :: struct {
	viewport: Viewport_Options,
	initial: Viewport_Measurement,
	background: Color,
	always_render: bool,
}

// Borrowed render data in logical drawing coordinates. Placement is measured in surface units.
App_Render :: struct {
	frame: ^Frame,
	placement: Viewport_Placement,
	logical_size: [2]f64,
	pixel_ratio, density: f32,
	background: Color,
}

// Centered drawing viewport in backing pixels, with an OpenGL bottom-left origin.
App_Pixel_Viewport :: struct {
	offset, size: [2]i32,
}

// Rounds the placement against the actual backing size, including fractional pixel density.
app_pixel_viewport :: proc(placement: Viewport_Placement, backing: [2]i32) -> App_Pixel_Viewport {
	surface := placement.size + 2 * placement.offset

	if min(surface.x, surface.y) <= 0 || min(backing.x, backing.y) <= 0 { return {} }

	pixels := ([2]f64)(backing) * placement.size / surface
	size := [2]i32{max(1, i32(math.round(pixels.x))), max(1, i32(math.round(pixels.y)))}

	return {(backing - size) / 2, size}
}

// A host tick supplies elapsed milliseconds and whether the surface is currently hidden.
App_Tick :: struct {
	elapsed_ms: f64,
	hidden: bool,
}

// Reports errors by value. The next visible tick retries a failed submission.
App_Frame_Result :: struct {
	scene_error: string,
	submit_failed: bool,
}

// Owns one frame loop and its resources. Keep this caller-owned struct at a stable address.
App :: struct($Payload: typeid) {
	scope, root_scope: Scope,
	root: ^Object,
	viewport: Viewport,
	scenes: Scene_Manager(Payload),
	ticker: Ticker,
	input: Input,
	layout: Layout,
	ui: Ui,
	pointer_cursor: bool,
	background: Color,
	frame: Frame,
	always_render, dirty, hidden, running, closed: bool,
	close_error: string,
	tick_data: rawptr,
	tick_callback: proc(data: rawptr, tick: App_Tick),
}

// Initializes an app and stages its first draw. Returns false for a live app or an invalid fit size.
app_create :: proc(app: ^App($Payload), options: App_Options = {}) -> bool {
	if app.root != nil || !viewport_valid(options.viewport) { return false }

	app^ = {
		scope = scope_create(),
		background = options.background,
		always_render = options.always_render,
		dirty = true,
	}
	scope_before_dispose(app.scope, app, app_close)
	on_destroy(app.scope, app, app_release)
	app.root = object_create(app.scope)
	app.root_scope = app.root.scope
	app.root.redraw_pending = &app.dirty

	if options.viewport.mode == .Fit {
		object_set_mask(app.root, Rect{{}, Vec2(options.viewport.design)})
	}

	frame_init(&app.frame)
	app.input.pending.allocator = context.allocator
	app.input.frame.allocator = context.allocator
	app.input.pointer = {
		root = pointer_ref(app.root),
	}
	app.input.pointer.tracks.allocator = context.allocator
	app.input.motion.owner = app.scope
	app.input.motion.permission = signal(app.scope, Motion_Permission.Unavailable)
	input_view_init(&app.input.view, app.scope)
	app.input.view.active = true
	scene_manager_init(&app.scenes, app.scope, app.root, &app.input)
	viewport_init(&app.viewport, app.scope, options.viewport, options.initial)
	app.layout = {
		scope = app.scope,
		stage = app.root,
		viewport = &app.viewport,
	}
	ui_init(&app.ui, app.root, &app.viewport)

	return true
}

// Coalesces redraw requests, including requests made while submitting the current frame.
request_render :: proc(app: ^App($Payload)) {
	if !app.closed && !disposed(app.scope) { app.dirty = true }
}

// Sets the app-wide update callback. Its data must live until it is replaced or the app closes.
// The tick carries capped milliseconds and visibility. Raw display writes can request a draw.
app_on_tick :: proc(app: ^App($Payload), data: ^$D, callback: proc(data: ^D, tick: App_Tick)) {
	app.tick_data = data
	app.tick_callback = transmute(proc(data: rawptr, tick: App_Tick))callback
}

// Advances one host tick. When idle or hidden the app does not build or submit a frame.
app_run :: proc(
	app: ^App($Payload),
	tick: App_Tick,
	data: ^$D,
	submit: proc(data: ^D, render: App_Render) -> bool,
) -> App_Frame_Result {
	if app.running || !app_open(app) { return {} }

	guard: Scope_Borrow

	scope_borrow(&guard, app.scope, app.root_scope)
	app.running = true
	result := app_run_frame(app, tick, data, submit)

	app_end_frame(app, &guard, &result.scene_error)

	return result
}

@(private)
app_run_frame :: proc(
	app: ^App($Payload),
	tick: App_Tick,
	data: ^$D,
	submit: proc(data: ^D, render: App_Render) -> bool,
) -> (
	result: App_Frame_Result,
) {
	if !app_begin_frame(app, &result.scene_error) { return }

	was_hidden := app.hidden
	visible := app_visibility(app, tick.hidden)

	app_input_flush(app, {tick.elapsed_ms, !visible}, !was_hidden && !visible, &result.scene_error)
	delta := ticker_delta(app.ticker, tick.elapsed_ms)

	app_update(app, {delta, !visible}, &result.scene_error)

	if app_open(app) {
		layout_changed := layout_flush(&app.layout)

		ui_frame(&app.ui, app_ui_route(app), delta if visible && !app.ticker.paused else 0, app.dirty || layout_changed)
	}

	if !app_open(app) || !visible || !(app.always_render || app.dirty) { return }

	placement := app.viewport.placement
	ratio := app.viewport.pixel_ratio
	density := f32(placement.scale) * ratio

	// The submitted commands borrow the textures of every object they draw.
	drawn: Scope_Borrow

	scope_borrow_all(&drawn)
	defer scope_return(&drawn)

	app_build_frame(app, density)

	if app.closed { return }

	result.submit_failed = !submit(
		data,
		{&app.frame, placement, peek(app.viewport.size), ratio, density, app.background},
	)

	if result.submit_failed { request_render(app) }

	return
}

@(private)
app_build_frame :: proc(app: ^App($Payload), density: f32) {
	app.dirty = false
	frame_build(&app.frame, app.root, density)
	app.dirty = app.dirty || app.frame.approximate_text
}

@(private)
app_open :: proc(app: ^App($Payload)) -> bool {
	return !app.closed && !disposed(app.root_scope)
}

@(private)
app_begin_frame :: proc(app: ^App($Payload), report: ^string) -> bool {
	if viewport_apply(&app.viewport) { app.dirty = true }

	scene_reap(&app.scenes, report)

	if !app_open(app) { return false }

	if scene_manager_advance(&app.scenes, report) { app.dirty = true }

	scene_reap(&app.scenes, report)

	return app_open(app)
}

@(private)
app_update :: proc(app: ^App($Payload), tick: App_Tick, report: ^string) {
	scene_reap(&app.scenes, report)

	if !app_open(app) || app.ticker.paused { return }

	if app.tick_callback != nil { app.tick_callback(app.tick_data, tick) }

	scene_manager_update(&app.scenes, tick.elapsed_ms, &app.dirty, report)
	scene_reap(&app.scenes, report)
}

@(private)
app_visibility :: proc(app: ^App($Payload), hidden: bool) -> bool {
	size := app.viewport.placement.size
	was_hidden := app.hidden

	app.hidden = hidden || size.x <= 0 || size.y <= 0

	if was_hidden && !app.hidden { app.dirty = true }

	return !app.hidden
}

// Stops the app and closes pending scene changes. Releases resources after any active frame or notification.
app_destroy :: proc(app: ^App($Payload)) -> string {
	if app.closed || disposed(app.scope) { return "" }

	app.closed = true
	app.scenes.closed = true

	dispose(app.scope)

	return app.close_error
}

@(private)
app_end_frame :: proc(app: ^App($Payload), guard: ^Scope_Borrow, report: ^string) {
	scope_return(guard)
	app.running = false

	if !app_open(app) { dispose(app.scope) }

	store_scene_error(report, app.close_error)
}

@(private)
app_close :: proc(app: ^App($Payload)) {
	app.closed = true
	app.scenes.closed = true
	pointer_reset(&app.input.pointer, &app.close_error)
	input_activate(&app.input.view, false, &app.input, &app.close_error)
	scene_manager_destroy(&app.scenes, &app.close_error)
}

@(private)
app_release :: proc(app: ^App($Payload)) {
	frame_destroy(&app.frame)
	ui_destroy(&app.ui)
	delete(app.input.pointer.tracks)
	delete(app.input.pending)
	delete(app.input.frame)
	app^ = {
		closed = true,
		close_error = app.close_error,
		scenes = {closed = true},
	}
}
