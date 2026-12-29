#+build js

package web

import px "pixora:src"

foreign import audio_browser "pixora"

@(private)
Web_Sound :: struct {
	count, channels, rate: i32,
	speed, gain: f32,
	flags: bit_set[enum {
		Loop,
		Paused,
	};u32],
}

foreign audio_browser {
	@(private)
	audio_start :: proc "c" (samples: [^]f32, info: ^Web_Sound) -> uintptr ---

	@(private)
	audio_change :: proc "c" (voice: uintptr, gain: f32, paused: bool) ---

	@(private)
	audio_status :: proc "c" (voice: uintptr) -> px.Sound_Status ---

	@(private)
	audio_stop :: proc "c" (voice: uintptr) ---

	@(private)
	audio_close :: proc "c" () ---
}

// Supplies optional audio for this browser host. The context is created only on first play.
sound_output :: proc() -> px.Sound_Output {
	return {start = start_sound, change = change_sound, status = sound_status, stop = stop_sound}
}

// Ends the browser audio session when an app closes itself from WASM.
sound_close :: proc() {
	audio_close()
}

@(private)
start_sound :: proc(_: rawptr, source: px.Sound_Source, controls: px.Sound_Controls) -> uintptr {
	samples := source.samples

	info := Web_Sound{i32(len(samples.values)), samples.channels, samples.rate, source.speed, controls.gain, {}}

	if source.loop { info.flags += {.Loop} }

	if controls.paused { info.flags += {.Paused} }

	return audio_start(raw_data(samples.values), &info)
}

@(private)
change_sound :: proc(_: rawptr, voice: uintptr, controls: px.Sound_Controls) {
	audio_change(voice, controls.gain, controls.paused)
}

@(private)
sound_status :: proc(_: rawptr, voice: uintptr) -> px.Sound_Status {
	return audio_status(voice)
}

@(private)
stop_sound :: proc(_: rawptr, voice: uintptr) {
	audio_stop(voice)
}
