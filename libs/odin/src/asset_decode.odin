package pixora

import image "vendor:stb/image"

// One unrotated atlas rectangle named in texture pixels.
Sheet_Frame :: struct {
	name: string,
	source: Rect,
}

// An ordered animation, with frame names in playback order.
Sheet_Animation :: struct {
	name: string,
	frames: []string,
}

// Borrows its registry's atlas and declarations until the last lease unloads.
Spritesheet :: struct {
	texture: ^Texture,
	frames: []Sheet_Frame,
	animations: []Sheet_Animation,
}

// Returns a sprite selecting the named frame, with its intrinsic dimensions.
sheet_frame :: proc(sheet: ^Spritesheet, name: string) -> (Sprite, bool) {
	for frame in sheet.frames {
		if frame.name == name { return {texture = sheet.texture, source = frame.source}, true }
	}

	return {}, false
}

// Returns frame names for a named animation. Look them up with sheet_frame.
sheet_animation :: proc(sheet: ^Spritesheet, name: string) -> ([]string, bool) {
	for animation in sheet.animations {
		if animation.name == name { return animation.frames, true }
	}

	return nil, false
}

@(private)
asset_decode :: proc(registry: ^Asset_Registry, entry: ^Asset_Entry, bytes: []byte) -> Asset_Status {
	switch entry.definition.kind {
	case .Sound:
		return entry.definition.decode_sound(&entry.sound, registry.scope, bytes, registry.allocator)
	case .Bytes:
		entry.bytes = bytes
	case .Font:
		if !asset_font_valid(bytes) || !font_init(&entry.font, bytes) { return .Malformed }

		entry.font.identity = next_serial()
	case .Texture, .Spritesheet:
		if !asset_decode_texture(registry, entry, bytes) { return .Malformed }

		if entry.definition.kind == .Spritesheet && !asset_decode_sheet(entry) { return .Malformed }
	}

	return .Ready
}

@(private)
asset_decode_texture :: proc(registry: ^Asset_Registry, entry: ^Asset_Entry, bytes: []byte) -> bool {
	if len(bytes) == 0 || len(bytes) > int(max(i32)) { return false }

	width, height: i32
	pixels := image.load_from_memory(raw_data(bytes), i32(len(bytes)), &width, &height, nil, 4)

	if pixels == nil { return false }

	rgba := pixels[:int(width) * int(height) * 4]

	premultiply_rgba(rgba, rgba)
	entry.scope = create_child(registry.scope)
	entry.texture = {
		width = int(width),
		height = int(height),
		format = .Premultiplied_Rgba,
		pixels = rgba,
		lifetime = entry.scope,
	}

	return true
}

@(private)
asset_free_pixels :: proc(texture: ^Texture) {
	if len(texture.pixels) != 0 { image.image_free(raw_data(texture.pixels)) }
}

@(private)
asset_decode_sheet :: proc(entry: ^Asset_Entry) -> bool {
	sheet := Spritesheet{&entry.texture, entry.definition.frames, entry.definition.animations}

	for frame, i in sheet.frames {
		if !sheet_frame_valid(sheet.texture, frame) { return false }

		for prior in sheet.frames[:i] {
			if prior.name == frame.name { return false }
		}
	}

	for animation, i in sheet.animations {
		if !sheet_animation_valid(&sheet, animation, i) { return false }
	}

	entry.sheet = sheet

	return true
}

@(private)
sheet_frame_valid :: proc(texture: ^Texture, frame: Sheet_Frame) -> bool {
	if frame.name == "" { return false }

	size := Vec2{f32(texture.width), f32(texture.height)}

	for axis in 0 ..< 2 {
		rect := frame.source

		if !(rect.origin[axis] >= 0 && rect.size[axis] > 0 && rect.origin[axis] + rect.size[axis] <= size[axis]) {
			return false
		}
	}

	return true
}

@(private)
sheet_animation_valid :: proc(sheet: ^Spritesheet, animation: Sheet_Animation, index: int) -> bool {
	if animation.name == "" || len(animation.frames) == 0 { return false }

	for prior in sheet.animations[:index] {
		if prior.name == animation.name { return false }
	}
	for name in animation.frames {
		if _, found := sheet_frame(sheet, name); !found { return false }
	}

	return true
}
