#+build !js

package pixora

import "core:mem"
import "core:testing"

import "../test_support"

@(test)
tree_inherits_transform_alpha_and_visibility_in_draw_order :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	root := object_create(scope)

	root.x, root.y, root.scale, root.alpha = 10, 20, 2, 0.5
	panel := object_add(root)

	panel.x, panel.y, panel.scale, panel.alpha = 3, 4, 3, 0.4
	texture := Texture {
		width = 8,
		height = 8,
	}
	sprite := object_add(panel, .Sprite)

	sprite.x, sprite.y, sprite.alpha = 1, 2, 0.5
	sprite.sprite = {
		texture = &texture,
		size = {2, 4},
	}
	overlay := object_add(panel, .Graphics)

	rect(&overlay.graphics, 0, 0, 2, 2)
	fill(&overlay.graphics, 0xffffff)
	hidden := object_add(root, .Sprite)

	hidden.visible = false
	hidden.sprite.texture = &texture

	frame: Frame

	frame_init(&frame)
	defer frame_destroy(&frame)

	frame_build(&frame, root, 1)
	testing.expect_value(t, len(frame.vertices), 8)
	testing.expect_value(t, frame.vertices[0].position, Vec2{22, 40})
	testing.expect_value(t, frame.vertices[2].position, Vec2{34, 64})
	testing.expect_value(t, frame.vertices[0].color[3], f32(0.1))
	testing.expect_value(t, len(frame.commands), 2)
	testing.expect_value(t, frame.commands[0], Draw_Command{texture = &texture, first = 0, count = 6, blend = .Normal})
	testing.expect_value(t, frame.commands[1], Draw_Command{texture = nil, first = 6, count = 6, blend = .Normal})
	destroy(panel)
	frame_build(&frame, root, 1)
	testing.expect_value(t, len(frame.vertices), 0)
}

@(private)
bounds :: proc(vertices: []Vertex) -> [2]Vec2 {
	lo, hi := vertices[0].position, vertices[0].position

	for v in vertices[1:] {
		for i in 0 ..< 2 {
			lo[i] = min(lo[i], v.position[i])
			hi[i] = max(hi[i], v.position[i])
		}
	}

	return {lo, hi}
}

@(test)
frame_draw_places_shared_meshes_in_order_and_reuses_warm_storage :: proc(t: ^testing.T) {
	tracker := test_support.heap_tracker(t)

	context.allocator = mem.tracking_allocator(tracker)
	scope := scope_create()
	root := object_create(scope)
	layer := object_add(root, .Frame_Draw)
	mesh: Graphics
	marker := object_create(scope, .Sprite)
	texture := Texture {
		width = 2,
		height = 2,
	}
	frame: Frame
	Data :: struct {
		graphics: ^Graphics,
		marker: ^Object,
		positions: [2]Vec2,
		runs: int,
	}
	data := Data {
		graphics = &mesh,
		marker = marker,
		positions = {{2, 1}, {4, 3}},
	}

	root.x, root.y, root.scale, root.alpha = 10, 20, 2, 0.5
	layer.x, layer.y, layer.scale, layer.alpha = 3, 4, 3, 0.5
	marker.x, marker.y, marker.sprite.texture = 1, 2, &texture
	rect(&mesh, 1, 2, 2, 3)
	fill(&mesh, 0xffffff, 0.5)
	frame_draw(layer, &data, proc(d: ^Data, draw: ^Frame_Draw) {
		d.runs += 1
		frame_place_graphics(draw, d.graphics, {d.positions[0], 2, 0.5})
		frame_place_object(draw, d.marker)
		frame_place_graphics(draw, d.graphics, {d.positions[1], 1, 1})
	})
	frame_init(&frame)
	frame_build(&frame, root, 1)
	testing.expect_value(t, frame.vertices[0].position, Vec2{40, 58})
	testing.expect_value(t, frame.vertices[0].color[3], f32(0.0625))
	testing.expect_value(t, frame.vertices[4].position, Vec2{22, 40})
	testing.expect_value(t, frame.vertices[8].position, Vec2{46, 58})
	testing.expect_value(t, len(frame.commands), 3)
	testing.expect_value(t, frame.commands[1], Draw_Command{texture = &texture, first = 6, count = 6, blend = .Normal})
	allocated := tracker.total_memory_allocated

	for _ in 0 ..< 12 {
		data.positions[0].x += 1
		frame_build(&frame, root, 1)
	}
	testing.expect_value(t, data.runs, 13)
	testing.expect_value(t, frame.vertices[0].position, Vec2{112, 58})
	testing.expect_value(t, tracker.total_memory_allocated, allocated)
	layer.visible = false
	frame_build(&frame, root, 1)
	testing.expect_value(t, data.runs, 13)
	testing.expect_value(t, len(frame.vertices), 0)
	frame_destroy(&frame)
	graphics_destroy(&mesh)
	dispose(scope)
	testing.expect_value(t, tracker.current_memory_allocated, 0)
}

@(test)
fill_and_centered_stroke_geometry :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	root := object_create(scope)
	filled := object_add(root, .Graphics)

	rect(&filled.graphics, 4, 7, 14, 21)
	fill(&filled.graphics, 0x88ead2, 0.25)
	stroke(&filled.graphics, 0xffffff, 2)
	testing.expect_value(t, bounds(filled.graphics.vertices[:4]), [2]Vec2{{4, 7}, {18, 28}})
	testing.expect_value(t, bounds(filled.graphics.vertices[4:]), [2]Vec2{{3, 6}, {19, 29}})
	testing.expect_value(t, len(filled.graphics.indices), 30)

	open := object_add(root, .Graphics)

	move_to(&open.graphics, -2, 4)
	line_to(&open.graphics, 8, 4)
	stroke(&open.graphics, 0xffffff, 4)
	testing.expect_value(t, bounds(open.graphics.vertices[:]), [2]Vec2{{-2, 2}, {8, 6}})

	concave := object_add(root, .Graphics)

	poly(&concave.graphics, {{0, 0}, {8, 0}, {8, 8}, {4, 4}, {0, 8}})
	fill(&concave.graphics, 0xffffff)
	area: f32

	for i := 0; i < len(concave.graphics.indices); i += 3 {
		a := concave.graphics.vertices[concave.graphics.indices[i]].position
		b := concave.graphics.vertices[concave.graphics.indices[i + 1]].position
		c := concave.graphics.vertices[concave.graphics.indices[i + 2]].position

		area += abs(cross(b - a, c - a)) / 2
	}
	testing.expect_value(t, area, f32(48))
}

@(test)
vertical_gradient_draws_a_textureless_strip_at_each_stop :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	art := object_create(scope, .Graphics)

	art.alpha = 0.5
	vertical_gradient_rect(
		&art.graphics,
		{5, 10},
		{30, 100},
		{{0, 0xff0000, 0.8}, {0.25, 0x00ff00, 0.5}, {1, 0x0000ff, 0}},
	)
	frame: Frame

	frame_init(&frame)
	defer frame_destroy(&frame)

	frame_build(&frame, art, 1)
	testing.expect_value(t, len(frame.vertices), 6)
	testing.expect_value(t, len(frame.indices), 12)
	testing.expect_value(t, len(frame.commands), 1)
	testing.expect_value(t, frame.commands[0], Draw_Command{texture = nil, first = 0, count = 12, blend = .Normal})
	colors := [?][4]f32{{1, 0, 0, 0.4}, {0, 1, 0, 0.25}, {0, 0, 1, 0}}
	rows := [?]f32{10, 35, 110}

	for color, i in colors {
		testing.expect_value(t, frame.vertices[2 * i].position, Vec2{5, rows[i]})
		testing.expect_value(t, frame.vertices[2 * i + 1].position, Vec2{35, rows[i]})
		testing.expect_value(t, frame.vertices[2 * i].color, color)
		testing.expect_value(t, frame.vertices[2 * i + 1].color, color)
	}
}

@(test)
tracks_draw_dependencies_and_reuses_warm_frame_storage :: proc(t: ^testing.T) {
	tracker := test_support.heap_tracker(t)

	context.allocator = mem.tracking_allocator(tracker)
	scope := scope_create()
	Data :: struct {
		width: Signal(f32),
		runs: int,
	}
	data := Data {
		width = signal(scope, f32(8)),
	}
	noise := signal(scope, false)
	obj := object_create(scope, .Graphics)
	position := computed(scope, &data, proc(d: ^Data) -> f32 { return get(d.width) * 2 })

	bind(obj, &obj.x, position)
	bind(obj, &obj.visible, noise)
	draw(obj, &data, proc(d: ^Data, g: ^Graphics) {
		d.runs += 1
		rect(g, 0, 0, get(d.width), 4)
		fill(g, 0xffffff)
	})
	testing.expect_value(t, data.runs, 1)
	set(noise, true)
	set(data.width, 8)
	testing.expect_value(t, data.runs, 1)
	set(data.width, 12)
	testing.expect_value(t, data.runs, 2)
	testing.expect_value(t, obj.x, f32(24))
	testing.expect(t, obj.visible)
	testing.expect_value(t, len(obj.graphics.indices), 6)

	frame: Frame

	frame_init(&frame)
	frame_build(&frame, obj, 1)
	allocated := tracker.total_memory_allocated

	for _ in 0 ..< 12 { frame_build(&frame, obj, 1) }
	testing.expect_value(t, tracker.total_memory_allocated, allocated)
	frame_destroy(&frame)
	destroy(obj)
	set(data.width, 14)
	testing.expect_value(t, data.runs, 2)
	dispose(scope)
	testing.expect_value(t, tracker.current_memory_allocated, 0)
}

@(test)
text_measures_utf8_lines_and_rasterizes_fallback_at_device_scale :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	display, body: Font

	testing.expect(t, font_init(&display, #load("../fixtures/orbitron-600.ttf", []byte)))
	testing.expect(t, font_init(&body, #load("../fixtures/inter-400.ttf", []byte)))
	obj := object_create(scope, .Text)

	obj.text = {
		value = "A↑\nÁ",
		font = &display,
		fallback = &body,
		size = 12,
		spacing = 2,
		line_height = 18,
		color = 0xffffff,
		align = .Center,
		stroke_width = 2,
	}
	testing.expect(t, text_glyph(&obj.text, '↑').font == &body)
	testing.expect(t, text_glyph(&obj.text, 'Á').font == &display)
	measured := text_measure(&obj.text)

	testing.expect_value(t, measured.y, f32(36))
	testing.expect(t, measured.x > 15 && measured.x < 30)
	obj.text.spacing = 0
	testing.expect(t, abs(text_measure(&obj.text).x - (measured.x - 2)) < 0.001)
	frame: Frame

	frame_init(&frame)
	defer frame_destroy(&frame)

	frame_build(&frame, obj, 1)
	testing.expect_value(t, len(frame.indices), 36)
	at_one := frame.atlas.glyphs[Glyph_Key{text_glyph(&obj.text, '↑'), 12, 0, 0}]

	frame_build(&frame, obj, 2.5)
	at_two := frame.atlas.glyphs[Glyph_Key{text_glyph(&obj.text, '↑'), 30, 0, 0}]

	testing.expect(t, at_two.size.y > at_one.size.y)
	testing.expect(t, at_two.texture != nil)
}

@(test)
tween_samples_after_delay_sequences_and_cancels_with_owner :: proc(t: ^testing.T) {
	tracker := test_support.heap_tracker(t)

	context.allocator = mem.tracking_allocator(tracker)
	scope := scope_create()
	owner := create_child(scope)
	value := signal(scope, f32(0))
	list: Tweens
	calls := 0

	complete :: proc(data: rawptr) { (^int)(data)^ += 1 }

	tween(
		&list,
		owner,
		value,
		{
			{to = 12, duration_ms = 100, delay_ms = 25, easing = .Ease_Out, on_complete = complete, data = &calls},
			{to = 4, duration_ms = 40, easing = .Ease_In_Out, on_complete = complete, data = &calls},
		},
	)
	tweens_advance(&list, 20)
	set(value, 4)
	tweens_advance(&list, 500, true)
	testing.expect_value(t, get(value), f32(4))
	tweens_advance(&list, 55)
	testing.expect_value(t, get(value), f32(10))
	tweens_advance(&list, 70)
	testing.expect_value(t, get(value), f32(8))
	testing.expect_value(t, calls, 1)
	tweens_advance(&list, 20)
	testing.expect_value(t, get(value), f32(4))
	testing.expect_value(t, calls, 2)

	replaced := tween(&list, owner, value, {{to = 8, duration_ms = 20, on_complete = complete, data = &calls}})

	tween(&list, owner, value, {{to = 20, duration_ms = 100, on_complete = complete, data = &calls}})
	testing.expect(t, disposed(replaced))
	tweens_advance(&list, 25)
	testing.expect_value(t, get(value), f32(8))
	dispose(owner)
	tweens_advance(&list, 100)
	testing.expect_value(t, get(value), f32(8))
	testing.expect_value(t, calls, 2)
	tweens_destroy(&list)
	dispose(scope)
	testing.expect_value(t, tracker.current_memory_allocated, 0)
}

@(test)
glyph_atlas_stays_bounded_across_changing_raster_sizes :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	owner := scope_create()
	defer dispose(owner)
	font: Font
	frame: Frame
	object := object_create(owner, .Text)

	testing.expect(t, font_init(&font, #load("../fixtures/inter-400.ttf", []byte)))
	frame_init(&frame)
	defer frame_destroy(&frame)

	object.text = {
		font = &font,
		value = "ABCDEW",
		color = 0xffffff,
	}

	for i in 0 ..< 100 {
		object.text.size = 220 + f32(i) / 8
		object.scale = 1 + f32(i % 3) / 64
		frame_build(&frame, object, 1)
		testing.expect_value(t, len(frame.indices), 36)
	}

	testing.expectf(t, len(frame.atlas.pages) <= 8, "atlas grew to %v pages", len(frame.atlas.pages))
	testing.expectf(t, len(frame.atlas.glyphs) < 240, "atlas cached %v glyphs", len(frame.atlas.glyphs))
}

@(test)
oversized_glyph_draws_with_nonempty_coverage_at_its_display_size :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	owner := scope_create()
	defer dispose(owner)
	font: Font
	frame: Frame
	object := object_create(owner, .Text)

	testing.expect(t, font_init(&font, #load("../fixtures/inter-400.ttf", []byte)))
	frame_init(&frame)
	defer frame_destroy(&frame)

	object.text = {
		font = &font,
		value = "W",
		size = 3000,
		color = 0xffffff,
	}
	frame_build(&frame, object, 1)
	testing.expect_value(t, len(frame.indices), 6)

	if len(frame.commands) == 0 { return }

	box := bounds(frame.vertices[:])

	testing.expect(t, box[1].x - box[0].x > 2000)
	for pixel in frame.commands[0].texture.pixels {
		if pixel > 0 { return }
	}

	testing.expect(t, false, "glyph coverage is empty")
}

@(test)
recycling_glyph_pages_updates_the_existing_texture_revision :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	owner := scope_create()
	defer dispose(owner)
	font: Font
	frame: Frame
	object := object_create(owner, .Text)

	testing.expect(t, font_init(&font, #load("../fixtures/inter-400.ttf", []byte)))
	frame_init(&frame)
	defer frame_destroy(&frame)

	object.text = {
		font = &font,
		value = "W",
		size = 1500,
		color = 0xffffff,
	}
	frame_build(&frame, object, 1)
	testing.expect_value(t, len(frame.commands), 1)

	if len(frame.commands) != 1 { return }

	texture := frame.commands[0].texture
	revision := texture.revision

	for _ in 0 ..< 18 {
		object.text.size += 200
		frame_build(&frame, object, 1)
		testing.expect_value(t, len(frame.indices), 6)
	}

	testing.expect(t, texture.revision > revision)
	testing.expectf(t, len(frame.atlas.pages) <= 8, "atlas grew to %v pages", len(frame.atlas.pages))
}
