#+build !js

package pixora

import "core:math"
import "core:testing"

import "../test_support"

@(test)
layout_draws_raw_wrapped_text_at_the_measured_width :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	font: Font

	ui_test_init(&game)
	defer app_destroy(&game.app)

	testing.expect(t, font_init(&font, #load("../fixtures/inter-400.ttf", []byte)))
	text := object_add(game.app.root, .Text)

	text.text = {
		value = "Wrap these words",
		font = &font,
		size = 20,
		wrap_width = 200,
	}
	root, _ := layout_root(&game.app.layout, game.app.root)
	slot, _ := layout_add(root, text, {width = f32(70)})

	ui_test_frame(&game)
	testing.expect(t, slot.rect.?.size.y > 30)
	testing.expect_value(t, object_local_bounds(text).size.y, slot.rect.?.size.y)
	right: f32

	for vertex in game.probe.last.frame.vertices { right = max(right, vertex.position.x) }

	testing.expectf(t, right <= 70, "drawn text extends to %v", right)
	testing.expect_value(t, text.text.wrap_width, 200)
	layout_detach(slot)
	testing.expect(t, object_local_bounds(text).size.y < 30)
}

@(test)
redrawing_a_detached_graphics_mask_wakes_its_users :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test

	ui_test_init(&game)
	defer app_destroy(&game.app)

	mask := object_create(game.app.scope, .Graphics)
	width := signal(game.app.scope, f32(10))
	target := object_add(game.app.root, .Graphics)

	draw(mask, &width, proc(value: ^Signal(f32), g: ^Graphics) {
		rect(g, 0, 0, get(value^), 20)
		fill(g, 0xffffff)
	})
	rect(&target.graphics, 0, 0, 100, 100)
	fill(&target.graphics, 0xffffff)
	testing.expect(t, object_set_mask(target, mask))
	ui_test_frame(&game)
	before := game.probe.submissions

	set(width, 20)
	ui_test_frame(&game)
	testing.expect_value(t, game.probe.submissions, before + 1)
}

@(test)
rounded_rectangles_increase_detail_with_radius :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	small, large: Graphics
	defer graphics_destroy(&small)
	defer graphics_destroy(&large)

	round_rect(&small, 0, 0, 20, 20, 4)
	fill(&small, 0xffffff)
	round_rect(&large, 0, 0, 400, 400, 100)
	fill(&large, 0xffffff)
	testing.expectf(
		t,
		len(large.indices) > len(small.indices),
		"large: %d, small: %d",
		len(large.indices),
		len(small.indices),
	)
}

@(test)
fill_triangulates_a_polygon_with_repeated_vertices :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	graphics: Graphics
	defer graphics_destroy(&graphics)

	poly(&graphics, {{0, 0}, {10, 0}, {0, 10}, {0, 0}, {-10, 0}, {0, -10}})
	fill(&graphics, 0xffffff)
	area: f32

	for i := 0; i < len(graphics.indices); i += 3 {
		a := graphics.vertices[graphics.indices[i]].position
		b := graphics.vertices[graphics.indices[i + 1]].position
		c := graphics.vertices[graphics.indices[i + 2]].position

		area += math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / 2
	}

	testing.expect_value(t, area, 100)
}
