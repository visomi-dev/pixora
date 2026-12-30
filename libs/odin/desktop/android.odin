#+build linux:android
package desktop

import "base:runtime"
import gl "vendor:OpenGL"
import "vendor:egl"
import sdl "vendor:sdl3"

import px "pixora:src"

@(private)
android_recreate_context: bool

@(private)
android_main_reason: cstring

// Runs on SDL's native thread with a fresh temporary allocator for each activity.
android_run :: proc "contextless" (game: proc() -> bool, argc: i32, argv: [^]cstring) -> i32 {
	context = runtime.default_context()
	init_global_temporary_allocator(runtime.DEFAULT_TEMP_ALLOCATOR_BACKING_SIZE)
	defer runtime.default_temp_allocator_destroy((^runtime.Default_Temp_Allocator)(context.temp_allocator.data))

	android_recreate_context = android_recreation_requested(argc, argv)
	android_main_reason = "game-initialization"
	status: i32 = 0 if game() else 1

	sdl.Log("Pixora native main returned status=%d reason=%s", status, android_main_reason)

	return status
}

// Temporary debug control. GameActivity supplies this argument only on an opted-in debug launch.
@(private)
android_recreation_requested :: proc(argc: i32, argv: [^]cstring) -> bool {
	for i in 1 ..< argc {
		if string(argv[i]) == "--pixora-recreate-context" { return true }
	}

	return false
}

@(private)
android_lifecycle :: proc "c" (data: rawptr, event: ^sdl.Event) -> bool {
	state := (^Android_Lifecycle)(data)

	// SDL delivers these events on the thread pumping the Android lifecycle queue.
	#partial switch event.type {
	case .WILL_ENTER_BACKGROUND:
		state.backgrounded, state.suspended = true, true
	case .DID_ENTER_FOREGROUND:
		if state.backgrounded {
			state.backgrounded, state.resumed = false, true
		}
	}

	return true
}

@(private)
android_sync :: proc(host: ^Host($D, $Payload)) {
	state := &host.android

	if state.suspended {
		state.suspended = false
		state.reset_input = true
		state.surface = nil
		clear(&host.input.fingers)
		android_note_hidden(state, true)
		sdl.Log("Pixora suspended")
	}

	if state.backgrounded || !state.resumed { return }

	state.resumed = false
	sdl.FilterEvents(android_keep_queued_event, nil)
}

@(private)
android_resume_frame :: proc(host: ^Host($D, $Payload)) {
	if !host.android.reset_input { return }

	// Scene changes and texture disposals during the hidden tick may use GL.
	host.android.reset_input = false
	px.app_run(host.app, {0, true}, host, present_frame)

	host.last_frame = sdl.GetTicksNS()
	px.request_render(host.app)
	sdl.Log("Pixora resumed")
}

@(private)
android_prepare_frame :: proc(host: ^Host($D, $Payload)) -> bool {
	state := &host.android

	if state.backgrounded { return false }

	current := sdl.GL_GetCurrentContext()

	if current != nil && current != host.gl_context { android_adopt_context(host, current) }

	surface, rebound := android_bind_surface(host, current)

	if surface == nil { return false }

	surface_changed := state.surface != surface

	if surface_changed {
		state.surface = surface
		state.surface_seen = true
		state.probed_frames = 0
		sdl.Log("Pixora EGL surface changed")
	}

	if rebound || surface_changed || state.reset_input {
		host.vsync = sdl.GL_SetSwapInterval(1)
		px.request_render(host.app)
	}

	return !state.rebuild_renderer || android_rebuild_renderer(host)
}

@(private)
android_bind_surface :: proc(host: ^Host($D, $Payload), current: sdl.GLContext) -> (rawptr, bool) {
	state := &host.android
	surface := android_surface(host.window)

	if surface == nil { return nil, false }

	force_recreate := android_recreate_context && state.surface_seen && state.surface != surface
	rebind := force_recreate || state.swap_failed || !android_drawable_current(current, surface)

	if !rebind { return surface, false }

	if !android_rebind(host, force_recreate) || state.backgrounded { return nil, false }

	surface = android_surface(host.window)

	if !android_drawable_current(host.gl_context, surface) { return nil, false }

	return surface, true
}

@(private)
android_surface :: proc(window: ^sdl.Window) -> rawptr {
	properties := sdl.GetWindowProperties(window)

	// SDL clears the native window property on destruction before replacing the EGL surface.
	if sdl.GetPointerProperty(properties, sdl.PROP_WINDOW_ANDROID_WINDOW_POINTER, nil) == nil { return nil }

	return sdl.GetPointerProperty(properties, sdl.PROP_WINDOW_ANDROID_SURFACE_POINTER, nil)
}

@(private)
android_current_context :: proc() -> sdl.GLContext {
	return cast(sdl.GLContext)egl.GetCurrentContext()
}

@(private)
android_drawable_current :: proc(gl_context: sdl.GLContext, surface: rawptr) -> bool {
	return drawable_matches(gl_context, android_current_context(), surface, rawptr(egl.GetCurrentSurface(egl.DRAW)))
}

@(private)
android_rebind :: proc(host: ^Host($D, $Payload), force_recreate: bool) -> bool {
	// SDL shortcuts a repeated window/context pair even if Android replaced its EGL surface.
	if !sdl.GL_MakeCurrent(nil, nil) { return false }

	if !force_recreate && !host.android.context_lost && sdl.GL_MakeCurrent(host.window, host.gl_context) { return true }

	gl_context := sdl.GL_CreateContext(host.window)

	if gl_context == nil { return false }

	// SDL can report success with no drawable while Android is replacing the surface.
	if !android_drawable_current(gl_context, android_surface(host.window)) {
		_ = sdl.GL_DestroyContext(gl_context)

		return false
	}

	android_adopt_context(host, gl_context)

	if force_recreate { sdl.Log("Pixora diagnostic context recreated before drawing") }

	return true
}

@(private)
android_adopt_context :: proc(host: ^Host($D, $Payload), current: sdl.GLContext) {
	_ = sdl.GL_DestroyContext(host.gl_context)
	host.gl_context = current
	host.android.rebuild_renderer, host.android.context_lost = true, false
}

@(private)
android_rebuild_renderer :: proc(host: ^Host($D, $Payload)) -> bool {
	// A replacement context owns different GL names. Release only CPU bookkeeping.
	renderer_destroy(&host.renderer, false)
	host.android.rebuild_renderer = false
	sdl.Log("Pixora EGL context recreated")

	if !renderer_init(&host.renderer, sdl.gl_set_proc_address, true) {
		host.frame_error = "Could not restore the Android OpenGL renderer"

		return false
	}

	px.request_render(host.app)

	return true
}

@(private)
android_note_hidden :: proc(state: ^Android_Lifecycle, hidden: bool) {
	if last, sampled := state.hidden.?; sampled && last == hidden { return }

	state.hidden = hidden
	sdl.Log("Pixora surface hidden=%d", i32(hidden))
}

@(private)
android_swap :: proc(host: ^Host($D, $Payload)) -> bool {
	state := &host.android
	error := gl.GetError()

	if error != gl.NO_ERROR && error != state.gl_error { sdl.Log("Pixora GL error 0x%04x", error) }

	state.gl_error = error
	state.context_lost = error == gl.CONTEXT_LOST
	probe := state.probed_frames < 3

	if probe {
		state.probed_frames += 1

		if !state.context_lost {
			state.context_lost = android_probe_frame(state.probed_frames, host.pixels) == gl.CONTEXT_LOST
		}
	}

	swapped := !state.context_lost && sdl.GL_SwapWindow(host.window)

	if probe { sdl.Log("Pixora frame=%d swap=%d", state.probed_frames, i32(swapped)) }

	if !swapped && !state.swap_failed { sdl.Log("Pixora swap failed") }

	if swapped && state.swap_failed { sdl.Log("Pixora swap recovered") }

	state.swap_failed = !swapped

	return swapped
}

// Temporary emulator diagnostics. Read one centre pixel and fixed GL state for three submissions per surface.
@(private)
android_probe_frame :: proc(frame: i32, pixels: [2]i32) -> u32 {
	viewport: [4]i32
	mask: [4]bool
	draw_fbo, read_fbo, samples: i32
	rgba: [4]u8

	gl.GetIntegerv(gl.VIEWPORT, &viewport[0])
	gl.GetIntegerv(gl.DRAW_FRAMEBUFFER_BINDING, &draw_fbo)
	gl.GetIntegerv(gl.READ_FRAMEBUFFER_BINDING, &read_fbo)
	gl.GetIntegerv(gl.SAMPLES, &samples)
	gl.GetBooleanv(gl.COLOR_WRITEMASK, &mask[0])
	scissor := gl.IsEnabled(gl.SCISSOR_TEST)
	drawable := android_probe_drawable(frame, pixels)

	if read_fbo != 0 { gl.BindFramebuffer(gl.READ_FRAMEBUFFER, 0) }

	gl.ReadPixels(drawable.x / 2, drawable.y / 2, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, &rgba)

	if read_fbo != 0 { gl.BindFramebuffer(gl.READ_FRAMEBUFFER, u32(read_fbo)) }

	error := gl.GetError()

	sdl.Log(
		"Pixora frame=%d viewport=%d,%d %dx%d center=%02x%02x%02x%02x read_error=0x%04x " +
		"fbo=%d/%d samples=%d color_mask=%d%d%d%d scissor=%d",
		frame,
		viewport.x,
		viewport.y,
		viewport.z,
		viewport.w,
		rgba.r,
		rgba.g,
		rgba.b,
		rgba.a,
		error,
		draw_fbo,
		read_fbo,
		samples,
		i32(mask.r),
		i32(mask.g),
		i32(mask.b),
		i32(mask.a),
		i32(scissor),
	)

	return error
}

@(private)
android_probe_drawable :: proc(frame: i32, fallback: [2]i32) -> [2]i32 {
	display := egl.GetCurrentDisplay()
	surface := egl.GetCurrentSurface(egl.DRAW)
	size: [2]i32

	_ = egl.QuerySurface(display, surface, egl.WIDTH, &size.x)
	_ = egl.QuerySurface(display, surface, egl.HEIGHT, &size.y)

	if frame == 1 {
		context_config, surface_config: i32

		_ = egl.QueryContext(display, egl.GetCurrentContext(), egl.CONFIG_ID, &context_config)
		_ = egl.QuerySurface(display, surface, egl.CONFIG_ID, &surface_config)
		sdl.Log("Pixora EGL config context=%d surface=%d drawable=%dx%d", context_config, surface_config, size.x, size.y)
	}

	return size if min(size.x, size.y) > 0 else fallback
}

@(private)
android_back_exits :: proc(host: ^Host($D, $Payload), event: ^sdl.Event) -> bool {
	if event.type != .KEY_DOWN && event.type != .KEY_UP { return false }

	if event.key.scancode != .AC_BACK { return false }

	if event.key.down && !event.key.repeat && host.game.back_exits != nil && host.game.back_exits(host.data) {
		return true
	}

	event.key.scancode = .ESCAPE

	return false
}
