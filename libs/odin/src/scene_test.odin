#+build !js

package pixora

import "core:slice"
import "core:testing"

import "../test_support"

@(private)
Test_Payload :: struct {
	id: string,
	position: f32,
}

@(private)
Scene_Probe :: struct {
	app: ^App(Test_Payload),
	log: [dynamic]string,
	t: ^testing.T,
	wait, fail, destroy_on_setup, queue_on_setup, fail_attach: bool,
	last_ms: f64,
	renders: int,
}

@(private)
Scene_Probe_Entry :: struct {
	scene: ^Scene,
	probe: ^Scene_Probe,
	id: string,
}

@(private)
probe_free :: proc(entry: ^Scene_Probe_Entry) {
	append(&entry.probe.log, "cleanup", entry.id)
	free(entry)
}

@(private)
probe_abort :: proc(entry: ^Scene_Probe_Entry) {
	append(&entry.probe.log, "abort", entry.id)
}

@(private)
probe_prepare :: proc(entry: ^Scene_Probe_Entry) -> Scene_Preparation {
	testing.expect(entry.probe.t, entry.scene.root.parent == nil)
	append(&entry.probe.log, "prepare", entry.id)

	return {entry.probe.wait, "load failed" if entry.probe.fail else ""}
}

@(private)
probe_ready :: proc(entry: ^Scene_Probe_Entry) -> Scene_Preparation {
	append(&entry.probe.log, "ready", entry.id)

	if entry.probe.fail_attach { destroy(entry.scene.root) }

	return {}
}

@(private)
probe_update :: proc(entry: ^Scene_Probe_Entry, ms: f64) -> string {
	append(&entry.probe.log, "update", entry.id)
	entry.probe.last_ms = ms

	return ""
}

@(private)
probe_setup :: proc(probe: ^Scene_Probe, scene: ^Scene, payload: Test_Payload) -> string {
	entry := new(Scene_Probe_Entry)

	entry^ = {scene, probe, payload.id}
	scene.root.x = payload.position
	append(&probe.log, "setup", payload.id)
	on_destroy(scene.scope, entry, probe_free)
	on_destroy(scene.preparation, entry, probe_abort)
	scene_on_prepare(scene, entry, probe_prepare)
	scene_on_prepare(scene, entry, probe_ready)
	probe_lifecycle(scene, entry)

	if probe.queue_on_setup && payload.id == "first" {
		scene_go_to(&probe.app.scenes, "play", {"nested", 0})
	}

	if probe.destroy_on_setup { app_destroy(probe.app) }

	return "setup failed" if payload.id == "bad setup" else ""
}

@(private)
probe_lifecycle :: proc(scene: ^Scene, entry: ^Scene_Probe_Entry) {
	scene_on(scene, .Enter, entry, proc(current: ^Scene_Probe_Entry) -> string {
		testing.expect(current.probe.t, current.scene.root.parent != nil)
		stack := scene_stack(&current.probe.app.scenes)

		testing.expect(current.probe.t, len(stack) != 0)
		append(&current.probe.log, "enter", current.id)

		return "enter notification"
	})
	scene_on(scene, .Enter, entry, proc(current: ^Scene_Probe_Entry) -> string {
		append(&current.probe.log, "enter again", current.id)

		return ""
	})
	scene_on(scene, .Exit, entry, proc(current: ^Scene_Probe_Entry) -> string {
		testing.expect(current.probe.t, disposed(current.scene.preparation))
		append(&current.probe.log, "exit", current.id)

		return ""
	})
	scene_on(scene, .Pause, entry, proc(current: ^Scene_Probe_Entry) -> string {
		testing.expect(current.probe.t, get(current.scene.paused))
		append(&current.probe.log, "pause", current.id)

		return ""
	})
	scene_on(scene, .Resume, entry, proc(current: ^Scene_Probe_Entry) -> string {
		testing.expect(current.probe.t, !get(current.scene.paused))
		append(&current.probe.log, "resume", current.id)

		return ""
	})
	scene_on_update(scene, entry, probe_update)
}

@(private)
probe_frame :: proc(probe: ^Scene_Probe, ms := f64(16)) -> App_Frame_Result {
	return app_run(probe.app, {ms, false}, probe, proc(data: ^Scene_Probe, _frame: App_Render) -> bool {
		data.renders += 1

		return true
	})
}

@(private)
probe_start :: proc(t: ^testing.T, app: ^App(Test_Payload), probe: ^Scene_Probe) {
	probe^ = {
		app = app,
		t = t,
	}
	testing.expect(t, app_create(app, {initial = {size = {320, 200}}}))
	testing.expect_value(t, scene_register(&app.scenes, "play", probe, probe_setup), Scene_Status.Succeeded)
	testing.expect_value(t, scene_register(&app.scenes, "overlay", probe, probe_setup), Scene_Status.Succeeded)
}

@(test)
scene_commits_one_request_per_frame_and_preserves_payload_and_fifo :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe
	first, second: Scene_Result

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	probe.queue_on_setup = true
	testing.expect_value(t, scene_register(&app.scenes, "play", &probe, probe_setup), Scene_Status.Duplicate)
	scene_go_to(&app.scenes, "play", {"first", 42}, &first)
	scene_go_to(&app.scenes, "overlay", {"second", 0}, &second)
	testing.expect_value(t, len(scene_stack(&app.scenes)), 0)
	testing.expect_value(t, first.status, Scene_Status.Pending)
	result := probe_frame(&probe, 200)

	testing.expect_value(t, first.status, Scene_Status.Succeeded)
	testing.expect_value(t, result.scene_error, "enter notification")
	testing.expect_value(t, app.root.first_child.x, 42)
	testing.expect_value(t, probe.last_ms, 100)
	testing.expect_value(t, second.status, Scene_Status.Pending)
	testing.expect(
		t,
		slice.equal(
			probe.log[:],
			[]string {
				"setup",
				"first",
				"prepare",
				"first",
				"ready",
				"first",
				"enter",
				"first",
				"enter again",
				"first",
				"update",
				"first",
			},
		),
	)
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"play"}))
	app.ticker.max_delta_ms = 50
	probe_frame(&probe, 200)
	testing.expect_value(t, probe.last_ms, 50)
	testing.expect_value(t, second.status, Scene_Status.Succeeded)
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"overlay"}))
	app.ticker.paused = true
	probe_frame(&probe, 10)
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"play"}))
	testing.expect_value(t, probe.last_ms, 50)
}

@(test)
scene_modal_order_pauses_resumes_and_exits_top_to_bottom :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	scene_go_to(&app.scenes, "play", {"base", 0})
	scene_push(&app.scenes, "overlay", {"modal", 0}, true)
	scene_push(&app.scenes, "overlay", {"top", 0})
	probe_frame(&probe)
	clear(&probe.log)
	probe_frame(&probe)
	testing.expect(
		t,
		slice.equal(probe.log[6:], []string{"pause", "base", "enter", "modal", "enter again", "modal", "update", "modal"}),
	)
	clear(&probe.log)
	probe_frame(&probe)
	testing.expect(
		t,
		slice.equal(probe.log[6:], []string{"enter", "top", "enter again", "top", "update", "modal", "update", "top"}),
	)
	scene_pop(&app.scenes)
	scene_pop(&app.scenes)
	probe_frame(&probe)
	clear(&probe.log)
	probe_frame(&probe)
	testing.expect(
		t,
		slice.equal(
			probe.log[:],
			[]string{"abort", "modal", "exit", "modal", "cleanup", "modal", "resume", "base", "update", "base"},
		),
	)

	scene_push(&app.scenes, "overlay", {"modal", 0}, true)
	scene_push(&app.scenes, "overlay", {"top", 0}, true)
	scene_go_to(&app.scenes, "play", {"next", 0})
	probe_frame(&probe)
	probe_frame(&probe)
	clear(&probe.log)
	probe_frame(&probe)
	testing.expect(
		t,
		slice.equal(
			probe.log[6:24],
			[]string {
				"abort",
				"top",
				"exit",
				"top",
				"cleanup",
				"top",
				"abort",
				"modal",
				"exit",
				"modal",
				"cleanup",
				"modal",
				"abort",
				"base",
				"exit",
				"base",
				"cleanup",
				"base",
			},
		),
	)
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"play"}))
}

@(test)
scene_pending_and_failed_preparation_keep_the_old_stack_running :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe
	change: Scene_Result

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	scene_go_to(&app.scenes, "play", {"base", 0})
	probe_frame(&probe)
	probe.wait = true
	scene_go_to(&app.scenes, "overlay", {"candidate", 0}, &change)
	clear(&probe.log)
	probe_frame(&probe)
	testing.expect_value(t, change.status, Scene_Status.Pending)
	testing.expect(
		t,
		slice.equal(probe.log[:], []string{"setup", "candidate", "prepare", "candidate", "update", "base"}),
	)
	clear(&probe.log)
	probe.wait, probe.fail = false, true
	probe_frame(&probe)
	testing.expect_value(t, change, Scene_Result{.Prepare_Failed, "load failed"})
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"play"}))
	testing.expect(
		t,
		slice.equal(
			probe.log[:],
			[]string{"prepare", "candidate", "abort", "candidate", "cleanup", "candidate", "update", "base"},
		),
	)
	probe.fail, probe.fail_attach = false, true
	scene_go_to(&app.scenes, "overlay", {"bad root", 0}, &change)
	probe_frame(&probe)
	testing.expect_value(t, change.status, Scene_Status.Attach_Failed)
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"play"}))
	probe.fail_attach = false
	scene_go_to(&app.scenes, "overlay", {"ready root", 0}, &change)
	probe_frame(&probe)
	testing.expect_value(t, change.status, Scene_Status.Succeeded)
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"overlay"}))
}

@(test)
scene_destroy_cancels_preparation_and_pending_requests :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe
	active, queued: Scene_Result

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	probe.wait = true
	scene_go_to(&app.scenes, "play", {"loading", 0}, &active)
	scene_go_to(&app.scenes, "overlay", {"queued", 0}, &queued)
	probe_frame(&probe)
	app_destroy(&app)
	testing.expect_value(t, active.status, Scene_Status.Closed)
	testing.expect_value(t, queued.status, Scene_Status.Closed)
	testing.expect(
		t,
		slice.equal(
			probe.log[:],
			[]string{"setup", "loading", "prepare", "loading", "abort", "loading", "cleanup", "loading"},
		),
	)
	testing.expect_value(t, len(scene_stack(&app.scenes)), 0)
	scene_pop(&app.scenes, &queued)
	testing.expect_value(t, queued.status, Scene_Status.Closed)
}

@(test)
scene_can_destroy_app_during_setup_without_preparing_or_drawing :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe
	change: Scene_Result

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	probe.destroy_on_setup = true
	scene_go_to(&app.scenes, "play", {"closing", 0}, &change)
	probe_frame(&probe)
	testing.expect_value(t, change.status, Scene_Status.Closed)
	testing.expect_value(t, probe.renders, 0)
	testing.expect(t, slice.equal(probe.log[:], []string{"setup", "closing", "abort", "closing", "cleanup", "closing"}))
}

@(test)
scene_waits_for_success_before_running_later_preparation_and_entering :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe
	change: Scene_Result

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	scene_go_to(&app.scenes, "play", {"base", 0})
	probe_frame(&probe)
	probe.wait = true
	scene_go_to(&app.scenes, "overlay", {"loading", 0}, &change)
	probe_frame(&probe)
	clear(&probe.log)
	probe_frame(&probe)
	testing.expect(t, slice.equal(probe.log[:], []string{"prepare", "loading", "update", "base"}))
	testing.expect_value(t, change.status, Scene_Status.Pending)
	probe.wait = false
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"play"}))
	probe_frame(&probe)
	testing.expect_value(t, change.status, Scene_Status.Succeeded)
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"overlay"}))
}

@(test)
scene_reports_invalid_requests_and_leaves_the_base_in_place_on_pop :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe
	push, missing, failed, base, pop: Scene_Result

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	scene_push(&app.scenes, "overlay", {"without base", 0}, receipt = &push)
	scene_go_to(&app.scenes, "missing", {}, &missing)
	scene_go_to(&app.scenes, "play", {"base", 0}, &base)
	scene_go_to(&app.scenes, "play", {"bad setup", 0}, &failed)
	scene_pop(&app.scenes, &pop)
	for _ in 0 ..< 5 { probe_frame(&probe) }

	testing.expect_value(t, push.status, Scene_Status.Missing_Base)
	testing.expect_value(t, missing.status, Scene_Status.Unregistered)
	testing.expect_value(t, base.status, Scene_Status.Succeeded)
	testing.expect_value(t, failed, Scene_Result{.Setup_Failed, "setup failed"})
	testing.expect_value(t, pop.status, Scene_Status.Succeeded)
	testing.expect(t, slice.equal(scene_stack(&app.scenes), []string{"play"}))
}

@(test)
app_reports_unreceipted_scene_transition_failures :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}

	app_create(&app)
	defer app_destroy(&app)

	scene_register(
		&app.scenes,
		"broken",
		&probe,
		proc(_: ^App_Probe, _scene: ^Scene, _payload: Empty_Payload) -> string {
			return "test setup failure"
		},
	)
	scene_go_to(&app.scenes, "broken", {})
	result := app_run(&app, {}, &probe, app_probe_submit)

	testing.expect_value(t, result.scene_error, "test setup failure")
	scene_go_to(&app.scenes, "unknown", {})
	result = app_run(&app, {}, &probe, app_probe_submit)
	testing.expect_value(t, result.scene_error, "Scene is not registered")
	result = app_run(&app, {}, &probe, app_probe_submit)
	testing.expect_value(t, result.scene_error, "")

	receipt: Scene_Result

	scene_go_to(&app.scenes, "broken", {}, &receipt)
	result = app_run(&app, {}, &probe, app_probe_submit)
	testing.expect_value(t, receipt, Scene_Result{.Setup_Failed, "test setup failure"})
	testing.expect_value(t, result.scene_error, "")
}

@(private)
Pending_Scene_Test :: struct {
	scope: Scope,
	polls: int,
}

@(test)
externally_disposed_candidate_is_not_polled_again :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	game: Ui_Test
	data: Pending_Scene_Test
	receipt: Scene_Result

	ui_test_init(&game)
	defer app_destroy(&game.app)

	scene_register(
		&game.app.scenes,
		"pending",
		&data,
		proc(data: ^Pending_Scene_Test, scene: ^Scene, _: Empty_Payload) -> string {
			data.scope = scene.scope
			scene_on_prepare(scene, data, proc(data: ^Pending_Scene_Test) -> Scene_Preparation {
				data.polls += 1

				return {pending = true}
			})

			return ""
		},
	)
	scene_go_to(&game.app.scenes, "pending", {}, &receipt)
	ui_test_frame(&game)
	testing.expect_value(t, receipt.status, .Pending)
	dispose(data.scope)
	ui_test_frame(&game)
	testing.expect_value(t, data.polls, 1)
	testing.expect_value(t, receipt.status, .Prepare_Failed)
}
