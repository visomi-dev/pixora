package desktop

import "core:fmt"
import sdl "vendor:sdl3"

import px "pixora:src"

// Initial window geometry and title. The app chooses its viewport mode and background.
Options :: struct {
	title: cstring,
	size: [2]i32,
}

// Callbacks receive caller-owned state. Stop runs after a successful start.
Game :: struct($D: typeid) {
	start: proc(data: ^D, touch: bool) -> bool,
	stop: proc(data: ^D),
	resize: proc(data: ^D, window_size: [2]i32),
}

@(private)
Host :: struct($D, $Payload: typeid) {
	window: ^sdl.Window,
	input: Window_Input,
	sensors: Sensors,
	pointer_cursor: ^sdl.Cursor,
	show_pointer: bool,
	renderer: Renderer,
	app: ^px.App(Payload),
	data: ^D,
	game: Game(D),
	window_size, pixels: [2]i32,
	vsync, submitted: bool,
}

// Drives an initialized app until the window quits or the game closes it. The caller owns the app.
run :: proc(app: ^px.App($Payload), options: Options, data: ^$D, game: Game(D) = {}) -> bool {
	if options.size.x <= 0 || options.size.y <= 0 || px.disposed(app.scope) { return false }

	sdl.SetMainReady()
	defer sdl.Quit()

	_ = sdl.SetHint(sdl.HINT_TOUCH_MOUSE_EVENTS, "0")
	_ = sdl.SetHint(sdl.HINT_MOUSE_TOUCH_EVENTS, "0")
	_ = sdl.SetHint(sdl.HINT_PEN_MOUSE_EVENTS, "0")
	_ = sdl.SetHint(sdl.HINT_PEN_TOUCH_EVENTS, "0")

	if !sdl.Init(sdl.INIT_VIDEO) { return sdl_error("Could not initialize SDL video") }

	if !configure_gl() { return false }

	window, gl_context := open_window(options, sdl.GL_CONTEXT_PROFILE_ES, 0)

	if window == nil {
		window, gl_context = open_window(options, sdl.GL_CONTEXT_PROFILE_CORE, 3)
	}

	if window == nil { return sdl_error("Could not open a window with 4× MSAA") }

	defer sdl.DestroyWindow(window)
	defer { _ = sdl.GL_DestroyContext(gl_context) }

	profile: i32

	if !sdl.GL_GetAttribute(.CONTEXT_PROFILE_MASK, &profile) { return sdl_error("Could not read the OpenGL profile") }

	vsync := sdl.GL_SetSwapInterval(1)

	if !vsync { fmt.eprintf("Vsync is unavailable: %s\n", sdl.GetError()) }

	if game.start != nil && !game.start(data, has_touchscreen()) { return false }

	defer { if game.stop != nil { game.stop(data) } }

	host := Host(D, Payload) {
		window = window,
		app = app,
		data = data,
		game = game,
		vsync = vsync,
	}
	defer renderer_destroy(&host.renderer)
	defer delete(host.input.fingers)

	host.pointer_cursor = sdl.CreateSystemCursor(.POINTER)
	defer window_cursor_close(host.pointer_cursor)

	px.app_queue_input(app, sensors_open(&host.sensors))
	defer sensors_close(&host.sensors)

	if !renderer_init(&host.renderer, sdl.gl_set_proc_address, profile == transmute(i32)sdl.GL_CONTEXT_PROFILE_ES) {
		return false
	}

	return desktop_loop(&host)
}

@(private)
configure_gl :: proc() -> bool {
	attributes := [?]struct {
		key: sdl.GLAttr,
		value: i32,
	} {
		{.CONTEXT_MAJOR_VERSION, 3},
		{.RED_SIZE, 8},
		{.GREEN_SIZE, 8},
		{.BLUE_SIZE, 8},
		{.DEPTH_SIZE, 0},
		{.STENCIL_SIZE, 8},
		{.DOUBLEBUFFER, 1},
		{.MULTISAMPLEBUFFERS, 1},
		{.MULTISAMPLESAMPLES, 4},
	}

	for attribute in attributes {
		if !sdl.GL_SetAttribute(attribute.key, attribute.value) {
			return sdl_error("Could not configure OpenGL")
		}
	}

	return true
}

@(private)
desktop_loop :: proc(host: ^Host($D, $Payload)) -> bool {
	width, height: i32

	if !sdl.GetWindowSize(host.window, &width, &height) { return sdl_error("Could not read the window size") }

	window_input_size(&host.input, width, height, host.app.viewport.design)

	last := sdl.GetTicksNS()

	for !px.disposed(host.app.scope) {
		start := sdl.GetTicksNS()
		delta_ms := f64(start - last) / 1_000_000

		last = start

		if !pump_events(host) || px.disposed(host.app.scope) { return true }

		if !sample_surface(host, delta_ms) { return false }

		if !host.vsync || !host.submitted { pace_frame(start) }
	}

	return true
}

@(private)
pump_events :: proc(host: ^Host($D, $Payload)) -> bool {
	event: sdl.Event

	for !px.disposed(host.app.scope) && sdl.PollEvent(&event) {
		if event.type == .QUIT || event.type == .WINDOW_CLOSE_REQUESTED { return false }

		if needs_redraw(event.type) { px.request_render(host.app) }

		window_input_event(host, &event)
	}

	return true
}

@(private)
needs_redraw :: proc(event: sdl.EventType) -> bool {
	#partial switch event {
	case .WINDOW_EXPOSED, .WINDOW_RESTORED, .WINDOW_PIXEL_SIZE_CHANGED, .WINDOW_SHOWN:
		return true
	}

	return false
}

@(private)
sample_surface :: proc(host: ^Host($D, $Payload), ms: f64) -> bool {
	window := host.window
	size, pixels: [2]i32

	if !sdl.GetWindowSize(window, &size.x, &size.y) || !sdl.GetWindowSizeInPixels(window, &pixels.x, &pixels.y) {
		return sdl_error("Could not read the window size")
	}

	if host.window_size != size && host.game.resize != nil { host.game.resize(host.data, size) }

	if host.pixels != pixels { px.request_render(host.app) }

	host.window_size, host.pixels = size, pixels
	host.submitted = false
	flags := sdl.GetWindowFlags(window)
	hidden := .HIDDEN in flags || .MINIMIZED in flags || pixels.x <= 0 || pixels.y <= 0
	measurement := px.Viewport_Measurement {
		size = ([2]f64)(size),
		pixel_ratio = sdl.GetWindowPixelDensity(window),
		safe_bounds = safe_bounds(window),
	}

	px.viewport_measure(&host.app.viewport, measurement)
	px.app_input_time(host.app, f64(sdl.GetTicksNS()) / 1e6)

	result := px.app_run(host.app, {ms, hidden}, host, present_frame)

	window_cursor_update(host, !hidden && host.app.pointer_cursor)

	if result.scene_error != "" { fmt.eprintln(result.scene_error) }

	return !result.submit_failed
}

@(private)
safe_bounds :: proc(window: ^sdl.Window) -> Maybe(px.Rect) {
	safe: sdl.Rect

	if !sdl.GetWindowSafeArea(window, &safe) { return nil }

	return px.Rect{{f32(safe.x), f32(safe.y)}, {f32(safe.w), f32(safe.h)}}
}

@(private)
pace_frame :: proc(start: u64) {
	// Skipped swaps and drivers without vsync both need host pacing.
	elapsed := sdl.GetTicksNS() - start

	if elapsed < 16_666_667 { sdl.DelayNS(16_666_667 - elapsed) }
}

@(private)
present_frame :: proc(host: ^Host($D, $Payload), render: px.App_Render) -> bool {
	renderer_draw(&host.renderer, render, host.pixels)
	host.submitted = true

	if !sdl.GL_SwapWindow(host.window) { return sdl_error("Could not present the frame") }

	return true
}

@(private)
open_window :: proc(options: Options, profile: sdl.GLProfile, minor: i32) -> (^sdl.Window, sdl.GLContext) {
	if !sdl.GL_SetAttribute(.CONTEXT_PROFILE_MASK, transmute(i32)profile) ||
	   !sdl.GL_SetAttribute(.CONTEXT_MINOR_VERSION, minor) {
		return nil, nil
	}

	window := sdl.CreateWindow(options.title, options.size.x, options.size.y, {.OPENGL, .RESIZABLE, .HIGH_PIXEL_DENSITY})

	if window == nil { return nil, nil }

	gl_context := sdl.GL_CreateContext(window)

	if gl_context == nil {
		sdl.DestroyWindow(window)

		return nil, nil
	}

	return window, gl_context
}

@(private)
has_touchscreen :: proc() -> bool {
	count: i32
	devices := sdl.GetTouchDevices(&count)
	defer sdl.free(devices)

	for device in devices[:count] {
		if sdl.GetTouchDeviceType(device) == .DIRECT { return true }
	}

	return false
}

@(private)
sdl_error :: proc(message: string) -> bool {
	fmt.eprintf("%s: %s\n", message, sdl.GetError())

	return false
}

@(private)
window_cursor_update :: proc(host: ^Host($D, $Payload), show: bool) {
	if host.pointer_cursor == nil || host.show_pointer == show { return }

	host.show_pointer = show
	_ = sdl.SetCursor(host.pointer_cursor if show else sdl.GetDefaultCursor())
}

@(private)
window_cursor_close :: proc(cursor: ^sdl.Cursor) {
	if cursor == nil { return }

	_ = sdl.SetCursor(sdl.GetDefaultCursor())
	sdl.DestroyCursor(cursor)
}
