#+build linux:android
package desktop

import "base:runtime"
import gl "vendor:OpenGL"
import "vendor:egl"
import sdl "vendor:sdl3"

import px "pixora:src"

// Runs on SDL's native thread with a fresh temporary allocator for each activity.
android_run :: proc "contextless" (game: proc() -> bool) -> i32 {
	context = runtime.default_context()
	init_global_temporary_allocator(runtime.DEFAULT_TEMP_ALLOCATOR_BACKING_SIZE)
	defer sdl.Log("Pixora stopped")
	defer runtime.default_temp_allocator_destroy((^runtime.Default_Temp_Allocator)(context.temp_allocator.data))

	sdl.Log("Pixora started")

	return 0 if game() else 1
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
	case .TERMINATING:
		state.destroyed = true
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

	if state.backgrounded || state.destroyed { return false }

	current := sdl.GL_GetCurrentContext()

	if current != nil && current != host.gl_context { android_adopt_context(host, current) }

	surface, rebound := android_bind_surface(host, current)

	if surface == nil { return false }

	surface_changed := state.surface != surface

	if surface_changed {
		state.surface = surface
		// The first presented buffer after surface replacement can be empty.
		state.surface_swaps_remaining = 2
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

	rebind := state.swap_failed || !android_drawable_current(current, surface)

	if !rebind { return surface, false }

	if !android_rebind(host) || state.backgrounded || state.destroyed { return nil, false }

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
android_rebind :: proc(host: ^Host($D, $Payload)) -> bool {
	// SDL shortcuts a repeated window/context pair even if Android replaced its EGL surface.
	if !sdl.GL_MakeCurrent(nil, nil) { return false }

	if !host.android.context_lost && sdl.GL_MakeCurrent(host.window, host.gl_context) { return true }

	gl_context := sdl.GL_CreateContext(host.window)

	if gl_context == nil { return false }

	// SDL can report success with no drawable while Android is replacing the surface.
	if !android_drawable_current(gl_context, android_surface(host.window)) {
		_ = sdl.GL_DestroyContext(gl_context)

		return false
	}

	android_adopt_context(host, gl_context)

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
android_swap :: proc(host: ^Host($D, $Payload)) -> bool {
	state := &host.android
	error := gl.GetError()

	if error != gl.NO_ERROR && error != state.gl_error { sdl.Log("Pixora GL error 0x%04x", error) }

	state.gl_error = error
	state.context_lost = error == gl.CONTEXT_LOST

	swapped := !state.context_lost && sdl.GL_SwapWindow(host.window)

	if !swapped && !state.swap_failed { sdl.Log("Pixora swap failed") }

	if swapped && state.swap_failed { sdl.Log("Pixora swap recovered") }

	state.swap_failed = !swapped

	if swapped && state.surface_swaps_remaining > 0 {
		state.surface_swaps_remaining -= 1

		if state.surface_swaps_remaining > 0 { px.request_render(host.app) }
	}

	return swapped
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
