#+build linux:android
package desktop

import "base:runtime"
import sdl "vendor:sdl3"

import px "pixora:src"

// Runs on SDL's native thread with a fresh temporary allocator for each activity.
android_run :: proc "contextless" (game: proc() -> bool) -> i32 {
	context = runtime.default_context()
	init_global_temporary_allocator(runtime.DEFAULT_TEMP_ALLOCATOR_BACKING_SIZE)
	defer runtime.default_temp_allocator_destroy((^runtime.Default_Temp_Allocator)(context.temp_allocator.data))

	return 0 if game() else 1
}

@(private)
android_lifecycle :: proc "c" (data: rawptr, event: ^sdl.Event) -> bool {
	state := (^Android_Lifecycle)(data)

	// SDL delivers these events on the thread pumping the Android lifecycle queue.
	#partial switch event.type {
	case .WILL_ENTER_BACKGROUND:
		context = state.odin_context
		state.backgrounded, state.suspended = true, true

		// Release resources while SDL still has the context bound.
		if state.renderer.program != 0 {
			renderer_destroy(state.renderer)
			state.renderer^ = {}
		}
	case .DID_ENTER_FOREGROUND:
		if state.backgrounded {
			state.backgrounded, state.resumed = false, true
		}
	}

	return true
}

@(private)
android_sync :: proc(host: ^Host($D, $Payload)) -> bool {
	state := &host.android

	if state.suspended {
		state.suspended = false
		clear(&host.input.fingers)
		px.app_run(host.app, {0, true}, host, present_frame)
		sdl.Log("Pixora suspended")
	}

	if state.backgrounded || !state.resumed { return true }

	state.resumed = false
	sdl.FilterEvents(android_keep_queued_event, nil)

	if !android_restore_renderer(host) {
		host.frame_error = sdl_message("Could not restore the Android OpenGL renderer")

		return false
	}

	host.last_frame = sdl.GetTicksNS()
	px.request_render(host.app)
	sdl.Log("Pixora resumed")

	return true
}

@(private)
android_restore_renderer :: proc(host: ^Host($D, $Payload)) -> bool {
	// SDL binds the old context again or creates a replacement before DID_ENTER_FOREGROUND.
	current := sdl.GL_GetCurrentContext()

	if current == nil { current = sdl.GL_CreateContext(host.window) }

	if current == nil { return false }

	if current != host.gl_context {
		_ = sdl.GL_DestroyContext(host.gl_context)
		host.gl_context = current
	}

	host.vsync = sdl.GL_SetSwapInterval(1)

	return renderer_init(&host.renderer, sdl.gl_set_proc_address, true)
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
