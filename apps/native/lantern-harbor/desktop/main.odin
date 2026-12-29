package main

import "core:fmt"
import "core:math"
import "core:os"
import sdl "vendor:sdl3"

import px "pixora:src"

import harbor "../src"

Fit :: struct {
	size: [2]f64,
	offset: [2]f64,
	scale: f64,
}

fit :: proc(width, height: i32) -> Fit {
	size := [2]f64{f64(width), f64(height)}
	scale := min(size.x / harbor.WIDTH, size.y / harbor.HEIGHT)

	return {size, (size - [2]f64{harbor.WIDTH, harbor.HEIGHT} * scale) / 2, scale}
}

main :: proc() {
	if !run() { os.exit(1) }
}

run :: proc() -> bool {
	sdl.SetMainReady()
	defer sdl.Quit()

	_ = sdl.SetHint(sdl.HINT_TOUCH_MOUSE_EVENTS, "0")
	_ = sdl.SetHint(sdl.HINT_MOUSE_TOUCH_EVENTS, "0")

	if !sdl.Init(sdl.INIT_VIDEO) { return sdl_error("Could not initialize SDL video") }

	if !configure_gl() { return false }

	window, gl_context := open_window(sdl.GL_CONTEXT_PROFILE_ES, 0)

	if window == nil {
		window, gl_context = open_window(sdl.GL_CONTEXT_PROFILE_CORE, 3)
	}

	if window == nil { return sdl_error("Could not open a window with 4× MSAA") }

	defer sdl.DestroyWindow(window)
	defer { _ = sdl.GL_DestroyContext(gl_context) }

	profile: i32

	if !sdl.GL_GetAttribute(.CONTEXT_PROFILE_MASK, &profile) { return sdl_error("Could not read the OpenGL profile") }

	vsync := sdl.GL_SetSwapInterval(1)

	if !vsync { fmt.eprintf("Vsync is unavailable: %s\n", sdl.GetError()) }

	view: harbor.Patrol_View
	error := harbor.patrol_view_init(&view, has_touchscreen())

	if error != "" {
		fmt.eprintln(error)

		return false
	}

	defer harbor.patrol_view_destroy(&view)

	renderer: Renderer
	defer renderer_destroy(&renderer)

	if !renderer_init(&renderer, sdl.gl_set_proc_address, profile == transmute(i32)sdl.GL_CONTEXT_PROFILE_ES) {
		return false
	}

	input := Input {
		app = &view.app,
		cursor = sdl.CreateSystemCursor(.POINTER),
	}

	if input.cursor == nil { return sdl_error("Could not create the pointer cursor") }

	defer {
		_ = sdl.SetCursor(sdl.GetDefaultCursor())
		sdl.DestroyCursor(input.cursor)
		delete(input.fingers)
	}

	return desktop_loop(window, &view, &renderer, &input, vsync)
}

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

desktop_loop :: proc(
	window: ^sdl.Window,
	view: ^harbor.Patrol_View,
	renderer: ^Renderer,
	input: ^Input,
	vsync: bool,
) -> bool {
	width, height: i32

	if !sdl.GetWindowSize(window, &width, &height) { return sdl_error("Could not read the window size") }

	input_resize(input, width, height)
	last := sdl.GetTicksNS()

	for {
		start := sdl.GetTicksNS()
		delta_ms := f64(start - last) / 1_000_000

		last = start
		event: sdl.Event

		for sdl.PollEvent(&event) {
			if !handle_event(input, &event) { return true }
		}

		flags := sdl.GetWindowFlags(window)

		if .HIDDEN in flags || .MINIMIZED in flags {
			sdl.Delay(32)
			continue
		}

		if !sdl.GetWindowSizeInPixels(window, &width, &height) { return sdl_error("Could not read the drawable size") }

		if width <= 0 || height <= 0 {
			sdl.Delay(32)
			continue
		}

		if !present_frame(window, view, renderer, {width, height}, delta_ms) { return false }

		if !vsync {
			// Keep rendering paced on displays that cannot synchronize buffer swaps.
			elapsed := sdl.GetTicksNS() - start

			if elapsed < 16_666_667 { sdl.DelayNS(16_666_667 - elapsed) }
		}
	}
}

present_frame :: proc(
	window: ^sdl.Window,
	view: ^harbor.Patrol_View,
	renderer: ^Renderer,
	size: [2]i32,
	ms: f64,
) -> bool {
	density_fit := fit(size.x, size.y)

	harbor.patrol_advance(&view.app, ms)
	px.frame_build(&view.frame, view.app.scene.root, f32(density_fit.scale))
	w := max(1, i32(math.round(harbor.WIDTH * density_fit.scale)))
	h := max(1, i32(math.round(harbor.HEIGHT * density_fit.scale)))

	renderer_draw(renderer, &view.frame, {(size.x - w) / 2, (size.y - h) / 2}, {w, h})

	if !sdl.GL_SwapWindow(window) { return sdl_error("Could not present the patrol frame") }

	return true
}

open_window :: proc(profile: sdl.GLProfile, minor: i32) -> (^sdl.Window, sdl.GLContext) {
	if !sdl.GL_SetAttribute(.CONTEXT_PROFILE_MASK, transmute(i32)profile) ||
	   !sdl.GL_SetAttribute(.CONTEXT_MINOR_VERSION, minor) {
		return nil, nil
	}

	window := sdl.CreateWindow("Lantern Harbor", harbor.WIDTH, harbor.HEIGHT, {.OPENGL, .RESIZABLE, .HIGH_PIXEL_DENSITY})

	if window == nil { return nil, nil }

	gl_context := sdl.GL_CreateContext(window)

	if gl_context == nil {
		sdl.DestroyWindow(window)

		return nil, nil
	}

	return window, gl_context
}

has_touchscreen :: proc() -> bool {
	count: i32
	devices := sdl.GetTouchDevices(&count)
	defer sdl.free(devices)

	for device in devices[:count] {
		if sdl.GetTouchDeviceType(device) == .DIRECT { return true }
	}

	return false
}

sdl_error :: proc(message: string) -> bool {
	fmt.eprintf("%s: %s\n", message, sdl.GetError())

	return false
}
