package pixora

import "base:runtime"
import stb "vendor:stb/vorbis"

// A retained sound may be copied. Its scope key detects a final release even after a reload.
Sound_Asset :: struct {
	lifetime: Scope,
	decoded: ^Decoded_Sound,
}

@(private)
Decoded_Sound :: struct {
	samples: Sound_Samples,
	allocator: runtime.Allocator,
}

// Declares buffered WAV PCM or Ogg Vorbis. Referencing this helper links the decoders.
sound_asset :: proc(name: string, source: Asset_Source) -> Asset_Definition {
	return {name = name, kind = .Sound, source = source, decode_sound = sound_decode}
}

@(private)
sound_decode :: proc(asset: ^Sound_Asset, owner: Scope, bytes: []byte, allocator: runtime.Allocator) -> Asset_Status {
	samples, status := decode_wav(bytes, allocator)

	if len(bytes) >= 4 && string(bytes[:4]) == "OggS" {
		samples, status = decode_vorbis(bytes, allocator)
	}

	if status != .Ready { return status }

	decoded, err := new(Decoded_Sound, allocator)

	if err != nil {
		delete(samples.values, allocator)

		return .Out_Of_Memory
	}

	decoded^ = {samples, allocator}
	asset^ = {create_child(owner), decoded}
	on_destroy(asset.lifetime, decoded, sound_free_samples)

	return .Ready
}

@(private)
sound_free_samples :: proc(decoded: ^Decoded_Sound) {
	delete(decoded.samples.values, decoded.allocator)
	free(decoded, decoded.allocator)
}

@(private)
decode_vorbis :: proc(bytes: []byte, allocator: runtime.Allocator) -> (Sound_Samples, Asset_Status) {
	if len(bytes) > int(max(i32)) { return {}, .Malformed }

	file := stb.open_memory(raw_data(bytes), i32(len(bytes)), nil, nil)

	if file == nil { return {}, .Malformed }

	defer stb.close(file)

	info := stb.get_info(file)

	if !sound_format_valid(info.channels, info.sample_rate) { return {}, .Malformed }

	frames := stb.stream_length_in_samples64(file)

	if frames <= 0 || frames > i64(max(i32) / 4 / info.channels) { return {}, .Malformed }

	values, err := make([]f32, int(frames) * int(info.channels), allocator)

	if err != nil { return {}, .Out_Of_Memory }

	count := stb.get_samples_float_interleaved(file, info.channels, raw_data(values), i32(len(values)))

	if i64(count) != frames || stb.get_error(file) != 0 {
		delete(values, allocator)

		return {}, .Malformed
	}

	return {values, i32(info.sample_rate), info.channels}, .Ready
}

@(private)
Wav :: struct {
	format, channels, bits, stride: u16,
	rate: u32,
	data: []byte,
}

@(private)
decode_wav :: proc(bytes: []byte, allocator: runtime.Allocator) -> (Sound_Samples, Asset_Status) {
	wav, ok := wav_chunks(bytes)
	width := int(wav.bits / 8)

	if !ok || wav.format != 1 || !sound_format_valid(i32(wav.channels), wav.rate) { return {}, .Malformed }

	if width < 1 ||
	   width > 4 ||
	   wav.bits % 8 != 0 ||
	   int(wav.stride) != width * int(wav.channels) { return {}, .Malformed }

	if len(wav.data) == 0 || len(wav.data) % int(wav.stride) != 0 { return {}, .Malformed }

	count := len(wav.data) / width

	if count > int(max(i32) / 4) { return {}, .Malformed }

	values, err := make([]f32, count, allocator)

	if err != nil { return {}, .Out_Of_Memory }

	for &sample, i in values {
		sample = wav_sample(wav.data[i * width:][:width])
	}

	return {values, i32(wav.rate), i32(wav.channels)}, .Ready
}

@(private)
sound_format_valid :: proc(channels: i32, rate: u32) -> bool {
	return (channels == 1 || channels == 2) && rate >= 3000 && rate <= 384000
}

@(private)
wav_chunks :: proc(bytes: []byte) -> (wav: Wav, ok: bool) {
	if len(bytes) < 12 || string(bytes[:4]) != "RIFF" || string(bytes[8:12]) != "WAVE" { return }

	size := u64(wav_uint(bytes[4:8])) + 8

	if size < 12 || size > u64(len(bytes)) { return }

	remaining := bytes[12:int(size)]

	for len(remaining) >= 8 {
		kind := string(remaining[:4])
		length := u64(wav_uint(remaining[4:8]))
		available := u64(len(remaining) - 8)

		if length > available { return }

		chunk := remaining[8:][:int(length)]
		// Accept a missing pad at the RIFF boundary. Interior odd chunks still consume a pad.
		padded := min(length + length % 2, available)

		remaining = remaining[8 + int(padded):]

		switch kind {
		case "fmt ":
			if !wav_format(&wav, chunk) { return }
		case "data":
			wav.data = chunk
		}
	}

	ok = len(remaining) == 0

	return
}

@(private)
wav_format :: proc(wav: ^Wav, chunk: []byte) -> bool {
	if len(chunk) < 16 { return false }

	wav.format = u16(wav_uint(chunk[:2]))
	wav.channels = u16(wav_uint(chunk[2:4]))
	wav.rate = wav_uint(chunk[4:8])
	wav.stride = u16(wav_uint(chunk[12:14]))
	wav.bits = u16(wav_uint(chunk[14:16]))

	if wav.format == 0xfffe {
		if !wav_extensible_pcm(chunk, wav.bits) { return false }

		wav.format = 1
	}

	return true
}

@(private)
wav_extensible_pcm :: proc(chunk: []byte, bits: u16) -> bool {
	if len(chunk) < 40 { return false }

	extension := int(wav_uint(chunk[16:18]))
	PCM_GUID :: "\x01\x00\x00\x00\x00\x00\x10\x00\x80\x00\x00\xaa\x00\x38\x9b\x71"

	return(
		extension >= 22 &&
		extension <= len(chunk) - 18 &&
		wav_uint(chunk[18:20]) == u32(bits) &&
		string(chunk[24:40]) == PCM_GUID \
	)
}

@(private)
wav_uint :: proc(bytes: []byte) -> (value: u32) {
	for item, i in bytes {
		value |= u32(item) << uint(8 * i)
	}

	return
}

@(private)
wav_sample :: proc(bytes: []byte) -> f32 {
	if len(bytes) == 1 { return f32(int(bytes[0]) - 128) / 128 }

	bits := wav_uint(bytes) << uint(32 - len(bytes) * 8)

	return f32(i32(bits)) / 2147483648
}
