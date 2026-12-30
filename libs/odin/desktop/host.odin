package desktop

import "base:runtime"
import "core:fmt"
import gl "vendor:OpenGL"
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
	resize: proc(data: ^D, logical_size: [2]i32),
	back_exits: proc(data: ^D) -> bool, // Android Back closes the activity when this returns true.
}

@(private)
Android_Lifecycle :: struct {
	surface: rawptr,
	backgrounded, suspended, resumed: bool,
	reset_input, rebuild_renderer, context_lost, swap_failed: bool,
	probe_after_back: bool,
	hidden: Maybe(bool),
	gl_error: u32,
	surface_frames: i32,
}

@(private)
Host :: struct($D, $Payload: typeid) {
	window: ^sdl.Window,
	gl_context: sdl.GLContext,
	android: Android_Lifecycle,
	input: Window_Input,
	sensors: Sensors,
	pointer_cursor: ^sdl.Cursor,
	show_pointer: bool,
	renderer: Renderer,
	app: ^px.App(Payload),
	data: ^D,
	game: Game(D),
	window_size, pixels: [2]i32,
	vsync, submitted, drawing: bool,
	last_frame: u64,
	frame_error: string,
}

// Drives an initialized app until the window quits or the game closes it. The caller owns the app.
run :: proc(app: ^px.App($Payload), options: Options, data: ^$D, game: Game(D) = {}) -> bool {
	note_android_main_phase("host-validation")

	if options.size.x <= 0 || options.size.y <= 0 || px.disposed(app.scope) {
		return fail("The app needs a positive window size and an open scope")
	}

	sdl.SetMainReady()
	defer sdl.Quit()

	_ = sdl.SetHint(sdl.HINT_TOUCH_MOUSE_EVENTS, "0")
	_ = sdl.SetHint(sdl.HINT_MOUSE_TOUCH_EVENTS, "0")
	_ = sdl.SetHint(sdl.HINT_PEN_MOUSE_EVENTS, "0")
	_ = sdl.SetHint(sdl.HINT_PEN_TOUCH_EVENTS, "0")

	note_android_main_phase("window-or-context-init")

	window, gl_context, es := open_gl_window(options)

	if window == nil { return false }

	defer sdl.DestroyWindow(window)
	host := Host(D, Payload) {
		window = window,
		gl_context = gl_context,
		app = app,
		data = data,
		game = game,
	}
	defer { _ = sdl.GL_DestroyContext(host.gl_context) }

	note_android_main_phase("window-show")

	if !show_window(window, options.size) { return false }

	host.vsync = sdl.GL_SetSwapInterval(1)

	if !host.vsync { fmt.eprintf("Vsync is unavailable: %s\n", sdl.GetError()) }

	touch := ODIN_PLATFORM_SUBTARGET == .Android || has_touchscreen()

	note_android_main_phase("game-start")

	if game.start != nil && !game.start(data, touch) { return fail("Could not start the game") }

	defer { if game.stop != nil { game.stop(data) } }

	defer close_renderer(&host)
	defer delete(host.input.fingers)

	host.pointer_cursor = sdl.CreateSystemCursor(.POINTER)
	defer window_cursor_close(host.pointer_cursor)

	px.app_queue_input(app, sensors_open(&host.sensors))
	defer sensors_close(&host.sensors)

	note_android_main_phase("renderer-init")

	if !renderer_init(&host.renderer, sdl.gl_set_proc_address, es) {
		return fail("Could not initialize the OpenGL renderer")
	}

	note_android_main_phase("event-loop-setup")

	if error := desktop_loop(&host); error != "" { return fail(error) }

	return true
}

@(private)
note_android_main_phase :: proc(reason: cstring) {
	when ODIN_PLATFORM_SUBTARGET == .Android { android_main_reason = reason }
}

@(private)
close_renderer :: proc(host: ^Host($D, $Payload)) {
	if host.renderer.program == 0 { return }

	when ODIN_PLATFORM_SUBTARGET == .Android {
		current := !host.android.rebuild_renderer && android_current_context() == host.gl_context

		renderer_destroy(&host.renderer, current)
	} else {
		renderer_destroy(&host.renderer)
	}
}

@(private)
show_window :: proc(window: ^sdl.Window, requested: [2]i32) -> bool {
	when ODIN_PLATFORM_SUBTARGET != .Android {
		if !size_initial_window(window, requested) { return fail(sdl_message("Could not size the window")) }
	}

	if !sdl.ShowWindow(window) { return fail(sdl_message("Could not show the window")) }

	return true
}

@(private)
open_gl_window :: proc(options: Options) -> (^sdl.Window, sdl.GLContext, bool) {
	if !init_video() { return nil, nil, false }

	window, gl_context := open_window(options, sdl.GL_CONTEXT_PROFILE_ES, 0)

	if window != nil { return window, gl_context, true }

	when ODIN_PLATFORM_SUBTARGET == .Android {
		if configure_gl(0) { window, gl_context = open_window(options, sdl.GL_CONTEXT_PROFILE_ES, 0) }

		if window == nil { fail(sdl_message("Could not open an OpenGL ES 3 window")) }

		return window, gl_context, true
	}

	when ODIN_OS == .Windows {
		// SDL's Windows ES attempt can switch the video device from WGL to EGL.
		sdl.QuitSubSystem(sdl.INIT_VIDEO)

		if !init_video() { return nil, nil, false }
	}

	window, gl_context = open_window(options, sdl.GL_CONTEXT_PROFILE_CORE, 3)

	if window == nil { fail(sdl_message("Could not open a window with OpenGL 3.3 and 4× MSAA")) }

	return window, gl_context, false
}

@(private)
init_video :: proc() -> bool {
	if !sdl.InitSubSystem(sdl.INIT_VIDEO) { return fail(sdl_message("Could not initialize SDL video")) }

	return configure_gl()
}

@(private)
configure_gl :: proc(samples: i32 = 4) -> bool {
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
		{.MULTISAMPLEBUFFERS, i32(samples > 0)},
		{.MULTISAMPLESAMPLES, samples},
	}

	for attribute in attributes {
		if !sdl.GL_SetAttribute(attribute.key, attribute.value) {
			return fail(sdl_message("Could not configure OpenGL"))
		}
	}

	return true
}

@(private)
Live_Resize :: struct {
	window: sdl.WindowID,
	odin_context: runtime.Context,
	host: rawptr,
	frame: proc(host: rawptr),
}

@(private)
live_resize :: proc "c" (data: rawptr, event: ^sdl.Event) -> bool {
	// SDL reserves data1 == 1 for exposes from the OS modal loop.
	if event.type != .WINDOW_EXPOSED || event.window.data1 != 1 || !sdl.IsMainThread() { return true }

	watch := (^Live_Resize)(data)

	if event.window.windowID == watch.window {
		context = watch.odin_context
		watch.frame(watch.host)
	}

	return true
}

@(private)
desktop_loop :: proc(host: ^Host($D, $Payload)) -> string {
	size: [2]i32

	if !sdl.GetWindowSize(host.window, &size.x, &size.y) { return sdl_message("Could not read the window size") }

	window_measure_input(host, size, read_window_scale(host.window))
	host.last_frame = sdl.GetTicksNS()

	when ODIN_PLATFORM_SUBTARGET == .Android {
		if !sdl.AddEventWatch(android_lifecycle, &host.android) {
			return sdl_message("Could not watch for Android lifecycle changes")
		}

		defer sdl.RemoveEventWatch(android_lifecycle, &host.android)

		android_main_reason = "app-closed"
		frame_error := pump_frames(host)

		if frame_error != "" { android_main_reason = "host-loop-error" }

		return frame_error
	}

	when ODIN_OS == .Windows {
		watch := Live_Resize {
			window = sdl.GetWindowID(host.window),
			odin_context = context,
			host = host,
			frame = proc(data: rawptr) { run_frame((^Host(D, Payload))(data), true) },
		}

		if !sdl.AddEventWatch(live_resize, &watch) { return sdl_message("Could not watch for live resize") }

		defer sdl.RemoveEventWatch(live_resize, &watch)

		return pump_frames(host)
	}

	return pump_frames(host)
}

@(private)
pump_frames :: proc(host: ^Host($D, $Payload)) -> string {
	for pump_events(host) && !px.disposed(host.app.scope) {
		when ODIN_PLATFORM_SUBTARGET == .Android {
			if host.android.backgrounded { continue }
		}

		run_frame(host)

		if host.frame_error != "" { break }

		if !host.vsync || !host.submitted { pace_frame(host.last_frame) }
	}

	return host.frame_error
}

@(private)
run_frame :: proc(host: ^Host($D, $Payload), redraw := false) {
	if host.drawing || host.frame_error != "" || px.disposed(host.app.scope) { return }

	host.drawing = true
	defer { host.drawing = false }

	when ODIN_PLATFORM_SUBTARGET == .Android {
		if !android_prepare_frame(host) {
			android_note_hidden(&host.android, true)
			host.submitted = false
			host.last_frame = sdl.GetTicksNS()

			return
		}

		android_resume_frame(host)
	}

	now := sdl.GetTicksNS()
	delta_ms := f64(now - host.last_frame) / 1e6

	host.last_frame = now

	if redraw { px.request_render(host.app) }

	sample_surface(host, delta_ms, f64(now) / 1e6)
}

@(private)
pump_events :: proc(host: ^Host($D, $Payload)) -> bool {
	event: sdl.Event

	for !px.disposed(host.app.scope) && sdl.PollEvent(&event) {
		if host.frame_error != "" || window_exit_requested(event.type) { return false }

		// A window redraw can arrive in the same batch as input from before suspension.
		if needs_redraw(event.type) { px.request_render(host.app) }

		when ODIN_PLATFORM_SUBTARGET == .Android {
			suspended := host.android.suspended || host.android.resumed

			android_sync(host)

			if suspended || host.android.backgrounded || host.android.reset_input { continue }

			if android_back_exits(host, &event) {
				android_main_reason = "back-from-menu"

				return false
			}
		}

		window_input_event(host, &event)
	}

	when ODIN_PLATFORM_SUBTARGET == .Android {
		android_sync(host)
	}

	return host.frame_error == ""
}

@(private)
window_exit_requested :: proc(event: sdl.EventType) -> bool {
	if event != .QUIT && event != .WINDOW_CLOSE_REQUESTED { return false }

	when ODIN_PLATFORM_SUBTARGET == .Android {
		android_main_reason = "sdl-quit" if event == .QUIT else "window-close-requested"
	}

	return true
}

@(private)
needs_redraw :: proc(event: sdl.EventType) -> bool {
	#partial switch event {
	case .WINDOW_EXPOSED,
	     .WINDOW_RESTORED,
	     .WINDOW_FOCUS_GAINED,
	     .WINDOW_PIXEL_SIZE_CHANGED,
	     .WINDOW_SHOWN,
	     .WINDOW_DISPLAY_SCALE_CHANGED,
	     .WINDOW_SAFE_AREA_CHANGED:
		return true
	}

	return false
}

@(private)
sample_surface :: proc(host: ^Host($D, $Payload), ms, time: f64) {
	window := host.window
	size, pixels: [2]i32

	if !sdl.GetWindowSize(window, &size.x, &size.y) || !sdl.GetWindowSizeInPixels(window, &pixels.x, &pixels.y) {
		host.frame_error = sdl_message("Could not read the window size")

		return
	}

	scale := read_window_scale(window)

	safe := window_measure_input(host, size, scale)

	logical := rounded_size(host.input.size)

	if host.window_size != logical && host.game.resize != nil { host.game.resize(host.data, logical) }

	if host.pixels != pixels { px.request_render(host.app) }

	hidden := window_hidden(sdl.GetWindowFlags(window), pixels)

	when ODIN_PLATFORM_SUBTARGET == .Android {
		hidden = hidden || min(host.input.size.x, host.input.size.y) <= 0
		android_note_hidden(&host.android, hidden)

		if host.pixels != pixels || host.window_size != logical {
			sdl.Log("Pixora surface pixels=%dx%d points=%dx%d", pixels.x, pixels.y, logical.x, logical.y)
		}
	}

	host.window_size, host.pixels = logical, pixels
	host.submitted = false
	measurement := px.Viewport_Measurement {
		size = host.input.size,
		pixel_ratio = scale.pixel_ratio,
		safe_bounds = safe,
	}

	px.viewport_measure(&host.app.viewport, measurement)
	px.app_input_time(host.app, time)

	result := px.app_run(host.app, {ms, hidden}, host, present_frame)

	window_cursor_update(host, !hidden && host.app.pointer_cursor)

	if result.scene_error != "" { fmt.eprintln(result.scene_error) }
}

@(private)
window_hidden :: proc(flags: sdl.WindowFlags, pixels: [2]i32) -> bool {
	return .HIDDEN in flags || .MINIMIZED in flags || pixels.x <= 0 || pixels.y <= 0
}

@(private)
drawable_matches :: proc(expected, current: sdl.GLContext, surface, draw_surface: rawptr) -> bool {
	return expected != nil && surface != nil && expected == current && surface == draw_surface
}

@(private)
pace_frame :: proc(start: u64) {
	// Skipped swaps and drivers without vsync both need host pacing.
	elapsed := sdl.GetTicksNS() - start

	if elapsed < 16_666_667 { sdl.DelayNS(16_666_667 - elapsed) }
}

@(private)
present_frame :: proc(host: ^Host($D, $Payload), render: px.App_Render) -> bool {
	viewport := window_pixel_viewport(&host.input, render.placement, host.pixels)

	when ODIN_PLATFORM_SUBTARGET == .Android {
		if android_probe_pending(&host.android) {
			sdl.Log("Pixora frame=%d submit", host.android.surface_frames + 1)
		}
	}

	renderer_draw(&host.renderer, render, viewport)

	when ODIN_PLATFORM_SUBTARGET == .Android {
		host.submitted = android_swap(host)

		return host.submitted
	}

	host.submitted = sdl.GL_SwapWindow(host.window)

	if !host.submitted {
		host.frame_error = sdl_message("Could not present the frame")

		return false
	}

	return true
}

@(private)
open_window :: proc(options: Options, profile: sdl.GLProfile, minor: i32) -> (^sdl.Window, sdl.GLContext) {
	if !sdl.GL_SetAttribute(.CONTEXT_PROFILE_MASK, transmute(i32)profile) ||
	   !sdl.GL_SetAttribute(.CONTEXT_MINOR_VERSION, minor) {
		return nil, nil
	}

	flags: sdl.WindowFlags = {.OPENGL, .RESIZABLE, .HIGH_PIXEL_DENSITY, .HIDDEN}

	when ODIN_PLATFORM_SUBTARGET == .Android { flags -= {.RESIZABLE} }

	window := sdl.CreateWindow(options.title, options.size.x, options.size.y, flags)

	if window == nil { return nil, nil }

	gl_context := sdl.GL_CreateContext(window)

	if gl_context != nil {
		when ODIN_OS != .Windows { return window, gl_context }

		if has_gl_version(minor) { return window, gl_context }

		_ = sdl.GL_DestroyContext(gl_context)
	}

	sdl.DestroyWindow(window)

	return nil, nil
}

@(private)
has_gl_version :: proc(required_minor: i32) -> bool {
	// WGL may return a legacy context when wglCreateContextAttribsARB is absent.
	get_integer := cast(proc "c" (_: u32, _: ^i32))sdl.GL_GetProcAddress("glGetIntegerv")

	if get_integer == nil { return false }

	major, minor: i32

	get_integer(gl.MAJOR_VERSION, &major)
	get_integer(gl.MINOR_VERSION, &minor)

	if major > 3 || (major == 3 && minor >= required_minor) { return true }

	_ = sdl.SetError("The OpenGL driver does not support the requested version")

	return false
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

// Reports a fatal error before or during desktop startup, including in Windows GUI executables.
report_error :: proc(message: string) {
	when ODIN_PLATFORM_SUBTARGET == .Android {
		sdl.LogError(i32(sdl.LogCategory.APPLICATION), "Pixora native host failed")
	} else {
		fmt.eprintln(message)
	}

	when ODIN_OS == .Windows {
		text := fmt.ctprintf("%s", message)

		_ = sdl.ShowSimpleMessageBox({.ERROR}, "Pixora", text, nil)
	}
}

@(private)
fail :: proc(message: string) -> bool {
	report_error(message)

	return false
}

@(private)
sdl_message :: proc(message: string) -> string {
	return fmt.tprintf("%s: %s", message, sdl.GetError())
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
