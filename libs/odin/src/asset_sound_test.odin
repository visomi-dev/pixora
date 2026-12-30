#+build !js

package pixora

import "core:testing"

import "../test_support"

@(test)
wav_extensible_accepts_only_supported_integer_pcm :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)

	// A 16-bit mono frame at 8000 Hz with sample 16384.
	PCM_WAV ::
		"RIFF\x3e\x00\x00\x00WAVEfmt \x28\x00\x00\x00" +
		"\xfe\xff\x01\x00\x40\x1f\x00\x00\x80\x3e\x00\x00\x02\x00\x10\x00" +
		"\x16\x00\x10\x00\x04\x00\x00\x00" +
		"\x01\x00\x00\x00\x00\x00\x10\x00\x80\x00\x00\xaa\x00\x38\x9b\x71" +
		"data\x02\x00\x00\x00\x00\x40"
	pcm: [len(PCM_WAV)]byte

	copy(pcm[:], transmute([]byte)string(PCM_WAV))
	float, unknown, reduced, short := pcm, pcm, pcm, pcm

	float[44] = 3
	unknown[59] = 0
	reduced[38] = 12
	short[16] = 38
	copy(short[58:], pcm[60:])
	short[4] = 60

	definitions := [?]Asset_Definition {
		sound_asset("pcm", pcm[:]),
		sound_asset("float", float[:]),
		sound_asset("unknown", unknown[:]),
		sound_asset("reduced", reduced[:]),
		sound_asset("short", short[:68]),
	}
	registry: Asset_Registry
	lease: Asset_Lease

	testing.expect_value(t, asset_registry_init(&registry, scope, {assets = definitions[:]}), .Ready)
	for bad in ([?]string{"float", "unknown", "reduced", "short"}) {
		testing.expect_value(t, asset_load(&registry, &lease, scope, bad).status, .Malformed)
	}

	status := asset_load(&registry, &lease, scope, "pcm").status

	testing.expect_value(t, status, .Ready)

	if status != .Ready { return }

	mixer: Sound_Mixer
	probe: Audio_Probe
	asset := asset_get(&lease, "pcm").(Sound_Asset)

	testing.expect(t, sound_mixer_init(&mixer, scope, probe_output(&probe)))
	voice := sound_play({&mixer, scope, {}}, asset)
	defer sound_stop(voice)

	samples := probe.voices[0].source.samples

	testing.expect_value(t, samples.rate, 8000)
	testing.expect_value(t, samples.channels, 1)
	testing.expect_value(t, len(samples.values), 1)

	if len(samples.values) == 1 { testing.expect_value(t, samples.values[0], 0.5) }
}

@(test)
wav_accepts_an_unpadded_final_odd_chunk :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)

	// One 8-bit mono sample at 8000 Hz, with RIFF declaring the actual unpadded length.
	WAV ::
		"RIFF\x25\x00\x00\x00WAVEfmt \x10\x00\x00\x00" +
		"\x01\x00\x01\x00\x40\x1f\x00\x00\x40\x1f\x00\x00\x01\x00\x08\x00" +
		"data\x01\x00\x00\x00\xc0"
	definitions := [?]Asset_Definition {
		sound_asset("odd", transmute([]byte)string(WAV)),
		sound_asset("truncated", (transmute([]byte)string(WAV))[:len(WAV) - 1]),
	}
	registry: Asset_Registry
	lease: Asset_Lease

	testing.expect_value(t, asset_registry_init(&registry, scope, {assets = definitions[:]}), .Ready)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "truncated").status, .Malformed)
	testing.expect_value(t, asset_load(&registry, &lease, scope, "odd").status, .Ready)
}
