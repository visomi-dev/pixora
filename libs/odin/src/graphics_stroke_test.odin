#+build !js

package pixora

import "core:testing"

import "../test_support"

@(test)
stroke_keeps_acute_miters_within_the_limit_and_bevels_sharper_turns :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	for side in ([?]f32{-1, 1}) {
		art: Graphics

		defer graphics_destroy(&art)

		move_to(&art, -50, 0)
		line_to(&art, 0, 0)
		line_to(&art, -50, side * 11)
		stroke(&art, 0xffffff, 4)
		miter := bounds(art.vertices[:])

		testing.expect(t, miter[1].x > 17 && miter[1].x < 20, "expected a miter below the 10:1 ratio")

		graphics_destroy(&art)
		move_to(&art, -50, 0)
		line_to(&art, 0, 0)
		line_to(&art, -50, side * 6)
		stroke(&art, 0xffffff, 4)
		bevel := bounds(art.vertices[:])

		testing.expect(t, bevel[1].x > 0 && bevel[1].x < 1, "expected a bevel above the 10:1 ratio")
		testing.expect_value(t, len(art.indices), 15)
	}
}
