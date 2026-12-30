package desktop

import "core:testing"
import sdl "vendor:sdl3"

import px "pixora:src"

@(test)
window_events_invalidate_idle_drawables :: proc(t: ^testing.T) {
	testing.expect(t, needs_redraw(.WINDOW_EXPOSED))
	testing.expect(t, needs_redraw(.WINDOW_RESTORED))
	testing.expect(t, needs_redraw(.WINDOW_PIXEL_SIZE_CHANGED))
	testing.expect(t, !needs_redraw(.WINDOW_MOUSE_ENTER))
	testing.expect(t, !needs_redraw(sdl.EventType.KEY_DOWN))
}

@(test)
wheel_keeps_sdl_natural_scroll_direction :: proc(t: ^testing.T) {
	placement := px.Viewport_Placement {
		size = {100, 100},
		scale = 1,
	}
	event := sdl.MouseWheelEvent {
		x = 0.5,
		y = -1,
		mouse_x = 20,
		mouse_y = 20,
	}

	for direction in ([?]sdl.MouseWheelDirection{.NORMAL, .FLIPPED}) {
		event.direction = direction
		wheel, ok := window_wheel(placement, event)

		testing.expect(t, ok)
		testing.expect_value(t, wheel.delta, [2]f64{-20, 40})
	}
}
