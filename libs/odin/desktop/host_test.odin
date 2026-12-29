package desktop

import "core:testing"
import sdl "vendor:sdl3"

@(test)
window_events_invalidate_idle_drawables :: proc(t: ^testing.T) {
	testing.expect(t, needs_redraw(.WINDOW_EXPOSED))
	testing.expect(t, needs_redraw(.WINDOW_RESTORED))
	testing.expect(t, needs_redraw(.WINDOW_PIXEL_SIZE_CHANGED))
	testing.expect(t, !needs_redraw(.WINDOW_MOUSE_ENTER))
	testing.expect(t, !needs_redraw(sdl.EventType.KEY_DOWN))
}
