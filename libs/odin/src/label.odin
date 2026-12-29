package pixora

import "core:math"

// The text style at its preferred size, plus an optional positive lower limit for fitting.
Label_Style :: struct {
	text: Text,
	minimum: Maybe(f32),
}

// A label owns its display. Keep this storage stable while the display lives.
Label :: struct {
	object: ^Object,
	style: Label_Style,
	preferred, applied: Text_Stamp,
}

// Adds wrapping text whose standalone size is the preferred text size.
label_create :: proc(label: ^Label, parent: ^Object, style: Label_Style) -> bool {
	if !label_style_valid(style) { return false }

	object := object_add(parent, .Text)

	label^ = {
		object = object,
		style = style,
		preferred = text_stamp(style.text.value),
	}
	object.label = label
	label_apply(label, style.text)
	on_destroy(object.scope, label, proc(label: ^Label) { label.object = nil })

	return true
}

// Replaces the preferred style. The next layout pass fits it to the current slot.
label_style :: proc(label: ^Label, style: Label_Style) -> bool {
	if !label_style_valid(style) || label.object == nil { return false }

	stamp := text_stamp(style.text.value)
	previous := label.style
	changed := label.preferred != stamp || label_style_attributes(previous) != label_style_attributes(style)

	label.style, label.preferred = style, stamp

	if label.object.layout_item == nil {
		label_apply(label, style.text)
	} else {
		label.object.text.value = style.text.value

		if changed { layout_object_changed(label.object) }
	}

	return true
}

@(private)
label_style_attributes :: proc(style: Label_Style) -> Label_Style {
	return {text_attributes(style.text), style.minimum}
}

@(private)
label_style_valid :: proc(style: Label_Style) -> bool {
	minimum, supplied := style.minimum.?

	return !supplied || (minimum > 0 && layout_number(minimum))
}

@(private)
label_apply :: proc(label: ^Label, text: Text) {
	changed := label.applied != label.preferred || text_attributes(label.object.text) != text_attributes(text)

	label.object.text, label.applied = text, label.preferred

	if changed { object_redraw(label.object) }
}

@(private)
label_bounds :: proc(text: ^Text) -> Rect {
	if text.value == "" { return {} }

	size := text_measure(text)
	stroke := Vec2{max(0, text.stroke_width), max(0, text.stroke_width)}

	return {-size * text.anchor - stroke / 2, size + stroke}
}

@(private)
label_measure :: proc(style: Label_Style, axes: Layout_Axes, wrap: bool) -> Text {
	text := style.text

	if wrap || text.wrap_width > 0 {
		if width, given := axes.x.?; given { text.wrap_width = max(1, width) }
	}

	minimum, supplied := style.minimum.?

	if !supplied { return text }

	return fit_text(text, minimum, axes)
}

@(private)
fit_text :: proc(text: Text, minimum: f32, axes: Layout_Axes) -> Text {
	if minimum >= text.size || text.font == nil || text.value == "" { return text }

	if axes == {} || text_fits(text, axes) { return text }

	low, high := minimum, text.size

	for _ in 0 ..< 32 {
		if high - low <= 0.5 { break }

		middle := low + max(1, math.floor(high - low)) * 0.5

		if middle <= low || middle >= high { break }

		if text_fits(text_resize(text, middle), axes) {
			low = middle
		} else {
			high = middle
		}
	}

	return text_resize(text, low)
}

@(private)
text_fits :: proc(text: Text, axes: Layout_Axes) -> bool {
	copy := text
	size := label_bounds(&copy).size

	for axis in 0 ..< 2 {
		if limit, known := axes[axis].?; known && size[axis] > limit { return false }
	}

	return true
}

@(private)
text_resize :: proc(text: Text, size: f32) -> Text {
	value := text
	ratio := size / text.size

	value.size = size
	value.spacing *= ratio
	value.line_height *= ratio

	return value
}
