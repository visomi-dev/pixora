package pixora

import "core:unicode/utf8"

@(private)
Text_Lines :: struct {
	tail, paragraph: string,
	new_paragraph, more: bool,
}

@(private)
text_lines :: proc(t: ^Text) -> Text_Lines {
	return {tail = t.value, new_paragraph = true}
}

@(private)
next_text_line :: proc(t: ^Text, lines: ^Text_Lines) -> (line: string, more: bool) {
	if lines.new_paragraph {
		lines.paragraph, lines.tail, lines.more = line_at(lines.tail)
	}

	line = lines.paragraph

	if t.wrap_width > 0 {
		line, lines.paragraph = wrap_text_line(t, line)

		if lines.paragraph != "" {
			lines.new_paragraph = false

			return line, true
		}
	}

	lines.new_paragraph = true

	return line, lines.more
}

@(private)
wrap_text_line :: proc(t: ^Text, value: string) -> (line, rest: string) {
	width: f32
	previous: Glyph
	last_end, word_start, break_at: int
	was_space := false

	for i := 0; i < len(value); {
		codepoint, bytes := utf8.decode_rune_in_string(value[i:])

		if wrap_space(codepoint) {
			if !was_space { break_at = last_end }

			was_space = true
		} else {
			if was_space { word_start = i }

			last_end = i + bytes
			was_space = false
		}

		glyph := text_glyph(t, codepoint)
		advance, kern := glyph_advance(glyph, previous, t.size)

		width += advance + kern

		if previous.font != nil { width += t.spacing }

		if width > t.wrap_width && break_at > 0 && !was_space {
			return value[:break_at], value[word_start:]
		}

		i += bytes
		previous = glyph
	}

	return value[:last_end], ""
}

@(private)
wrap_space :: proc(c: rune) -> bool {
	switch c {
	case '\t', ' ', '\u1680', '\u180e', '\u205f', '\u3000':
		return true
	}

	return (c >= '\u2000' && c <= '\u200a') && c != '\u2007'
}
