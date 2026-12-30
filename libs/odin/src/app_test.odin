#+build !js

package pixora

import "core:testing"

import "../test_support"

@(private)
Empty_Payload :: struct {}

@(private)
App_Probe :: struct {
	app: ^App(Empty_Payload),
	builds, submissions: int,
	fail, request_again: bool,
	last: App_Render,
}

@(private)
app_probe_build :: proc(probe: ^App_Probe, _draw: ^Frame_Draw) {
	probe.builds += 1
}

@(private)
app_probe_submit :: proc(probe: ^App_Probe, render: App_Render) -> bool {
	probe.submissions += 1
	probe.last = render

	if probe.request_again { request_render(probe.app) }

	return !probe.fail
}

@(test)
app_idles_without_building_or_submitting_and_coalesces_requests :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}
	options := App_Options {
		initial = {size = {640, 480}},
		background = 0x112233,
	}

	testing.expect(t, app_create(&app, options))
	defer app_destroy(&app)

	frame_draw(object_add(app.root, .Frame_Draw), &probe, app_probe_build)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	for _ in 0 ..< 120 { app_run(&app, {16, false}, &probe, app_probe_submit) }

	testing.expect_value(t, [2]int{probe.builds, probe.submissions}, [2]int{1, 1})
	testing.expect_value(t, probe.last.background, Color(0x112233))
	request_render(&app)
	request_render(&app)
	app_run(&app, {16, true}, &probe, app_probe_submit)
	testing.expect_value(t, [2]int{probe.builds, probe.submissions}, [2]int{1, 1})
	app_run(&app, {16, false}, &probe, app_probe_submit)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, [2]int{probe.builds, probe.submissions}, [2]int{2, 2})
	app_destroy(&app)
	request_render(&app)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, [2]int{probe.builds, probe.submissions}, [2]int{2, 2})
}

@(test)
static_scene_submits_once_after_hidden_tick :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}

	testing.expect(t, app_create(&app, {initial = {size = {640, 480}}, background = 0x112233}))
	defer app_destroy(&app)

	shape := object_add(app.root, .Graphics)

	rect(&shape.graphics, 20, 20, 80, 80)
	fill(&shape.graphics, 0xffffff)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 1)

	app_run(&app, {0, true}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 1)
	app_run(&app, {0, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 2)
	testing.expect_value(t, probe.last.background, Color(0x112233))
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 2)
}

@(test)
app_retries_submission_and_keeps_redraws_requested_during_submission :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
		fail = true,
	}

	testing.expect(t, app_create(&app, {initial = {size = {640, 480}}}))
	defer app_destroy(&app)

	result := app_run(&app, {16, false}, &probe, app_probe_submit)

	testing.expect(t, result.submit_failed)
	probe.fail = false
	probe.request_again = true
	app_run(&app, {16, false}, &probe, app_probe_submit)
	probe.request_again = false
	app_run(&app, {16, false}, &probe, app_probe_submit)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 3)
}

@(test)
app_redraws_bound_scene_changes_and_every_visible_tick_in_always_mode :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	modes := [?]bool{false, true}

	for always in modes {
		app: App(Empty_Payload)
		probe := App_Probe {
			app = &app,
		}

		testing.expect(t, app_create(&app, {initial = {size = {640, 480}}, always_render = always}))
		defer app_destroy(&app)

		value := signal(app.scope, f32(1))
		node := object_add(app.root)

		bind(node, &node.x, value)
		app_run(&app, {16, false}, &probe, app_probe_submit)
		set(value, 2)
		set(value, 3)
		testing.expect_value(t, probe.submissions, 1)
		app_run(&app, {16, false}, &probe, app_probe_submit)
		app_run(&app, {16, false}, &probe, app_probe_submit)
		testing.expect_value(t, node.x, 3)
		testing.expect_value(t, probe.submissions, 3 if always else 2)
		destroy(node)
		app_run(&app, {16, false}, &probe, app_probe_submit)
		testing.expect_value(t, probe.submissions, 4 if always else 3)
	}
}

@(test)
viewport_fit_publishes_only_at_frame_start_and_clips :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}
	options := App_Options {
		viewport = {mode = .Fit, design = {200, 150}},
		initial = {size = {800, 300}, pixel_ratio = 3, safe_bounds = Rect{{240, 30}, {380, 270}}},
	}

	testing.expect(t, app_create(&app, options))
	defer app_destroy(&app)

	testing.expect_value(t, get(app.viewport.size), [2]f64{200, 150})
	testing.expect_value(t, get(app.viewport.safe_area), Rect{{20, 15}, {180, 135}})
	testing.expect_value(t, get(app.viewport.scale), 2)
	child := object_add(app.root, .Graphics)

	rect(&child.graphics, 190, 50, 40, 20)
	fill(&child.graphics, 0xffffff)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.last.placement.offset, [2]f64{200, 0})
	testing.expect_value(t, probe.last.frame.commands[0].kind, Command_Kind.Mask_Push)
	testing.expect_value(t, probe.last.frame.commands[2].kind, Command_Kind.Mask_Pop)
	viewport_measure(&app.viewport, {size = {120, 230}})
	viewport_measure(&app.viewport, {size = {200, 230}})
	testing.expect_value(t, get(app.viewport.orientation), Orientation.Landscape)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, get(app.viewport.orientation), Orientation.Portrait)
	testing.expect_value(t, probe.last.placement.offset, [2]f64{0, 40})
	testing.expect_value(t, get(app.viewport.scale), 1)
	testing.expect(t, child == app.root.first_child)
}

@(test)
viewport_resize_handles_collapsed_mount_late_insets_and_density :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}

	testing.expect(t, !app_create(&app, {viewport = {mode = .Fit, design = {0, 20}}}))
	testing.expect(t, app_create(&app))
	defer app_destroy(&app)

	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 0)
	testing.expect_value(t, get(app.viewport.scale), 1)
	viewport_measure(&app.viewport, {size = {375, 812}})
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, get(app.viewport.size), [2]f64{375, 812})
	testing.expect_value(t, get(app.viewport.safe_area), Rect{{}, {375, 812}})
	viewport_measure(&app.viewport, {size = {375, 812}, safe_bounds = Rect{{40, 59}, {315, 723}}})
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, get(app.viewport.safe_area), Rect{{40, 59}, {315, 723}})
	testing.expect_value(t, probe.submissions, 1)
	viewport_measure(&app.viewport, {size = {375, 812}, pixel_ratio = 2, safe_bounds = Rect{{400, 900}, {2, 3}}})
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, get(app.viewport.safe_area), Rect{{375, 812}, {}})
	testing.expect_value(t, probe.submissions, 2)
	testing.expect_value(t, probe.last.pixel_ratio, 2)
}

@(test)
app_redraws_graphics_effects_and_scene_tweens_then_goes_idle :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}

	testing.expect(t, app_create(&app, {initial = {size = {320, 200}}}))
	defer app_destroy(&app)

	alpha := signal(app.scope, f32(0))

	setup :: proc(value: ^Signal(f32), scene: ^Scene, _payload: Empty_Payload) -> string {
		object := object_add(scene.root, .Graphics)

		draw(object, value, proc(opacity: ^Signal(f32), graphics: ^Graphics) {
			rect(graphics, 1, 1, 10, 10)
			fill(graphics, 0xffaabb, get(opacity^))
		})
		tween(&scene.tweens, scene.scope, value^, {{to = 1, duration_ms = 32, delay_ms = 32}})

		return ""
	}

	scene_register(&app.scenes, "graphics", &alpha, setup)
	scene_go_to(&app.scenes, "graphics", {})
	for _ in 0 ..< 4 { app_run(&app, {16, false}, &probe, app_probe_submit) }

	testing.expect_value(t, get(alpha), 1)
	testing.expect_value(t, probe.submissions, 4)

	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 4)
	set(alpha, 0.5)
	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 5)
	testing.expect_value(t, probe.last.frame.vertices[0].color.a, 0.5)
}

@(test)
drawing_order_parent_and_mask_changes_wake_idle_apps :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app, other: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}
	other_probe := App_Probe {
		app = &other,
	}
	options := App_Options {
		initial = {size = {320, 200}},
	}

	testing.expect(t, app_create(&app, options))
	defer app_destroy(&app)

	testing.expect(t, app_create(&other, options))
	defer app_destroy(&other)

	first := object_add(app.root)
	second := object_add(app.root)
	tick := App_Tick{16, false}

	app_run(&app, tick, &probe, app_probe_submit)
	app_run(&other, tick, &other_probe, app_probe_submit)
	testing.expect(t, object_move_before(second, first))
	app_run(&app, tick, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 2)
	testing.expect(t, object_reparent(second, other.root))
	app_run(&app, tick, &probe, app_probe_submit)
	app_run(&other, tick, &other_probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 3)
	testing.expect_value(t, other_probe.submissions, 2)

	mask := Rect{{}, {50, 50}}

	testing.expect(t, object_set_mask(second, mask))
	app_run(&other, tick, &other_probe, app_probe_submit)
	testing.expect_value(t, other_probe.submissions, 3)
	testing.expect(t, object_set_mask(second, mask))
	app_run(&other, tick, &other_probe, app_probe_submit)
	testing.expect_value(t, other_probe.submissions, 3)
	testing.expect(t, object_set_mask(second, nil))
	app_run(&other, tick, &other_probe, app_probe_submit)
	testing.expect_value(t, other_probe.submissions, 4)
}

@(test)
placement_uses_actual_backing_dimensions_in_resize_and_fit :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fluid := viewport_placement({400, 240}, {})
	fitted := viewport_placement({500.5, 300}, {200, 150})

	testing.expect_value(t, app_pixel_viewport(fluid, {600, 360}), App_Pixel_Viewport{{}, {600, 360}})
	testing.expect_value(t, app_pixel_viewport(fitted, {1001, 600}), App_Pixel_Viewport{{100, 0}, {800, 600}})
}

@(test)
app_settles_animated_text_at_the_exact_raster_then_idles :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}
	font: Font

	testing.expect(t, app_create(&app, {initial = {size = {320, 200}}}))
	defer app_destroy(&app)

	testing.expect(t, font_init(&font, #load("../fixtures/inter-400.ttf", []byte)))
	text := object_add(app.root, .Text)
	size := signal(app.scope, f32(64.25))

	text.text = {
		font = &font,
		value = "A",
		color = 0xffffff,
	}
	bind(text, &text.text.size, size)
	frame_draw(object_add(app.root, .Frame_Draw), &probe, app_probe_build)
	for i in 0 ..< 4 {
		set(size, 64.25 + f32(i))
		app_run(&app, {16, false}, &probe, app_probe_submit)
	}

	animated := probe.last.frame.vertices[0]

	app_run(&app, {16, false}, &probe, app_probe_submit)
	testing.expect_value(t, probe.submissions, 5)
	testing.expect(t, probe.last.frame.vertices[0] != animated)

	exact: Frame

	frame_init(&exact)
	defer frame_destroy(&exact)

	frame_build(&exact, text, 1)
	testing.expect_value(t, probe.last.frame.vertices[0].position, exact.vertices[0].position)
	testing.expect_value(t, probe.last.frame.vertices[2].position, exact.vertices[2].position)
	testing.expect_value(
		t,
		probe.last.frame.vertices[2].uv - probe.last.frame.vertices[0].uv,
		exact.vertices[2].uv - exact.vertices[0].uv,
	)
	for _ in 0 ..< 4 { app_run(&app, {16, false}, &probe, app_probe_submit) }
	testing.expect_value(t, [2]int{probe.builds, probe.submissions}, [2]int{5, 5})
}
