#+build !js

package pixora

import "core:slice"
import "core:strings"
import "core:testing"

import "../test_support"

@(test)
tweens_destroy_from_own_cleanup_cancels_remaining_tweens :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	owner := scope_create()
	defer dispose(owner)

	list: Tweens
	first := signal(owner, f32(0))
	second := signal(owner, f32(0))
	completed := tween(&list, owner, first, {{to = 1, duration_ms = 10}})
	cancelled := tween(&list, owner, second, {{to = 1, duration_ms = 10}})

	on_destroy(completed, &list, tweens_destroy)
	tweens_advance(&list, 10)

	testing.expect(t, disposed(completed))
	testing.expect(t, disposed(cancelled))
	testing.expect_value(t, get(first), f32(1))
	testing.expect_value(t, get(second), f32(0))
}

@(test)
app_frame_reports_exit_error_when_a_tick_closes_the_app :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Empty_Payload)
	probe := App_Probe {
		app = &app,
	}

	testing.expect(t, app_create(&app, {initial = {size = {320, 200}}}))
	defer app_destroy(&app)

	scene_register(&app.scenes, "play", &probe, proc(data: ^App_Probe, scene: ^Scene, _: Empty_Payload) -> string {
		scene_on(scene, .Exit, data, proc(_: ^App_Probe) -> string { return "exit failed" })

		return ""
	})
	scene_go_to(&app.scenes, "play", {})
	app_run(&app, {}, &probe, app_probe_submit)
	app_on_tick(&app, &app, proc(data: ^App(Empty_Payload), _: App_Tick) { app_destroy(data) })
	result := app_run(&app, {}, &probe, app_probe_submit)

	testing.expect_value(t, result.scene_error, "exit failed")
}

@(test)
replacement_closing_during_exit_does_not_notify_the_candidate :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe
	change: Scene_Result

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	scene_register(
		&app.scenes,
		"closing",
		&probe,
		proc(data: ^Scene_Probe, scene: ^Scene, payload: Test_Payload) -> string {
			scene_on(scene, .Exit, data, proc(current: ^Scene_Probe) -> string {
				app_destroy(current.app)

				return ""
			})

			return probe_setup(data, scene, payload)
		},
	)
	scene_go_to(&app.scenes, "closing", {"base", 0})
	probe_frame(&probe)
	clear(&probe.log)
	scene_go_to(&app.scenes, "play", {"candidate", 0}, &change)
	probe_frame(&probe)

	testing.expect_value(t, change.status, Scene_Status.Closed)
	expected := []string {
		"setup",
		"candidate",
		"prepare",
		"candidate",
		"ready",
		"candidate",
		"abort",
		"base",
		"exit",
		"base",
		"cleanup",
		"base",
		"abort",
		"candidate",
		"cleanup",
		"candidate",
	}

	testing.expectf(t, slice.equal(probe.log[:], expected), "unexpected lifecycle: %v", probe.log)
}

@(test)
scene_stack_borrows_the_registered_key :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	app: App(Test_Payload)
	probe: Scene_Probe

	probe_start(t, &app, &probe)
	defer delete(probe.log)
	defer app_destroy(&app)

	key := strings.clone("play")
	defer delete(key)

	scene_go_to(&app.scenes, key, {"base", 0})
	probe_frame(&probe)
	slice.fill(transmute([]u8)key, u8('x'))
	testing.expect_value(t, scene_stack(&app.scenes)[0], "play")
}
