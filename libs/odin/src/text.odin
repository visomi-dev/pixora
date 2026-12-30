package pixora

import "base:runtime"
import "core:math"
import stb "vendor:stb/truetype"

// References font metadata backed by the original font bytes.
Font :: struct {
	info: stb.fontinfo,
	identity: u64,
}

// Loads metadata for the first face. Keep the supplied bytes alive while using the font.
font_init :: proc(font: ^Font, bytes: []byte) -> bool {
	if len(bytes) == 0 { return false }

	offset := stb.GetFontOffsetForIndex(raw_data(bytes), 0)

	return offset >= 0 && bool(stb.InitFont(&font.info, raw_data(bytes), offset))
}

// Positions each line inside the measured width of the widest line.
Text_Align :: enum {
	Left,
	Center,
	Right,
}

// Describes the fonts, layout and styling of a retained text node.
Text :: struct {
	value: string,
	font, fallback: ^Font,
	size, spacing, line_height: f32,
	wrap_width: f32,
	color, stroke_color: Color,
	stroke_width: f32,
	align: Text_Align,
	anchor: Vec2,
}

// Identifies a glyph in the concrete font that supplies it.
Glyph :: struct {
	font: ^Font,
	index: i32,
}

// Uses the fallback font when the primary font lacks a code point.
text_glyph :: proc(t: ^Text, codepoint: rune) -> Glyph {
	index := stb.FindGlyphIndex(&t.font.info, codepoint)

	if index == 0 && t.fallback != nil {
		fallback := stb.FindGlyphIndex(&t.fallback.info, codepoint)

		if fallback != 0 { return {t.fallback, fallback} }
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

		if previous.font != nil { width += t.spacing }

		previous = glyph
	}

	return width
}

@(private)
line_at :: proc(value: string) -> (line, tail: string, more: bool) {
	for c, i in value {
		if c == '\n' || c == '\r' {
			next := i + 1

			if c == '\r' && next < len(value) && value[next] == '\n' { next += 1 }

			return value[:i], value[next:], true
		}
	}

	return value, "", false
}

@(private)
text_line_height :: proc(t: ^Text) -> f32 {
	return t.line_height if t.line_height > 0 else t.size * 1.2
}

// Measures the widest line and total line height in drawing coordinates.
text_measure :: proc(t: ^Text) -> Vec2 {
	if t.font == nil || t.size <= 0 { return {} }

	size: Vec2
	lines := text_lines(t)

	for {
		line, more := next_text_line(t, &lines)

		size.x = max(size.x, line_width(t, line))
		size.y += text_line_height(t)

		if !more { break }
	}

	return size
}

// Width and height in pixels of a glyph texture page.
ATLAS_SIZE :: 1024

@(private)
ATLAS_PAGE_LIMIT :: 8

// Caches rasterized glyphs for the frame’s current device scale.
Atlas :: struct {
	glyphs: map[Glyph_Key]Glyph_Image,
	pages: [dynamic]^Atlas_Page,
	page: int,
	device_scale: f32,
	allocator: runtime.Allocator,
}

// Distinguishes glyphs by font, raster size and outline radius.
Glyph_Key :: struct {
	glyph: Glyph,
	size: f32,
	outline: int,
	font_identity: u64,
}

// Stores the bearings and normalized texture coordinates for a rasterized glyph.
Glyph_Image :: struct {
	texture: ^Texture,
	position, size, uv0, uv1: Vec2,
}

// Owns one alpha texture and the cursor for its current packing row.
Atlas_Page :: struct {
	texture: Texture,
	x, y, row_height: int,
}

@(private)
atlas_init :: proc(a: ^Atlas, allocator: runtime.Allocator) {
	a^ = {
		allocator = allocator,
	}
	a.glyphs = make(map[Glyph_Key]Glyph_Image, allocator)
	a.pages = make([dynamic]^Atlas_Page, allocator)
}

@(private)
atlas_begin_frame :: proc(a: ^Atlas, device_scale: f32) {
	// Keep a spare page for new glyphs in the next frame. Recycling here invalidates no draw commands.
	if device_scale == a.device_scale && a.page < ATLAS_PAGE_LIMIT - 1 { return }

	a.device_scale = device_scale
	clear(&a.glyphs)
	a.page = 0
	for p in a.pages {
		p.x, p.y, p.row_height = 0, 0, 0
		for &pixel in p.texture.pixels { pixel = 0 }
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
	for a.page < ATLAS_PAGE_LIMIT {
		if a.page == len(a.pages) {
			p = new(Atlas_Page, a.allocator)
			p.texture = {ATLAS_SIZE, ATLAS_SIZE, .Alpha, make([]u8, ATLAS_SIZE * ATLAS_SIZE, a.allocator), 0, {}}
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

	return nil, 0, 0
}

@(private)
cached_glyph :: proc(a: ^Atlas, key: Glyph_Key) -> Glyph_Image {
	if cached, ok := a.glyphs[key]; ok { return cached }

	image, cache := rasterize_glyph(a, key)

	if cache { a.glyphs[key] = image }

	return image
}

@(private)
rasterize_glyph :: proc(a: ^Atlas, key: Glyph_Key) -> (Glyph_Image, bool) {
	info := &key.glyph.font.info
	scale := stb.ScaleForMappingEmToPixels(info, key.size)
	ratio := glyph_raster_fit(key, scale)

	if ratio == 0 { return {}, true }

	scale *= ratio
	x0, y0, x1, y1: i32

	stb.GetGlyphBitmapBox(info, key.glyph.index, scale, scale, &x0, &y0, &x1, &y1)
	w, h := int(x1 - x0), int(y1 - y0)
	r := int(f64(key.outline) * f64(ratio))
	width, height := w + r * 2, h + r * 2

	if w <= 0 || h <= 0 || max(width, height) + 2 > ATLAS_SIZE { return {}, true }

	p, x, y := atlas_pack(a, width, height)

	if p == nil { return {}, false }

	if r == 0 {
		dst := p.texture.pixels

		stb.MakeGlyphBitmap(info, &dst[y * ATLAS_SIZE + x], i32(w), i32(h), ATLAS_SIZE, scale, scale, key.glyph.index)
	} else {
		rasterize_outline(p, {x, y}, key.glyph, scale, r)
	}

	p.texture.revision += 1

	return Glyph_Image {
			texture = &p.texture,
			position = Vec2{f32(int(x0) - r), f32(int(y0) - r)} / ratio,
			size = Vec2{f32(width), f32(height)} / ratio,
			uv0 = Vec2{f32(x), f32(y)} / ATLAS_SIZE,
			uv1 = Vec2{f32(x + width), f32(y + height)} / ATLAS_SIZE,
		},
		true
}

@(private)
glyph_raster_fit :: proc(key: Glyph_Key, scale: f32) -> f32 {
	box: [4]i32

	if !bool(stb.GetGlyphBox(&key.glyph.font.info, key.glyph.index, &box[0], &box[1], &box[2], &box[3])) {
		return 0
	}

	// Measure in floating point before asking stb for integer bounds. Leave room for rounding after shrinking.
	lo := [2]f64{f64(box[0]), f64(box[1])} * f64(scale)
	hi := [2]f64{f64(box[2]), f64(box[3])} * f64(scale)
	extent := max(math.ceil(hi.x) - math.floor(lo.x), math.ceil(hi.y) - math.floor(lo.y))
	edge := extent + f64(key.outline) * 2

	if edge <= ATLAS_SIZE - 2 { return 1 }

	return f32((ATLAS_SIZE - 4) / edge)
}

@(private)
rasterize_outline :: proc(page: ^Atlas_Page, origin: [2]int, glyph: Glyph, scale: f32, r: int) {
	gw, gh: i32
	bitmap := stb.GetGlyphBitmap(&glyph.font.info, scale, scale, glyph.index, &gw, &gh, nil, nil)

	if bitmap == nil { return }

	defer stb.FreeBitmap(bitmap, nil)

	for dy in -r ..= r {
		extent := int(math.sqrt(f32(r * r - dy * dy)))

		for dx in -extent ..= extent {
			offset := (origin.y + r + dy) * ATLAS_SIZE + origin.x + r + dx

			blend_glyph_bitmap(page.texture.pixels, offset, bitmap, {int(gw), int(gh)})
		}
	}
}

@(private)
blend_glyph_bitmap :: proc(dst: []u8, offset: int, bitmap: [^]u8, size: [2]int) {
	for row in 0 ..< size.y {
		for col in 0 ..< size.x {
			index := offset + row * ATLAS_SIZE + col

			dst[index] = max(dst[index], bitmap[row * size.x + col])
		}
	}
}

// Layout borrows the raw text's style and applies only the measured wrapping width.
@(private)
object_text :: proc(object: ^Object) -> Text {
	text := object.text

	if item := object.layout_item;
	   item != nil && object.label == nil && text.wrap_width > 0 && item.text_wrap_width > 0 {
		text.wrap_width = item.text_wrap_width
	}

	return text
}

@(private)
frame_text :: proc(f: ^Frame, object: ^Object, transform: Draw_State) {
	text := object_text(object)
	t := &text

	if t.font == nil || t.size <= 0 || t.value == "" { return }

	// Rotation, skew and per-axis scaling reuse the same raster as the untransformed text.
	scale := f.atlas.device_scale * transform.text_scale

	if !(scale > 0 && scale <= max(f32) / t.size) { return }

	requested := t.size * scale
	raster := text_raster_size(f, &object.text_raster, requested, t.size * transform.text_scale)
	raster_scale := scale

	if raster != requested { raster_scale = raster / t.size }

	size := text_measure(t)
	lines := text_lines(t)
	ascent, descent: i32

	stb.GetFontVMetrics(&t.font.info, &ascent, &descent, nil)
	line_height := text_line_height(t)
	baseline := (line_height + f32(ascent + descent) * stb.ScaleForMappingEmToPixels(&t.font.info, t.size)) / 2
	y := baseline - size.y * t.anchor.y
	start := len(f.vertices)

	for {
		line, more := next_text_line(t, &lines)
		align := f32(int(t.align)) / 2
		left := (size.x - line_width(t, line)) * align - size.x * t.anchor.x

		if t.stroke_width > 0 {
			// Keep oversized requests representable on both hosts before fitting them to a page.
			outline := int(clamp(math.round(t.stroke_width * raster_scale / 2), 1, 1 << 30))

			frame_text_line(f, t, line, Text_Line{transform, {left, y}, raster, raster_scale, outline})
		}

		frame_text_line(f, t, line, Text_Line{transform, {left, y}, raster, raster_scale, 0})

		if !more { break }

		y += line_height
	}

	if raster != requested && len(f.vertices) > start { f.approximate_text = true }
}

@(private)
Text_Raster_Sample :: struct {
	frame: ^Frame,
	build: u64,
	logical, requested, raster: f32,
	changed: bool,
}

@(private)
text_raster_size :: proc(frame: ^Frame, sample: ^Text_Raster_Sample, requested, logical: f32) -> f32 {
	if sample.frame != frame || sample.build != frame.build {
		raster := requested
		changed := sample.frame == frame && sample.build + 1 == frame.build && sample.logical != logical

		// Keep the exact raster for fixed sizes and isolated edits.
		if changed && sample.changed {
			step := max(1, math.pow(f32(2), math.floor(math.log2(requested)) - 5))

			raster = clamp(math.round(requested / step) * step, step, max(f32))
		}

		sample^ = {frame, frame.build, logical, requested, raster, changed}
	}

	// A detached object may be drawn at a second scale in the same frame.
	return sample.raster if sample.requested == requested else requested
}

@(private)
Text_Line :: struct {
	transform: Draw_State,
	origin: Vec2,
	raster, scale: f32,
	outline: int,
}

@(private)
frame_text_line :: proc(f: ^Frame, t: ^Text, line: string, layout: Text_Line) {
	origin, scale, outline := layout.origin, layout.scale, layout.outline
	x := origin.x
	previous: Glyph

	for codepoint in line {
		glyph := text_glyph(t, codepoint)
		advance, kern := glyph_advance(glyph, previous, t.size)

		x += kern

		if previous.font != nil { x += t.spacing }

		image := cached_glyph(&f.atlas, {glyph, layout.raster, outline, glyph.font.identity})

		if image.texture != nil {
			a := Vec2{x, origin.y} + image.position / scale
			b := a + image.size / scale
			color := t.stroke_color if outline > 0 else t.color

			add_quad(f, layout.transform, image.texture, Quad{a, b, image.uv0, image.uv1}, color)
		}

		x += advance
		previous = glyph
	}
}
