#+build linux

package desktop

import "core:testing"
import sdl "vendor:sdl3"

import px "pixora:src"
import "pixora:test_support"

@(private)
Audio_Capture :: struct {
	mutex: ^sdl.Mutex,
	first, last: [6]f32,
	calls: int,
	matches_format: bool,
}

@(private)
capture_audio :: proc "c" (data: rawptr, spec: ^sdl.AudioSpec, buffer: [^]f32, bytes: i32) {
	capture := (^Audio_Capture)(data)

	sdl.LockMutex(capture.mutex)
	defer sdl.UnlockMutex(capture.mutex)

	capture.matches_format = spec.freq == AUDIO_RATE && spec.channels == 2 && bytes >= 48

	if !capture.matches_format { return }

	frames := int(bytes) / size_of([2]f32)

	for i in 0 ..< 6 {
		if capture.calls == 0 { capture.first[i] = buffer[2 * i] }

		capture.last[i] = buffer[2 * (frames - 6 + i)]
	}

	capture.calls += 1
}

@(private)
hear_audio :: proc(t: ^testing.T, audio: ^Audio, capture: ^Audio_Capture) -> [6]f32 {
	capture.calls = 0
	testing.expect(t, sdl.ResumeAudioStreamDevice(audio.stream))

	for _ in 0 ..< 100 {
		sdl.Delay(5)
		sdl.LockMutex(capture.mutex)

		ready := capture.calls > 0

		sdl.UnlockMutex(capture.mutex)

		if ready { break }
	}

	testing.expect(t, sdl.PauseAudioStreamDevice(audio.stream))
	testing.expect(t, capture.calls > 0 && capture.matches_format)

	return capture.first
}

@(private)
rotate_audio :: proc(cycle: [6]f32, first: f32) -> [6]f32 {
	offset := 0

	for value, i in cycle {
		if value == first {
			offset = i

			break
		}
	}

	result: [6]f32

	for &value, i in result {
		value = cycle[(offset + i) % len(cycle)]
	}

	return result
}

@(test)
sdl_dummy_device_outputs_loop_seams_and_live_mix_independent_of_frames :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)
	sdl.SetMainReady()
	defer sdl.CleanupTLS()
	defer sdl.Quit()

	audio: Audio
	scope := px.scope_create()
	capture := Audio_Capture {
		mutex = sdl.CreateMutex(),
	}
	defer sdl.DestroyMutex(capture.mutex)
	defer sound_close(&audio)
	defer px.dispose(scope)

	testing.expect(t, sdl.SetHint(sdl.HINT_AUDIO_DRIVER, "dummy"))
	defer sdl.ResetHint(sdl.HINT_AUDIO_DRIVER)

	lease: px.Asset_Lease
	registry: px.Asset_Registry
	defs := [?]px.Asset_Definition{px.sound_asset("pattern", #load("../fixtures/sequence.wav", []byte))}
	mixer: px.Sound_Mixer

	testing.expect_value(t, px.asset_registry_init(&registry, scope, {assets = defs[:]}), .Ready)
	testing.expect_value(t, px.asset_load(&registry, &lease, scope, "pattern").status, .Ready)
	testing.expect(t, px.sound_mixer_init(&mixer, scope, sound_output(&audio)))
	testing.expect(t, audio.stream == nil)

	asset := px.asset_get(&lease, "pattern").(px.Sound_Asset)
	paused := px.signal(scope, true)
	player := px.Sound_Player{&mixer, scope, paused}
	voice := px.sound_play(player, asset, {loop = true, speed = 0.5})

	if !testing.expect(t, audio.stream != nil) { return }

	testing.expect(t, sdl.PauseAudioStreamDevice(audio.stream))
	device := sdl.GetAudioStreamDevice(audio.stream)

	testing.expect(t, sdl.SetAudioPostmixCallback(device, capture_audio, &capture))
	defer { _ = sdl.SetAudioPostmixCallback(device, nil, nil) }

	check_mixed_samples(t, &audio, &capture, player, asset)
	px.sound_stop(voice)
	testing.expect_value(t, hear_audio(t, &audio, &capture), [6]f32{})
}

@(private)
check_mixed_samples :: proc(
	t: ^testing.T,
	audio: ^Audio,
	capture: ^Audio_Capture,
	player: px.Sound_Player,
	asset: px.Sound_Asset,
) {
	second := px.sound_play(player, asset, {loop = true, speed = 0.5, volume = 0.5})
	cycle := [6]f32{0.25, 0.375, 0.5, 0.125, -0.25, 0}

	px.set(player.paused, false)
	testing.expect_value(t, hear_audio(t, audio, capture), cycle * 1.5)
	px.sound_stop(second)
	position := capture.last

	px.set(player.paused, true)
	testing.expect_value(t, hear_audio(t, audio, capture), [6]f32{})
	px.set(player.paused, false)
	px.set(player.mixer.volume, 0.5)
	testing.expect_value(t, hear_audio(t, audio, capture), position / 3)
	px.set(player.mixer.muted, true)
	testing.expect_value(t, hear_audio(t, audio, capture), [6]f32{})
	px.set(player.mixer.muted, false)

	actual := hear_audio(t, audio, capture)
	expected := rotate_audio(cycle * 0.5, actual[0])

	testing.expect_value(t, actual, expected)
}
