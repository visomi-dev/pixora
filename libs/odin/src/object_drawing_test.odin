#+build !js

package pixora

import "core:math"
import "core:mem"
import "core:testing"

import "../test_support"

@(test)
affine_sprite_crop_anchor_and_inherited_tint :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	root := object_create(scope)

	root.x, root.y, root.pivot = 10, 20, {1, 2}
	root.rotation, root.scale_axes, root.tint, root.blend = math.PI / 2, {2, 3}, 0x80ff40, .Add
	sprite := object_add(root, .Sprite)
	texture := Texture {
		width = 32,
		height = 16,
	}

	sprite.x, sprite.y, sprite.skew = 3, 4, {math.PI / 6, math.PI / 6}
	sprite.tint = 0xff8080
	sprite.sprite = {
		texture = &texture,
		anchor = {0.5, 0.5},
		source = {{8, 4}, {8, 4}},
	}
	expect_point(t, object_to_world(sprite, {1, 2}), {-2.6961524, 27.732051})
	local, ok := object_to_local(sprite, {-2.6961524, 27.732051})

	testing.expect(t, ok)
	expect_point(t, local, {1, 2})
	testing.expect_value(t, object_local_bounds(sprite), Rect{{-4, -2}, {8, 4}})
	frame: Frame

	frame_init(&frame)
	defer frame_destroy(&frame)

	frame_build(&frame, root, 1)
	expect_point(t, frame.vertices[0].position, object_to_world(sprite, {-4, -2}))
	expect_point(t, frame.vertices[1].position, object_to_world(sprite, {4, -2}))
	testing.expect_value(t, frame.vertices[0].uv, Vec2{0.25, 0.25})
	testing.expect_value(t, frame.vertices[2].uv, Vec2{0.5, 0.5})
	testing.expect_value(t, frame.vertices[2].color, [4]f32{128.0 / 255, 128.0 / 255, 32.0 / 255, 1})
	testing.expect_value(t, frame.commands[0].blend, Blend_Mode.Add)
	sprite.blend = .Normal
	frame_build(&frame, root, 1)
	testing.expect_value(t, frame.commands[0].blend, Blend_Mode.Normal)
	sprite.scale_axes.x = 0
	_, invertible := object_to_local(sprite, {})

	testing.expect(t, !invertible)
	testing.expect(t, object_hit_test(root, {}) == nil)
	sprite.sprite.source.origin.x = 30
	frame_build(&frame, root, 1)
	testing.expect_value(t, len(frame.commands), 0)
}

@(test)
reorder_and_reparent_preserve_world_and_transfer_scope :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	root := object_create(scope)
	old, destination := object_add(root), object_add(root)
	first, second := object_add(old, .Graphics), object_add(old, .Graphics)

	paint_test_rect(first, {{}, {5, 5}}, 0xff0000)
	paint_test_rect(second, {{}, {5, 5}}, 0x00ff00)
	testing.expect(t, object_hit_test(root, {1, 1}) == second)
	testing.expect(t, object_move_before(second, first))
	testing.expect(t, object_hit_test(root, {1, 1}) == first)
	testing.expect(t, !object_move_before(second, destination))
	testing.expect(t, !object_reparent(old, first))
	destination.scale_axes.x = 0
	testing.expect(t, !object_reparent(first, destination))
	testing.expect(t, first.parent == old)
	destination.x, destination.rotation, destination.scale_axes = 12, 0.4, {-3, 1.5}
	first.pivot = {0.5, 0.25}
	pose := object_world_transform(first)
	child_scope := first.scope

	testing.expect(t, object_reparent(first, destination))
	expect_point(t, object_world_transform(first).position, pose.position)
	expect_point(t, object_world_transform(first).down, pose.down)
	expect_point(t, object_world_transform(first).right, pose.right)
	destroy(old)
	testing.expect(t, !disposed(child_scope))
	testing.expect(t, object_hit_test(root, {1, 1}) == first)
	destroy(destination)
	testing.expect(t, disposed(child_scope))
	testing.expect(t, object_hit_test(root, {1, 1}) == nil)
}

@(test)
mask_bounds_and_hits_follow_ancestors_and_graphics_lifetime :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	root := object_create(scope)
	parent := object_add(root)
	content := object_add(parent, .Graphics)
	mask := object_add(root, .Graphics)

	parent.x = 10
	paint_test_rect(content, {{}, {20, 20}}, 0xffffff)
	poly(&mask.graphics, {{0, 0}, {10, 0}, {0, 10}})
	fill(&mask.graphics, 0xffffff)
	mask.x, mask.y = 12, 2
	testing.expect(t, object_set_mask(parent, Rect{{}, {8, 8}}))
	testing.expect(t, object_set_mask(content, mask))
	testing.expect(t, !object_set_mask(mask, parent))
	testing.expect(t, !object_set_mask(mask, mask))
	testing.expect_value(t, object_local_bounds(parent), Rect{{2, 2}, {6, 6}})
	testing.expect_value(t, object_world_bounds(content), Rect{{12, 2}, {6, 6}})
	testing.expect(t, object_hit_test(root, {14, 4}) == content)
	testing.expect(t, object_hit_test(root, {17.5, 7.5}) == nil)
	testing.expect(t, object_hit_test(content, {19, 3}) == nil)
	parent.visible = false
	testing.expect(t, object_hit_test(content, {13, 3}) == nil)
	parent.visible = true
	mask.visible = false
	testing.expect(t, object_hit_test(root, {13, 3}) == nil)
	testing.expect_value(t, object_world_bounds(parent), Rect{})
	destroy(mask)
	testing.expect(t, object_hit_test(root, {17.5, 7.5}) == content)
}

@(test)
blur_steps_distribute_strength_over_four_passes_per_axis :: proc(t: ^testing.T) {
	steps := blur_steps(8)
	variance: f32

	for spacing, i in steps {
		testing.expect(t, spacing > 0)

		if i > 0 { testing.expect_value(t, spacing, steps[i - 1] / 2) }

		variance += spacing * spacing
	}
	testing.expect(t, abs(variance - 64) < 0.0001)
	testing.expect_value(t, blur_steps(0), {})
}

@(test)
nested_masks_filters_and_blends_emit_balanced_commands_without_warm_allocations :: proc(t: ^testing.T) {
	tracker := test_support.heap_tracker(t)

	context.allocator = mem.tracking_allocator(tracker)
	scope := scope_create()
	defer dispose(scope)
	root := object_create(scope)
	container := object_add(root)
	content := object_add(container, .Graphics)
	last := object_add(root, .Graphics)
	filters := [?]Filter{Alpha_Filter(0.5), Blur_Filter(8)}

	container.filters = filters[:]
	paint_test_rect(content, {{2, 2}, {8, 8}}, 0xffffff)
	paint_test_rect(last, {{20, 20}, {4, 4}}, 0xffffff)
	object_set_mask(container, Rect{{}, {12, 12}})
	object_set_mask(content, Rect{{3, 3}, {6, 6}})
	content.blend = .Screen
	frame: Frame

	frame_init(&frame)
	defer frame_destroy(&frame)

	frame_build(&frame, root, 1)
	testing.expect_value(t, len(frame.commands), 8)
	kinds := [?]Command_Kind{.Mask_Push, .Layer_Begin, .Mask_Push, .Draw, .Mask_Pop, .Layer_End, .Mask_Pop, .Draw}

	for kind, i in kinds { testing.expect_value(t, frame.commands[i].kind, kind) }

	testing.expect_value(t, frame.commands[2].first, frame.commands[4].first)
	testing.expect_value(t, frame.commands[2].count, frame.commands[4].count)
	testing.expect_value(t, frame.commands[3].blend, Blend_Mode.Screen)
	testing.expect_value(t, frame.commands[7].blend, Blend_Mode.Normal)
	testing.expect_value(t, frame.layers[0].bounds, Rect{{-13, -13}, {38, 38}})
	allocated := tracker.total_memory_allocated

	for _ in 0 ..< 12 { frame_build(&frame, root, 1) }

	testing.expect_value(t, tracker.total_memory_allocated, allocated)
	container.filters = nil
	object_set_mask(container, nil)
	object_set_mask(content, nil)
	content.blend = .Inherit
	frame_build(&frame, root, 1)
	testing.expect_value(t, len(frame.commands), 1)
	testing.expect_value(t, len(frame.layers), 0)
	testing.expect_value(t, tracker.total_memory_allocated, allocated)
}

@(test)
paths_draw_and_hit_ellipses_arcs_and_bezier_segments :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	shape := object_create(scope, .Graphics)
	g := &shape.graphics

	ellipse(g, {6, 8}, {6, 4})
	fill(g, 0xffffff)
	testing.expect_value(t, object_local_bounds(shape), Rect{{0, 4}, {12, 8}})
	testing.expect(t, object_hit_test(shape, {6, 8}) == shape)
	testing.expect(t, object_hit_test(shape, {0, 4}) == nil)
	arc(g, {{20, 0}, 5, 0, math.PI / 2, false})
	line_to(g, 20, 0)
	close_path(g)
	fill(g, 0xffffff)
	testing.expect(t, object_hit_test(shape, {22, 2}) == shape)
	testing.expect(t, object_hit_test(shape, {22, -2}) == nil)
	arc(g, {{30, 0}, 5, 0, -math.PI / 2, true})
	line_to(g, 30, 0)
	close_path(g)
	fill(g, 0xffffff)
	testing.expect(t, object_hit_test(shape, {32, -2}) == shape)
	move_to(g, 0, 20)
	quadratic_to(g, {5, 30}, {10, 20})
	move_to(g, 10, 20)
	bezier_to(g, {12, 16}, {18, 16}, {20, 20})
	fill(g, 0xffffff)
	testing.expect(t, object_hit_test(shape, {5, 23}) == shape)
	testing.expect(t, object_hit_test(shape, {15, 18}) == shape)
	testing.expect(t, object_hit_test(shape, {15, 15}) == nil)
}

@(test)
text_wrap_preserves_words_and_aligns_inside_the_measured_width :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)
	font: Font

	testing.expect(t, font_init(&font, #load("../fixtures/inter-400.ttf", []byte)))
	obj := object_create(scope, .Text)
	label := &obj.text

	label^ = {
		font = &font,
		size = 20,
		line_height = 24,
		color = 0xffffff,
		value = "WWW",
	}
	word_width := text_measure(label).x

	label.value = "WWW Í\r\nW"
	label.wrap_width = word_width
	label.anchor = {0.5, 0.5}
	label.align = .Right
	testing.expect_value(t, text_measure(label), Vec2{word_width, 72})
	testing.expect_value(t, object_local_bounds(obj), Rect{{-word_width / 2, -36}, {word_width, 72}})
	frame: Frame

	frame_init(&frame)
	defer frame_destroy(&frame)

	frame_build(&frame, obj, 2)
	testing.expect_value(t, len(frame.vertices), 20)
	x := frame.vertices[16].position.x

	label.align = .Left
	frame_build(&frame, obj, 2)
	testing.expect(t, x > frame.vertices[16].position.x)
	label.wrap_width = word_width / 4
	label.value = "WWW"
	testing.expect_value(t, text_measure(label), Vec2{word_width, 24})
	glyph_count := len(frame.atlas.glyphs)

	for i in 0 ..< 10 {
		obj.rotation = f32(i) * 0.17
		obj.scale_axes = {f32(i + 1), 0.5}
		frame_build(&frame, obj, 2)
	}

	testing.expect_value(t, len(frame.atlas.glyphs), glyph_count)
	label.value = ""
	testing.expect_value(t, object_local_bounds(obj), Rect{})
}

@(private)
expect_point :: proc(t: ^testing.T, actual, expected: Vec2) {
	testing.expect(t, length(actual - expected) < 0.0001)
}

@(private)
paint_test_rect :: proc(obj: ^Object, area: Rect, color: Color) {
	rect(&obj.graphics, area.origin.x, area.origin.y, area.size.x, area.size.y)
	fill(&obj.graphics, color)
}

@(test)
reparent_keeps_uniform_scale_and_rotation_editable :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	owner := scope_create()
	defer dispose(owner)
	root := object_create(owner)
	source, destination := object_add(root), object_add(root)
	object := object_add(source)

	source.scale, source.rotation = 2, math.PI / 3
	destination.scale, destination.rotation = 4, math.PI / 6
	testing.expect(t, object_reparent(object, destination))
	testing.expect(t, abs(object.scale - 0.5) < 0.001)
	testing.expect(t, abs(object.rotation - math.PI / 6) < 0.001)
	expect_point(t, object.scale_axes, {1, 1})
	expect_point(t, object.skew, {})

	object.scale, object.rotation = 0.25, 0
	expect_point(t, object_world_transform(object).right, {math.sqrt(f32(3)) / 2, 0.5})
	expect_point(t, object_world_transform(object).down, {-0.5, math.sqrt(f32(3)) / 2})
}

@(test)
frame_draw_can_destroy_its_own_object :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	owner := scope_create()
	defer dispose(owner)
	root := object_create(owner)
	drawer := object_add(root, .Frame_Draw)
	sibling := object_add(root, .Graphics)
	scope := drawer.scope
	frame: Frame

	frame_init(&frame)
	defer frame_destroy(&frame)

	frame_draw(drawer, drawer, proc(object: ^Object, _: ^Frame_Draw) { destroy(object) })
	paint_test_rect(sibling, {{}, {5, 5}}, 0xff0000)
	frame_build(&frame, root, 1)
	testing.expect(t, disposed(scope))
	testing.expect_value(t, len(frame.commands), 1)
}

@(test)
frame_draw_can_destroy_its_parent_inside_a_masked_layer :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	owner := scope_create()
	defer dispose(owner)
	root := object_create(owner)
	parent := object_add(root)
	drawer, inner := object_add(parent, .Frame_Draw), object_add(parent, .Graphics)
	sibling := object_add(root, .Graphics)
	mask := object_create(owner, .Graphics)
	filters := [?]Filter{Alpha_Filter(0.5)}
	frame: Frame

	frame_init(&frame)
	defer frame_destroy(&frame)

	paint_test_rect(mask, {{}, {5, 5}}, 0xffffff)
	parent.filters = filters[:]
	testing.expect(t, object_set_mask(parent, mask))
	frame_draw(drawer, parent, proc(object: ^Object, _: ^Frame_Draw) { destroy(object) })
	paint_test_rect(inner, {{}, {5, 5}}, 0x00ff00)
	paint_test_rect(sibling, {{}, {5, 5}}, 0xff0000)
	scope := parent.scope

	frame_build(&frame, root, 1)
	testing.expect(t, disposed(scope))
	depth := 0

	for command in frame.commands {
		#partial switch command.kind {
		case .Mask_Push, .Layer_Begin:
			depth += 1
		case .Mask_Pop, .Layer_End:
			depth -= 1
		}
	}

	testing.expect_value(t, depth, 0)
	frame_build(&frame, root, 1)
	testing.expect_value(t, len(frame.commands), 1)
}
