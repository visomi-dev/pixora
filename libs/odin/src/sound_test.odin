#+build !js

package pixora

import "core:math"
import "core:testing"

import "../test_support"

@(private)
Audio_Probe :: struct {
	voices: [8]Probe_Voice,
	count, stops: int,
	unavailable: bool,
}

@(private)
Probe_Voice :: struct {
	source: Sound_Source,
	controls: Sound_Controls,
	status: Sound_Status,
	last_sample: f32,
}

@(private)
probe_output :: proc(probe: ^Audio_Probe) -> Sound_Output {
	return {probe, sound_probe_start, probe_change, probe_status, probe_stop}
}

@(private)
sound_probe_start :: proc(data: rawptr, source: Sound_Source, controls: Sound_Controls) -> uintptr {
	probe := (^Audio_Probe)(data)

	if probe.unavailable { return 0 }

	probe.voices[probe.count] = {
		source = source,
		controls = controls,
	}
	probe.count += 1

	return uintptr(probe.count)
}

@(private)
probe_voice :: proc(data: rawptr, token: uintptr) -> ^Probe_Voice {
	return &(^Audio_Probe)(data).voices[int(token) - 1]
}

@(private)
probe_change :: proc(data: rawptr, token: uintptr, controls: Sound_Controls) {
	probe_voice(data, token).controls = controls
}

@(private)
probe_status :: proc(data: rawptr, token: uintptr) -> Sound_Status {
	return probe_voice(data, token).status
}

@(private)
probe_stop :: proc(data: rawptr, token: uintptr) {
	voice := probe_voice(data, token)

	voice.last_sample = voice.source.samples.values[0]
	voice.source = {}
	(^Audio_Probe)(data).stops += 1
}

@(private)
Sound_Probe :: struct {
	app: App(int),
	mixer: Sound_Mixer,
	probe: Audio_Probe,
	registry: Asset_Registry,
	defs: [3]Asset_Definition,
	lease: Asset_Lease,
	asset: Sound_Asset,
	owner: Scope,
	scene: ^Scene,
}

@(private)
sound_probe_init :: proc(t: ^testing.T, fixture: ^Sound_Probe, levels: Sound_Mix = {}) {
	testing.expect(t, app_create(&fixture.app))
	testing.expect(t, sound_mixer_init(&fixture.mixer, fixture.app.scope, probe_output(&fixture.probe), levels))

	fixture.owner = create_child(fixture.app.scope)
	fixture.defs = {
		sound_asset("pcm", #load("../fixtures/sequence.wav", []byte)),
		sound_asset("vorbis", #load("../fixtures/tone.ogg", []byte)),
		sound_asset("bad", transmute([]byte)string("bad")),
	}
	testing.expect_value(
		t,
		asset_registry_init(&fixture.registry, fixture.app.scope, {assets = fixture.defs[:]}),
		.Ready,
	)
	testing.expect_value(t, asset_load(&fixture.registry, &fixture.lease, fixture.app.scope, "pcm").status, .Ready)

	fixture.asset = asset_get(&fixture.lease, "pcm").(Sound_Asset)
}

@(test)
sound_mixes_live_signals_for_independent_voices_and_apps :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	first, other: Sound_Probe

	sound_probe_init(t, &first, {volume = 2, effects_volume = 0.5, music_volume = math.nan_f32()})
	defer app_destroy(&first.app)

	sound_probe_init(t, &other)
	defer app_destroy(&other.app)

	player := Sound_Player{&first.mixer, first.owner, {}}
	a := sound_play(player, first.asset, {loop = true, volume = 0.5, speed = 2})
	b := sound_play(player, first.asset, {channel = .Music})
	c := sound_play({&other.mixer, other.owner, {}}, first.asset)

	testing.expect_value(t, first.probe.voices[0].controls.gain, 0.25)
	testing.expect_value(t, first.probe.voices[1].controls.gain, 0)
	testing.expect_value(t, first.probe.voices[0].source.speed, 2)
	testing.expect(t, first.probe.voices[0].source.loop)
	set(first.mixer.volume, 0.5)
	set(first.mixer.effects_volume, -1)
	set(first.mixer.music_volume, 3)
	testing.expect_value(t, first.probe.voices[0].controls.gain, 0)
	testing.expect_value(t, first.probe.voices[1].controls.gain, 0.5)
	set(first.mixer.muted, true)
	testing.expect_value(t, first.probe.voices[1].controls, Sound_Controls{0, false})
	testing.expect_value(t, other.probe.voices[0].controls.gain, 1)
	sound_stop(a)
	sound_stop(a)
	testing.expect_value(t, first.probe.stops, 1)
	dispose(first.owner)
	sound_stop(b)
	testing.expect_value(t, first.probe.stops, 2)
	asset_unload(&first.lease)
	sound_stop(c)
	testing.expect_value(t, other.probe.stops, 1)
	testing.expect_value(t, other.probe.voices[0].last_sample, 0.25)
}

@(private)
record_sound_result :: proc(result: ^[dynamic]Sound_Result, value: Sound_Result) {
	append(result, value)
}

@(test)
sound_handles_unavailable_and_invalid_playback :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fixture: Sound_Probe
	results: [dynamic]Sound_Result
	defer delete(results)

	sound_probe_init(t, &fixture)
	defer app_destroy(&fixture.app)

	player := Sound_Player{&fixture.mixer, fixture.owner, {}}
	finished := sound_finished(&results, record_sound_result)
	bad_speeds := [?]f32{0, -1, math.nan_f32(), math.inf_f32(1), math.inf_f32(-1)}

	for speed in bad_speeds { sound_stop(sound_play(player, fixture.asset, {speed = speed}, finished)) }

	fixture.probe.unavailable = true
	sound_stop(sound_play(player, fixture.asset, finished = finished))
	fixture.probe.unavailable = false
	asset_unload(&fixture.lease)
	sound_stop(sound_play(player, fixture.asset, finished = finished))
	testing.expect_value(t, asset_load(&fixture.registry, &fixture.lease, fixture.owner, "bad").status, .Malformed)
	testing.expect(t, asset_get(&fixture.lease, "bad") == nil)
	sound_stop(sound_play(player, {}, finished = finished))
	testing.expect_value(t, len(results), 8)

	for result in results { testing.expect_value(t, result, .Stopped) }

	testing.expect_value(t, fixture.probe.count, 0)
}

@(test)
sound_decodes_vorbis_and_reports_an_output_that_closes :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fixture: Sound_Probe
	results: [dynamic]Sound_Result
	defer delete(results)

	sound_probe_init(t, &fixture)
	defer app_destroy(&fixture.app)

	lease: Asset_Lease

	testing.expect_value(t, asset_load(&fixture.registry, &lease, fixture.owner, "vorbis").status, .Ready)

	asset := asset_get(&lease, "vorbis").(Sound_Asset)
	player := Sound_Player{&fixture.mixer, fixture.owner, {}}
	voice := sound_play(player, asset, {volume = math.nan_f32()}, sound_finished(&results, record_sound_result))
	pcm := fixture.probe.voices[0].source.samples

	testing.expect_value(t, pcm.channels, 1)
	testing.expect_value(t, pcm.rate, 8000)
	testing.expect(t, len(pcm.values) >= 1800)
	testing.expect_value(t, fixture.probe.voices[0].controls.gain, 0)
	fixture.probe.voices[0].status = .Stopped
	sound_update(&fixture.mixer)
	sound_stop(voice)
	testing.expect_value(t, len(results), 1)
	testing.expect_value(t, results[0], .Stopped)
}

@(test)
sound_follows_modal_pause_including_voices_started_under_it :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fixture: Sound_Probe

	sound_probe_init(t, &fixture)
	defer app_destroy(&fixture.app)

	scene_register(
		&fixture.app.scenes,
		"sound",
		&fixture,
		proc(data: ^Sound_Probe, scene: ^Scene, modal: int) -> string {
			if modal == 0 { data.scene = scene }

			return ""
		},
	)
	scene_go_to(&fixture.app.scenes, "sound", 0)
	sound_scene_tick(&fixture)
	player := Sound_Player{&fixture.mixer, fixture.scene.scope, fixture.scene.paused}

	sound_play(player, fixture.asset, {loop = true})
	testing.expect(t, !fixture.probe.voices[0].controls.paused)
	scene_push(&fixture.app.scenes, "sound", 1, modal = true)
	sound_scene_tick(&fixture)
	sound_play(player, fixture.asset)
	testing.expect(t, fixture.probe.voices[0].controls.paused && fixture.probe.voices[1].controls.paused)
	scene_pop(&fixture.app.scenes)
	sound_scene_tick(&fixture)
	testing.expect(t, !fixture.probe.voices[0].controls.paused && !fixture.probe.voices[1].controls.paused)
	scene_go_to(&fixture.app.scenes, "sound", 1)
	sound_scene_tick(&fixture)
	testing.expect_value(t, fixture.probe.stops, 2)
}

@(private)
sound_scene_tick :: proc(fixture: ^Sound_Probe) {
	app_run(&fixture.app, {16, false}, fixture, proc(_: ^Sound_Probe, _: App_Render) -> bool { return true })
}

@(private)
Sound_Reentry :: struct {
	fixture: ^Sound_Probe,
	action: enum {
		Owner,
		App,
		Asset,
	},
	results: [dynamic]Sound_Result,
}

@(private)
reenter_sound :: proc(callback: ^Sound_Reentry, result: Sound_Result) {
	append(&callback.results, result)

	fixture := callback.fixture

	switch callback.action {
	case .Owner:
		dispose(fixture.owner)
	case .App:
		app_destroy(&fixture.app)
	case .Asset:
		asset_unload(&fixture.lease)
	}
}

@(test)
sound_completion_can_destroy_its_owner_app_or_asset :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	for action in type_of(Sound_Reentry{}.action) {
		fixture: Sound_Probe
		callback := Sound_Reentry {
			fixture = &fixture,
			action = action,
		}
		defer delete(callback.results)

		sound_probe_init(t, &fixture)
		defer app_destroy(&fixture.app)

		player := Sound_Player{&fixture.mixer, fixture.owner, {}}
		loop := sound_play(player, fixture.asset, {loop = true}, sound_finished(&callback.results, record_sound_result))
		voice := sound_play(player, fixture.asset, finished = sound_finished(&callback, reenter_sound))

		fixture.probe.voices[1].status = .Completed
		sound_update(&fixture.mixer)
		sound_stop(voice)
		sound_stop(loop)
		testing.expect_value(t, len(callback.results), 2)
		testing.expect_value(t, callback.results[0], .Completed)
		testing.expect_value(t, callback.results[1], .Stopped)
		testing.expect_value(t, fixture.probe.stops, 2)
	}
}

@(private)
start_scene_music :: proc(t: ^testing.T, fixture: ^Sound_Probe) -> Sound_Player {
	sound_probe_init(t, fixture)
	scene_register(&fixture.app.scenes, "sound", fixture, proc(data: ^Sound_Probe, scene: ^Scene, index: int) -> string {
		if index == 0 { data.scene = scene }

		return ""
	})
	scene_go_to(&fixture.app.scenes, "sound", 0)
	sound_scene_tick(fixture)
	player := Sound_Player{&fixture.mixer, fixture.scene.scope, fixture.scene.paused}

	sound_play(player, fixture.asset, {loop = true, channel = .Music})

	return player
}

@(test)
scene_voice_completion_can_restore_music_volume_mid_transition :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fixture: Sound_Probe
	player := start_scene_music(t, &fixture)
	defer app_destroy(&fixture.app)

	finished := sound_finished(
		&fixture.mixer.music_volume,
		proc(volume: ^Signal(f32), _: Sound_Result) { set(volume^, 0.5) },
	)

	sound_play(player, fixture.asset, {}, finished)
	scene_go_to(&fixture.app.scenes, "sound", 1)
	sound_scene_tick(&fixture)
	testing.expect_value(t, fixture.probe.stops, 2)
	testing.expect_value(t, peek(fixture.mixer.music_volume), 0.5)
}

@(test)
scene_cleanup_can_restore_music_volume_before_the_voice_stops :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	fixture: Sound_Probe
	player := start_scene_music(t, &fixture)
	defer app_destroy(&fixture.app)

	on_destroy(player.owner, &fixture.mixer.music_volume, proc(volume: ^Signal(f32)) { set(volume^, 0.5) })
	scene_go_to(&fixture.app.scenes, "sound", 1)
	sound_scene_tick(&fixture)
	testing.expect_value(t, fixture.probe.stops, 1)
	testing.expect_value(t, peek(fixture.mixer.music_volume), 0.5)
}
