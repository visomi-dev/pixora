package pixora

import "base:runtime"
import "core:math"
import stb "vendor:stb/truetype"

Font :: struct {
	info: stb.fontinfo,
}

font_init :: proc(font: ^Font, bytes: []byte) -> bool {
	if len(bytes) == 0 {return false}
	offset := stb.GetFontOffsetForIndex(raw_data(bytes), 0)
	return offset >= 0 && bool(stb.InitFont(&font.info, raw_data(bytes), offset))
}

Text_Align :: enum {Left, Center, Right}

Text :: struct {
	value: string,
	font, fallback: ^Font,
	size, spacing, line_height: f32,
	color, stroke_color: Color,
	stroke_width: f32,
	align: Text_Align,
	anchor: Vec2,
}

Glyph :: struct {
	font: ^Font,
	index: i32,
}

text_glyph :: proc(t: ^Text, codepoint: rune) -> Glyph {
	index := stb.FindGlyphIndex(&t.font.info, codepoint)
	if index == 0 && t.fallback != nil {
		fallback := stb.FindGlyphIndex(&t.fallback.info, codepoint)
		if fallback != 0 {return {t.fallback, fallback}}
	}
	return {t.font, index}
}

@(private)
glyph_advance :: proc(glyph, previous: Glyph, size: f32) -> (advance, kern: f32) {
	units: i32
	stb.GetGlyphHMetrics(&glyph.font.info, glyph.index, &units, nil)
	scale := stb.ScaleForMappingEmToPixels(&glyph.font.info, size)
	advance = f32(units) * scale
	if glyph.font == previous.font {
		kern = f32(stb.GetGlyphKernAdvance(&glyph.font.info, previous.index, glyph.index)) * scale
	}
	return
}

@(private)
line_width :: proc(t: ^Text, line: string) -> f32 {
	width: f32
	previous: Glyph
	for codepoint in line {
		glyph := text_glyph(t, codepoint)
		advance, kern := glyph_advance(glyph, previous, t.size)
		width += advance + kern
		if previous.font != nil {width += t.spacing}
		previous = glyph
	}
	return width
}

@(private)
line_at :: proc(value: string) -> (line, tail: string, more: bool) {
	for c, i in value {
		if c == '\n' {
			end := i
			if end > 0 && value[end - 1] == '\r' {end -= 1}
			return value[:end], value[i + 1:], true
		}
	}
	return value, "", false
}

@(private)
text_line_height :: proc(t: ^Text) -> f32 {
	return t.line_height if t.line_height > 0 else t.size * 1.2
}

text_measure :: proc(t: ^Text) -> Vec2 {
	if t.font == nil || t.size <= 0 {return {}}
	size: Vec2
	tail := t.value
	for {
		line, rest, more := line_at(tail)
		size.x = max(size.x, line_width(t, line))
		size.y += text_line_height(t)
		if !more {break}
		tail = rest
	}
	return size
}

ATLAS_SIZE :: 1024

Atlas :: struct {
	glyphs: map[Glyph_Key]Glyph_Image,
	pages: [dynamic]^Atlas_Page,
	page: int,
	device_scale: f32,
	allocator: runtime.Allocator,
}

Glyph_Key :: struct {
	glyph: Glyph,
	size: f32,
	outline: int,
}

Glyph_Image :: struct {
	texture: ^Texture,
	position, size, uv0, uv1: Vec2,
}

Atlas_Page :: struct {
	texture: Texture,
	x, y, row_height: int,
}

@(private)
atlas_init :: proc(a: ^Atlas, allocator: runtime.Allocator) {
	a^ = {allocator = allocator}
	a.glyphs = make(map[Glyph_Key]Glyph_Image, allocator)
	a.pages = make([dynamic]^Atlas_Page, allocator)
}

@(private)
atlas_reset :: proc(a: ^Atlas) {
	clear(&a.glyphs)
	a.page = 0
	for p in a.pages {
		p.x, p.y, p.row_height = 0, 0, 0
		for &pixel in p.texture.pixels {pixel = 0}
		p.texture.revision += 1
	}
}

@(private)
atlas_destroy :: proc(a: ^Atlas) {
	for p in a.pages {
		delete(p.texture.pixels, a.allocator)
		free(p, a.allocator)
	}
	delete(a.pages)
	delete(a.glyphs)
}

@(private)
atlas_pack :: proc(a: ^Atlas, width, height: int) -> (p: ^Atlas_Page, x, y: int) {
	for {
		if a.page == len(a.pages) {
			p = new(Atlas_Page, a.allocator)
			p.texture = {ATLAS_SIZE, ATLAS_SIZE, .Alpha, make([]u8, ATLAS_SIZE * ATLAS_SIZE, a.allocator), 0}
			append(&a.pages, p)
		}
		p = a.pages[a.page]
		if p.x + width + 2 > ATLAS_SIZE {
			p.x, p.y, p.row_height = 0, p.y + p.row_height, 0
		}
		if p.y + height + 2 <= ATLAS_SIZE {
			x, y = p.x + 1, p.y + 1
			p.x += width + 2
			p.row_height = max(p.row_height, height + 2)
			return
		}
		a.page += 1
	}
}

@(private)
cached_glyph :: proc(a: ^Atlas, key: Glyph_Key) -> Glyph_Image {
	if cached, ok := a.glyphs[key]; ok {return cached}
	info := &key.glyph.font.info
	scale := stb.ScaleForMappingEmToPixels(info, key.size)
	x0, y0, x1, y1: i32
	stb.GetGlyphBitmapBox(info, key.glyph.index, scale, scale, &x0, &y0, &x1, &y1)
	w, h := int(x1 - x0), int(y1 - y0)
	image: Glyph_Image
	r := key.outline
	width, height := w + r * 2, h + r * 2
	if w > 0 && h > 0 && width + 2 <= ATLAS_SIZE && height + 2 <= ATLAS_SIZE {
		p, x, y := atlas_pack(a, width, height)
		dst := p.texture.pixels
		if r == 0 {
			stb.MakeGlyphBitmap(info, &dst[y * ATLAS_SIZE + x], i32(w), i32(h), ATLAS_SIZE, scale, scale, key.glyph.index)
		} else {
			gw, gh: i32
			bitmap := stb.GetGlyphBitmap(info, scale, scale, key.glyph.index, &gw, &gh, nil, nil)
			if bitmap != nil {
				for dy in -r ..= r {
					extent := int(math.sqrt(f32(r * r - dy * dy)))
					for dx in -extent ..= extent {
						for row in 0 ..< int(gh) {
							offset := (y + row + r + dy) * ATLAS_SIZE + x + r + dx
							for col in 0 ..< int(gw) {
								dst[offset + col] = max(dst[offset + col], bitmap[row * int(gw) + col])
							}
						}
					}
				}
				stb.FreeBitmap(bitmap, nil)
			}
		}
		p.texture.revision += 1
		image = {
			texture = &p.texture,
			position = {f32(int(x0) - r), f32(int(y0) - r)},
			size = {f32(width), f32(height)},
			uv0 = Vec2{f32(x), f32(y)} / ATLAS_SIZE,
			uv1 = Vec2{f32(x + width), f32(y + height)} / ATLAS_SIZE,
		}
	}
	a.glyphs[key] = image
	return image
}

@(private)
frame_text :: proc(f: ^Frame, t: ^Text, transform: Transform) {
	if t.font == nil || t.size <= 0 || t.value == "" {return}
	size := text_measure(t)
	scale := f.atlas.device_scale * abs(transform.scale)
	tail := t.value
	ascent, descent: i32
	stb.GetFontVMetrics(&t.font.info, &ascent, &descent, nil)
	line_height := text_line_height(t)
	baseline := (line_height + f32(ascent + descent) * stb.ScaleForMappingEmToPixels(&t.font.info, t.size)) / 2
	y := baseline - size.y * t.anchor.y
	for {
		line, rest, more := line_at(tail)
		align := f32(int(t.align)) / 2
		left := (size.x - line_width(t, line)) * align - size.x * t.anchor.x
		if t.stroke_width > 0 {
			frame_text_line(f, t, transform, line, {left, y}, scale, max(1, int(math.round(t.stroke_width * scale / 2))))
		}
		frame_text_line(f, t, transform, line, {left, y}, scale, 0)
		if !more {break}
		tail = rest
		y += line_height
	}
}

@(private)
frame_text_line :: proc(f: ^Frame, t: ^Text, transform: Transform, line: string, origin: Vec2, scale: f32, outline: int) {
	x := origin.x
	previous: Glyph
	for codepoint in line {
		glyph := text_glyph(t, codepoint)
		advance, kern := glyph_advance(glyph, previous, t.size)
		x += kern
		if previous.font != nil {x += t.spacing}
		image := cached_glyph(&f.atlas, {glyph, t.size * scale, outline})
		if image.texture != nil {
			a := Vec2{x, origin.y} + image.position / scale
			b := a + image.size / scale
			add_quad(f, transform, image.texture, a, b, image.uv0, image.uv1, t.stroke_color if outline > 0 else t.color)
		}
		x += advance
		previous = glyph
	}
}
