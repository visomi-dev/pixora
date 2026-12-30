package desktop

import "core:testing"
import sdl "vendor:sdl3"

@(test)
window_events_invalidate_idle_drawables :: proc(t: ^testing.T) {
	testing.expect(t, needs_redraw(.WINDOW_EXPOSED))
	testing.expect(t, needs_redraw(.WINDOW_RESTORED))
	testing.expect(t, needs_redraw(.WINDOW_FOCUS_GAINED))
	testing.expect(t, needs_redraw(.WINDOW_PIXEL_SIZE_CHANGED))
	testing.expect(t, !needs_redraw(.WINDOW_MOUSE_ENTER))
	testing.expect(t, !needs_redraw(sdl.EventType.KEY_DOWN))
}

@(test)
drawable_requires_the_current_context_and_window_surface :: proc(t: ^testing.T) {
	gl_context := sdl.GLContext(rawptr(uintptr(1)))
	surface := rawptr(uintptr(2))
	old_surface := rawptr(uintptr(3))

	testing.expect(t, drawable_matches(gl_context, gl_context, surface, surface))
	testing.expect(t, !drawable_matches(gl_context, gl_context, surface, old_surface))
	testing.expect(t, !drawable_matches(gl_context, nil, surface, surface))
	testing.expect(t, !drawable_matches(nil, nil, surface, surface))
	testing.expect(t, !drawable_matches(gl_context, gl_context, nil, nil))
}

@(test)
hidden_window_or_empty_backing_skips_drawing :: proc(t: ^testing.T) {
	testing.expect(t, !window_hidden({}, {400, 300}))
	testing.expect(t, window_hidden({.HIDDEN}, {400, 300}))
	testing.expect(t, window_hidden({.MINIMIZED}, {400, 300}))
	testing.expect(t, window_hidden({}, {0, 300}))
}

@(test)
wheel_keeps_sdl_natural_scroll_direction :: proc(t: ^testing.T) {
	input: Window_Input

	window_input_size(&input, {100, 100}, window_scale(1, 1), {100, 100})
	event := sdl.MouseWheelEvent {
		x = 0.5,
		y = -1,
		mouse_x = 20,
		mouse_y = 20,
	}

	for direction in ([?]sdl.MouseWheelDirection{.NORMAL, .FLIPPED}) {
		event.direction = direction
		wheel, ok := window_wheel(&input, event)

		testing.expect(t, ok)
		testing.expect_value(t, wheel.delta, [2]f64{-20, 40})
	}
}

@(test)
window_scale_maps_logical_geometry_and_backing_density :: proc(t: ^testing.T) {
	cases := [?]struct {
		density, display: f32,
		coords: [2]i32,
		pixel_ratio: f32,
	} {
		{1, 1, {400, 300}, 1},
		{1, 1.5, {600, 450}, 1.5},
		{1, 2, {800, 600}, 2},
		{1.5, 1.5, {400, 300}, 1.5},
		{2, 2, {400, 300}, 2},
		{2, 0, {400, 300}, 2},
		{0, 0, {400, 300}, 1},
	}

	for sample in cases {
		scale := window_scale(sample.density, sample.display)
		logical := [2]i32{400, 300}

		testing.expect_value(t, initial_size(logical, {1024, 768}, scale), sample.coords)
		testing.expect_value(t, scale.pixel_ratio, sample.pixel_ratio)
		testing.expect_value(t, rounded_size(([2]f64)(sample.coords) * scale.points_per_coord), logical)

		safe := logical_bounds({0, sample.coords.y / 10, sample.coords.x, sample.coords.y * 9 / 10}, scale)

		testing.expect_value(t, safe.origin, {0, 30})
		testing.expect_value(t, safe.size, {400, 270})
	}
}

@(test)
initial_size_fits_within_usable_display_bounds :: proc(t: ^testing.T) {
	testing.expect_value(t, initial_size({420, 740}, {1000, 740}, window_scale(1, 2)), {420, 740})
	testing.expect_value(t, initial_size({640, 480}, {960, 1000}, window_scale(1, 2)), {960, 720})
}
