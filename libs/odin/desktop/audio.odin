package desktop

import "base:runtime"
import "core:math"
import sdl "vendor:sdl3"

import px "pixora:src"

// Owns a lazy SDL playback stream. Keep it at a stable address until sound_close.
Audio :: struct {
	stream: ^sdl.AudioStream,
	first: ^Audio_Voice,
	initialized, closed, failed: bool,
}

@(private)
Audio_Voice :: struct {
	source: px.Sound_Source,
	controls: px.Sound_Controls,
	position, step: f64,
	done: bool,
	next: ^Audio_Voice,
	allocator: runtime.Allocator,
}

@(private)
AUDIO_RATE :: 48000

// Returns a table to give to an app's mixer. SDL audio initializes on first successful request.
sound_output :: proc(audio: ^Audio) -> px.Sound_Output {
	return {audio, start_sound, change_sound, sound_status, stop_sound}
}

// Releases the output before SDL quits. App disposal normally stops all its voices first.
sound_close :: proc(audio: ^Audio) {
	audio.closed = true

	if audio.stream != nil {
		sdl.DestroyAudioStream(audio.stream)
		audio.stream = nil
	}

	for audio.first != nil {
		voice := audio.first

		audio.first = voice.next
		free(voice, voice.allocator)
	}

	if !audio.initialized { return }

	sdl.QuitSubSystem(sdl.INIT_AUDIO)
	audio.initialized = false
}

@(private)
open_audio :: proc(audio: ^Audio) -> bool {
	if audio.stream != nil { return true }

	if !audio.initialized {
		audio.initialized = sdl.InitSubSystem(sdl.INIT_AUDIO)

		if !audio.initialized { return false }
	}

	spec := sdl.AudioSpec{sdl.AudioFormat.F32, 2, AUDIO_RATE}
	stream := sdl.OpenAudioDeviceStream(sdl.AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, fill_audio, audio)

	if stream == nil { return false }

	if !sdl.ResumeAudioStreamDevice(stream) {
		sdl.DestroyAudioStream(stream)

		return false
	}

	audio.stream = stream

	return true
}

@(private)
start_sound :: proc(data: rawptr, source: px.Sound_Source, controls: px.Sound_Controls) -> uintptr {
	audio := (^Audio)(data)

	if audio.closed || !open_audio(audio) || !sdl.LockAudioStream(audio.stream) { return 0 }

	defer sdl.UnlockAudioStream(audio.stream)

	if audio.failed { return 0 }

	voice, err := new(Audio_Voice)

	if err != nil { return 0 }

	voice^ = {
		source = source,
		controls = controls,
		step = f64(source.speed) * f64(source.samples.rate) / AUDIO_RATE,
		next = audio.first,
		allocator = context.allocator,
	}
	audio.first = voice

	return uintptr(voice)
}

@(private)
change_sound :: proc(data: rawptr, token: uintptr, controls: px.Sound_Controls) {
	audio := (^Audio)(data)

	if audio.stream == nil || !sdl.LockAudioStream(audio.stream) { return }

	defer sdl.UnlockAudioStream(audio.stream)

	(^Audio_Voice)(token).controls = controls
}

@(private)
sound_status :: proc(data: rawptr, token: uintptr) -> px.Sound_Status {
	audio := (^Audio)(data)

	if audio.stream == nil || !sdl.LockAudioStream(audio.stream) { return .Stopped }

	defer sdl.UnlockAudioStream(audio.stream)

	if audio.failed || sdl.GetAudioStreamDevice(audio.stream) == 0 { return .Stopped }

	return .Completed if (^Audio_Voice)(token).done else .Playing
}

@(private)
stop_sound :: proc(data: rawptr, token: uintptr) {
	audio := (^Audio)(data)

	if audio.stream == nil || !sdl.LockAudioStream(audio.stream) { return }

	defer sdl.UnlockAudioStream(audio.stream)

	voice := (^Audio_Voice)(token)
	link := &audio.first

	for link^ != nil && link^ != voice {
		link = &link^.next
	}

	if link^ == nil { return }

	link^ = voice.next
	free(voice, voice.allocator)
}

// SDL holds the stream lock for the callback. Only stream-owned state and immutable PCM are used.
@(private)
fill_audio :: proc "c" (data: rawptr, stream: ^sdl.AudioStream, additional, _: i32) {
	audio := (^Audio)(data)
	remaining := int(additional) / size_of([2]f32)

	for remaining > 0 && !audio.failed && audio.first != nil {
		mixed: [512][2]f32
		count := min(remaining, len(mixed))

		for voice := audio.first; voice != nil; voice = voice.next {
			mix_voice(voice, mixed[:count])
		}

		audio.failed = !sdl.PutAudioStreamData(stream, &mixed[0], i32(count * size_of([2]f32)))
		remaining -= count
	}
}

@(private)
mix_voice :: proc "contextless" (voice: ^Audio_Voice, mixed: [][2]f32) {
	if voice.done || voice.controls.paused { return }

	pcm := voice.source.samples
	channels := int(pcm.channels)
	frames := len(pcm.values) / channels

	for &out in mixed {
		index := int(voice.position)
		next := index + 1

		if next == frames { next = 0 if voice.source.loop else index }

		portion := f32(voice.position - f64(index))
		value := sample_pair(pcm.values, index * channels, channels)
		after := sample_pair(pcm.values, next * channels, channels)

		out += (value + (after - value) * portion) * voice.controls.gain
		voice.position += voice.step

		if voice.position >= f64(frames) {
			if !voice.source.loop {
				voice.done = true

				return
			}

			voice.position = math.mod(voice.position, f64(frames))
		}
	}
}

@(private)
sample_pair :: proc "contextless" (samples: []f32, index, channels: int) -> [2]f32 {
	return {samples[index], samples[index + channels - 1]}
}
