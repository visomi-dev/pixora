#+build !js

package pixora

import "core:testing"

import "../test_support"

@(test)
text_atlas_caches_spaces_but_retries_glyphs_omitted_at_capacity :: proc(t: ^testing.T) {
	context.allocator = test_support.heap_allocator(t)

	scope := scope_create()
	defer dispose(scope)

	font: Font
	frame: Frame
	text := object_create(scope, .Text)

	testing.expect(t, font_init(&font, #load("../fixtures/inter-400.ttf", []byte)))
	frame_init(&frame)
	defer frame_destroy(&frame)

	text.text = {
		font = &font,
		size = 3000,
		value = " WWWWWABCDEFGHIJKLMNO",
	}
	frame_build(&frame, text, 1)
	space := text_glyph(&text.text, ' ')
	last := text_glyph(&text.text, 'O')
	_, cached_space := frame.atlas.glyphs[{space, 3000, 0, font.identity}]
	_, cached_last := frame.atlas.glyphs[{last, 3000, 0, font.identity}]

	testing.expect_value(t, frame.atlas.page, ATLAS_PAGE_LIMIT)
	testing.expect(t, cached_space, "space was not cached")
	testing.expect(t, !cached_last, "glyph omitted at capacity was cached")
	text.text.value = "O"
	frame_build(&frame, text, 1)
	testing.expect_value(t, len(frame.indices), 6)
}
