package pixora

import "base:runtime"
import "core:math"

// Selects the mixer signal applied in addition to the master and playback volumes.
Sound_Channel :: enum {
	Effects,
	Music,
}

// Options for an independent buffered voice.
Sound_Options :: struct {
	loop: bool,
	volume: Maybe(f32),
	speed: Maybe(f32),
	channel: Sound_Channel,
}

// Terminal outcome delivered once, including when playback could never start.
Sound_Result :: enum {
	Completed,
	Stopped,
}

// The output's state, including voices pending browser unlock.
Sound_Status :: enum {
	Playing,
	Completed,
	Stopped,
}

// Live controls for an output voice. A zero gain still advances playback.
Sound_Controls :: struct {
	gain: f32,
	paused: bool,
}

// Interleaved normalized mono or stereo samples, borrowed until output stop returns.
Sound_Samples :: struct {
	values: []f32,
	rate, channels: i32,
}

// A voice's immutable source and resolved playback options.
Sound_Source :: struct {
	samples: Sound_Samples,
	loop: bool,
	speed: f32,
}

// A host owns the audio clock. A zero start token means the output is unavailable.
// Host procedures must not call back into Pixora. Stop relinquishes all borrowed samples.
Sound_Output :: struct {
	data: rawptr,
	start: proc(data: rawptr, source: Sound_Source, controls: Sound_Controls) -> uintptr,
	change: proc(data: rawptr, voice: uintptr, controls: Sound_Controls),
	status: proc(data: rawptr, voice: uintptr) -> Sound_Status,
	stop: proc(data: rawptr, voice: uintptr),
}

// The app's reactive controls. Raw signal writes are clamped when applied to output.
Sound_Mixer :: struct {
	volume, effects_volume, music_volume: Signal(f32),
	muted: Signal(bool),
	lifetime: Scope,
	output: Sound_Output,
	first, next: ^Sound_Voice,
	updating: bool,
}

// Initial levels are clamped to 0..1. NaN is treated as zero.
Sound_Mix :: struct {
	volume, effects_volume, music_volume: Maybe(f32),
	muted: bool,
}

// Initializes one mixer owned by the app scope. Keep its address stable until disposal.
sound_mixer_init :: proc(mixer: ^Sound_Mixer, owner: Scope, output: Sound_Output, levels: Sound_Mix = {}) -> bool {
	if disposed(owner) || !disposed(mixer.lifetime) { return false }

	lifetime := create_child(owner)

	mixer^ = {
		volume = signal(lifetime, sound_gain(levels.volume.? or_else 1)),
		effects_volume = signal(lifetime, sound_gain(levels.effects_volume.? or_else 1)),
		music_volume = signal(lifetime, sound_gain(levels.music_volume.? or_else 1)),
		muted = signal(lifetime, levels.muted),
		lifetime = lifetime,
		output = output,
	}

	return true
}

// A playback owner and an optional scene pause signal. The signal must outlive the owner.
Sound_Player :: struct {
	mixer: ^Sound_Mixer,
	owner: Scope,
	paused: Signal(bool),
}

// Copyable handle. It is safe to stop after settlement or after its scopes are disposed.
Sound_Playback :: struct {
	lifetime: Scope,
}

// Optional completion callback with caller-owned data, which must survive the delivery.
Sound_Finished :: struct {
	data: rawptr,
	run: proc(data: rawptr, result: Sound_Result),
}

// Pairs a completion procedure with its typed data. Immediate failure may call it before play returns.
sound_finished :: proc(data: ^$D, run: proc(data: ^D, result: Sound_Result)) -> Sound_Finished {
	return {data, transmute(proc(data: rawptr, result: Sound_Result))run}
}

@(private)
Sound_Voice :: struct {
	mixer: ^Sound_Mixer,
	lifetime: Scope,
	owner_end, asset_end: Registration,
	allocator: runtime.Allocator,
	previous, next: ^Sound_Voice,
	channel: Signal(f32),
	paused: Signal(bool),
	volume: f32,
	token: uintptr,
	finished: Sound_Finished,
}

// Plays a retained sound. An empty or expired asset, invalid rate or unavailable output settles as stopped.
sound_play :: proc(
	player: Sound_Player,
	asset: Sound_Asset,
	options: Sound_Options = {},
	finished: Sound_Finished = {},
) -> Sound_Playback {
	speed := options.speed.? or_else 1

	if !sound_can_play(player, asset, speed) {
		sound_deliver(finished, .Stopped)

		return {}
	}

	mixer := player.mixer
	channel := mixer.music_volume if options.channel == .Music else mixer.effects_volume
	voice, err := new(Sound_Voice)

	if err != nil {
		sound_deliver(finished, .Stopped)

		return {}
	}

	voice^ = {
		mixer = mixer,
		allocator = context.allocator,
		channel = channel,
		paused = player.paused,
		volume = sound_gain(options.volume.? or_else 1),
		finished = finished,
	}
	source := Sound_Source{asset.decoded.samples, options.loop, speed}

	voice.token = mixer.output.start(mixer.output.data, source, sound_peek_controls(voice))

	if voice.token == 0 {
		free(voice, voice.allocator)
		sound_deliver(finished, .Stopped)

		return {}
	}

	lifetime := create_child(mixer.lifetime)

	voice.lifetime = lifetime
	voice.next = mixer.first

	if mixer.first != nil { mixer.first.previous = voice }

	mixer.first = voice
	on_destroy(lifetime, voice, sound_release)
	voice.owner_end = on_destroy(player.owner, voice, sound_dispose_voice)
	voice.asset_end = on_destroy(asset.lifetime, voice, sound_dispose_voice)
	effect(lifetime, voice, sound_refresh)

	return {lifetime}
}

// Stops only this playback. Further calls have no effect.
sound_stop :: proc(playback: Sound_Playback) {
	dispose(playback.lifetime)
}

// Delivers terminal output events on the game thread. Call from an opted-in app's tick.
sound_update :: proc(mixer: ^Sound_Mixer) {
	if mixer.updating || mixer.first == nil || disposed(mixer.lifetime) { return }

	guard: Scope_Borrow

	scope_borrow(&guard, mixer.lifetime)
	defer scope_return(&guard)

	mixer.updating = true
	defer { mixer.updating = false }

	mixer.next = mixer.first

	for mixer.next != nil {
		voice := mixer.next

		mixer.next = voice.next

		if mixer.output.status(mixer.output.data, voice.token) != .Playing { dispose(voice.lifetime) }
	}
}

@(private)
sound_can_play :: proc(player: Sound_Player, asset: Sound_Asset, speed: f32) -> bool {
	if player.mixer == nil || disposed(player.owner) || disposed(asset.lifetime) { return false }

	if disposed(player.mixer.lifetime) || asset.decoded == nil || !(speed > 0 && speed <= max(f32)) { return false }

	output := player.mixer.output

	return output.start != nil && output.change != nil && output.status != nil && output.stop != nil
}

@(private)
sound_gain :: proc(value: f32) -> f32 {
	return 0 if math.is_nan(value) else clamp(value, 0, 1)
}

@(private)
sound_deliver :: proc(finished: Sound_Finished, result: Sound_Result) {
	if finished.run != nil { finished.run(finished.data, result) }
}

@(private)
sound_peek_controls :: proc(voice: ^Sound_Voice) -> Sound_Controls {
	mixer := voice.mixer
	gain := voice.volume * sound_gain(peek(mixer.volume)) * sound_gain(peek(voice.channel))
	paused := voice.paused.key != {} && peek(voice.paused)

	return {0 if peek(mixer.muted) else gain, paused}
}

@(private)
sound_refresh :: proc(voice: ^Sound_Voice) {
	mixer := voice.mixer
	gain := voice.volume * sound_gain(get(mixer.volume)) * sound_gain(get(voice.channel))
	paused := voice.paused.key != {} && get(voice.paused)
	controls := Sound_Controls{0 if get(mixer.muted) else gain, paused}

	mixer.output.change(mixer.output.data, voice.token, controls)
}

@(private)
sound_dispose_voice :: proc(voice: ^Sound_Voice) {
	dispose(voice.lifetime)
}

@(private)
sound_release :: proc(voice: ^Sound_Voice) {
	mixer := voice.mixer
	finished := voice.finished

	unregister(voice.owner_end)
	unregister(voice.asset_end)

	if mixer.next == voice { mixer.next = voice.next }

	if voice.previous == nil {
		mixer.first = voice.next
	} else {
		voice.previous.next = voice.next
	}

	if voice.next != nil { voice.next.previous = voice.previous }

	output := mixer.output
	result := Sound_Result.Completed if output.status(output.data, voice.token) == .Completed else .Stopped

	output.stop(output.data, voice.token)
	free(voice, voice.allocator)
	sound_deliver(finished, result)
}
