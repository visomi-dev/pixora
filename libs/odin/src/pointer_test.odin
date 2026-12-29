#+build !js

package pixora

import "core:testing"

import "../test_support"

@(private)
Pointer_Probe :: struct {
	samples: [dynamic]Pointer_Sample,
	target: ^Object,
	destroy_on: Maybe(Pointer_Notice),
	follow: bool,
}

@(private)
observe_pointer :: proc(probe: ^Pointer_Probe, sample: Pointer_Sample) -> string {
	append(&probe.samples, sample)

	if probe.follow && sample.phase == .Move {
		probe.target.x += (sample.local.x - 10) * probe.target.scale
	}

	if probe.destroy_on == sample.phase {
		probe.destroy_on = nil
		destroy(probe.target)
	}

	return ""
}

@(private)
pointer_test_target :: proc(parent: ^Object, probe: ^Pointer_Probe) -> ^Object {
	object := object_add(parent, .Graphics)

	object.x, object.y, object.scale = 40, 50, 2
	rect(&object.graphics, 0, 0, 70, 70)
	fill(&object.graphics, 0xffffff)

	probe.target = object

	for i in 0 ..= int(Pointer_Notice.Tap) {
		pointer_on(object, Pointer_Notice(i), object.scope, probe, observe_pointer)
	}

	return object
}

@(private)
expect_pointer :: proc(p: ^Input_Probe, probe: ^Pointer_Probe, index: int, phase: Pointer_Notice, local: Vec2) {
	if !testing.expect(p.t, index < len(probe.samples)) { return }

	sample := probe.samples[index]

	testing.expect_value(p.t, sample.phase, phase)
	testing.expect_value(p.t, sample.local, local)
}

@(test)
pointer_respects_local_transforms_passive_hits_and_capture :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	probe: Pointer_Probe
	removed: Pointer_Probe

	input_test_setup(&p, t)
	defer input_test_close(&p)
	defer delete(probe.samples)
	defer delete(removed.samples)

	target := pointer_test_target(p.app.root, &probe)
	foreground := object_add(p.app.root, .Graphics)
	child := object_add(foreground, .Graphics)

	rect(&foreground.graphics, 40, 50, 50, 50)
	fill(&foreground.graphics, 0x00ff00)
	rect(&child.graphics, 40, 50, 50, 50)
	fill(&child.graphics, 0xff0000)
	child.interaction = .Static
	foreground.interaction = .None
	testing.expect(t, object_hit_test(p.app.root, {60, 74}) == child)
	testing.expect(t, object_hit_test(p.app.root, {60, 74}, .Interaction) == target)
	foreground.interaction = .Passive
	testing.expect(t, object_hit_test(p.app.root, {60, 74}, .Interaction) == child)
	child.interaction = .Passive
	testing.expect(t, object_hit_test(p.app.root, {60, 74}, .Interaction) == target)
	scope := create_child(p.app.scope)

	pointer_on(target, .Tap, scope, &removed, observe_pointer)
	input_test_pointer(&p, {phase = .Move, id = 1, position = {60, 74}, device = .Mouse})
	input_test_pointer(&p, {phase = .Down, id = 1, position = {60, 74}, device = .Mouse})
	input_test_pointer(&p, {phase = .Up, id = 1, position = {64, 74}, device = .Mouse})
	testing.expect_value(t, len(probe.samples), 0)
	dispose(scope)
	input_tick(&p, 16)

	expect_pointer(&p, &probe, 0, .Enter, {10, 12})
	expect_pointer(&p, &probe, 1, .Start, {10, 12})
	expect_pointer(&p, &probe, 2, .End, {12, 12})
	expect_pointer(&p, &probe, 3, .Tap, {12, 12})
	testing.expect(t, pointer_hovered(target) && !pointer_pressed(target) && len(removed.samples) == 0)

	input_test_pointer(&p, {phase = .Down, id = 1, position = {60, 74}, device = .Mouse})
	input_test_pointer(&p, {phase = .Move, id = 1, position = {220, 210}, device = .Mouse})
	input_tick(&p, 32)
	expect_pointer(&p, &probe, 5, .Leave, {90, 80})
	expect_pointer(&p, &probe, 6, .Move, {90, 80})
	testing.expect(t, !pointer_hovered(target) && pointer_pressed(target))
	app_queue_input(&p.app, Pointer_Event{phase = .Up, id = 1, position = {350, 210}, device = .Mouse})
	input_tick(&p, 48)
	expect_pointer(&p, &probe, 7, .End, {155, 80})
	testing.expect_value(t, len(probe.samples), 8)
	testing.expect(t, !pointer_pressed(target))
}

@(test)
drag_following_uses_viewport_distance_for_tap :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	probe := Pointer_Probe {
		follow = true,
	}

	input_test_setup(&p, t)
	defer input_test_close(&p)
	defer delete(probe.samples)

	target := pointer_test_target(p.app.root, &probe)

	input_test_pointer(&p, {phase = .Down, id = 2, position = {60, 74}, device = .Touch})
	for x in 64 ..= 124 {
		input_test_pointer(&p, {phase = .Move, id = 2, position = {f64(x), 74}, device = .Touch})
		input_tick(&p, f64(x))
	}
	input_test_pointer(&p, {phase = .Up, id = 2, position = {124, 74}, device = .Touch})
	input_tick(&p, 125)
	testing.expect_value(t, target.x, 104)
	testing.expect(t, !pointer_pressed(target) && !pointer_hovered(target))
	expect_pointer(&p, &probe, 62, .End, {10, 12})
	testing.expect_value(t, len(probe.samples), 63)
}

@(private)
setup_pointer_scene :: proc(probe: ^Pointer_Probe, scene: ^Scene, display: int) -> string {
	if display == 1 { pointer_test_target(scene.root, probe) }

	return ""
}

@(test)
modal_and_hidden_surfaces_cancel_captures_using_the_last_delivered_sample :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	p: Input_Probe
	probe: Pointer_Probe

	input_test_setup(&p, t)
	defer input_test_close(&p)
	defer delete(probe.samples)

	scene_register(&p.app.scenes, "pointer", &probe, setup_pointer_scene)
	scene_go_to(&p.app.scenes, "pointer", 1)
	input_tick(&p, 0)
	input_test_pointer(&p, {phase = .Down, id = 1, position = {60, 74}, device = .Mouse})
	input_test_pointer(&p, {phase = .Move, id = 1, position = {64, 74}, device = .Mouse})
	input_tick(&p, 16)

	target := probe.target

	testing.expect(t, pointer_pressed(target) && pointer_hovered(target))
	input_test_pointer(&p, {phase = .Move, id = 1, position = {68, 74}, device = .Mouse})
	input_test_pointer(&p, {phase = .Up, id = 1, position = {68, 74}, device = .Mouse})
	scene_push(&p.app.scenes, "pointer", 0, modal = true)
	input_tick(&p, 32)
	testing.expect(t, !pointer_pressed(target) && !pointer_hovered(target))
	expect_pointer(&p, &probe, 3, .Cancel, {12, 12})
	scene_pop(&p.app.scenes)
	input_tick(&p, 48)
	input_test_pointer(&p, {phase = .Up, id = 1, position = {68, 74}, device = .Touch})
	input_tick(&p, 64)
	testing.expect_value(t, len(probe.samples), 4)
	input_test_pointer(&p, {phase = .Down, id = 2, position = {60, 74}, device = .Touch})
	input_tick(&p, 80)
	input_tick(&p, 96, hidden = true)
	expect_pointer(&p, &probe, 5, .Cancel, {10, 12})
	testing.expect(t, !pointer_pressed(target))
}

@(test)
destroying_during_drag_finishes_delivery_and_cancels_remaining_contacts :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	for phase in ([]Pointer_Notice{.Start, .End, .Cancel}) {
		pointer_destroy_case(t, phase)
	}
}

@(private)
pointer_destroy_case :: proc(t: ^testing.T, phase: Pointer_Notice) {
	p: Input_Probe
	probe, observer: Pointer_Probe

	input_test_setup(&p, t)
	defer input_test_close(&p)
	defer delete(probe.samples)
	defer delete(observer.samples)

	target := pointer_test_target(p.app.root, &probe)

	for notice in ([]Pointer_Notice{.Start, .End, .Cancel}) {
		pointer_on(target, notice, target.scope, &observer, observe_pointer)
	}

	probe.destroy_on = phase
	input_test_pointer(&p, {phase = .Down, id = 1, position = {60, 74}, device = .Touch})
	input_test_pointer(&p, {phase = .Down, id = 2, position = {64, 74}, device = .Touch})

	if phase != .Cancel {
		input_test_pointer(&p, {phase = .Up, id = 1, position = {60, 74}, device = .Touch})
	}

	app_queue_input(&p.app, Input_Reset{})
	input_tick(&p, 16)

	#partial switch phase {
	case .Start:
		expect_pointer(&p, &observer, 1, .Cancel, {10, 12})
		testing.expect_value(t, len(observer.samples), 2)
	case .End, .Cancel:
		expect_pointer(&p, &observer, 2, phase, {10, 12})
		expect_pointer(&p, &observer, 3, .Cancel, {12, 12})
		testing.expect_value(t, len(observer.samples), 4)
	case:
	}
}

@(test)
scene_exit_and_app_destroy_cancel_pending_drags :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	for close in ([]bool{false, true}) {
		pointer_close_scene_case(t, close)
	}
}

@(private)
pointer_close_scene_case :: proc(t: ^testing.T, close: bool) {
	p: Input_Probe
	probe: Pointer_Probe

	input_test_setup(&p, t)
	defer input_test_close(&p)
	defer delete(probe.samples)

	scene_register(&p.app.scenes, "pointer", &probe, setup_pointer_scene)
	scene_go_to(&p.app.scenes, "pointer", 1)
	input_tick(&p, 0)
	input_test_pointer(&p, {phase = .Down, id = 1, position = {60, 74}, device = .Touch})
	input_tick(&p, 16)
	input_test_pointer(&p, {phase = .Up, id = 1, position = {64, 74}, device = .Touch})

	if close {
		app_destroy(&p.app)
	} else {
		scene_go_to(&p.app.scenes, "pointer", 0)
		input_tick(&p, 32)
	}

	expect_pointer(&p, &probe, 1, .Cancel, {10, 12})
	testing.expect_value(t, len(probe.samples), 2)
}
