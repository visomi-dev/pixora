package pixora

// Optional nine-slice background. Omit scale for one logical unit per texture pixel.
// An explicit scale must be positive.
Panel_Art :: struct {
	texture: ^Texture,
	slice: Insets,
	scale: Maybe(f32),
}

// An outline centered on the panel edge.
Panel_Stroke :: struct {
	color: Color,
	width: f32,
}

// Intrinsic dimensions, default content padding and background appearance.
Panel_Style :: struct {
	size: Vec2,
	padding: Insets,
	radius: Maybe(f32),
	fill: Maybe(Color),
	stroke: Panel_Stroke,
	art: Maybe(Panel_Art),
}

// A rounded or nine-slice box. Its object owns the drawing and layout hooks.
Panel :: struct {
	object: ^Object,
	size: Vec2,
	style: Panel_Style,
	box: Layout_Box,
	allocated: Maybe(Vec2),
	background: ^Object,
	pieces: [9]^Object,
	appearance: Panel_Appearance,
}

@(private)
Panel_Appearance :: struct {
	fill: Color,
	art: Maybe(Panel_Art),
	focus: Panel_Stroke,
}

// Adds a panel with its own content box.
panel_create :: proc(panel: ^Panel, parent: ^Object, style: Panel_Style = {}) -> bool {
	if !panel_style_valid(style) { return false }

	object := object_add(parent)

	panel^ = {
		object = object,
		background = object_add(object, .Graphics),
		box = {data = panel, apply = panel_allocate},
	}
	panel.background.interaction = .None
	object.layout_box = &panel.box
	on_destroy(object.scope, panel, proc(panel: ^Panel) { panel.object = nil })
	panel_style_apply(panel, style)
	panel_allocate(panel, nil)

	return true
}

// Updates the panel's preferred size and appearance and preserves its current allocation.
panel_style :: proc(panel: ^Panel, style: Panel_Style) -> bool {
	if panel.object == nil || !panel_style_valid(style) { return false }

	if panel.style != style {
		panel_style_apply(panel, style)
		panel_refresh(panel)
	}

	return true
}

@(private)
panel_style_valid :: proc(style: Panel_Style) -> bool {
	radius := style.radius.? or_else 8

	return(
		layout_size_valid(style.size) &&
		layout_insets_valid(style.padding) &&
		layout_size_valid({radius, style.stroke.width}) &&
		panel_art_valid(style.art) \
	)
}

@(private)
panel_art_valid :: proc(value: Maybe(Panel_Art)) -> bool {
	art, supplied := value.?

	if !supplied { return true }

	scale := art.scale.? or_else 1

	return art.texture != nil && scale > 0 && layout_number(scale) && layout_insets_valid(art.slice)
}

@(private)
panel_style_apply :: proc(panel: ^Panel, style: Panel_Style) {
	panel.style = style
	panel.box.size, panel.box.padding = style.size, style.padding

	layout_object_changed(panel.object)
}

@(private)
panel_allocate :: proc(data: rawptr, size: Maybe(Vec2)) {
	panel := cast(^Panel)data

	if panel.allocated == size && panel.size == (size.? or_else panel.style.size) { return }

	panel.allocated = size
	panel_refresh(panel)
}

@(private)
panel_refresh :: proc(panel: ^Panel) {
	object := panel.object
	size := panel.allocated.? or_else panel.style.size

	panel.size = size

	if button := object.button; button != nil {
		button_refresh(button, true)

		return
	}

	panel_paint(panel, {panel.style.fill.? or_else 0x203044, panel.style.art, {}})

	if object.scroll != nil { scroll_resize(object.scroll) }
}

@(private)
panel_paint :: proc(panel: ^Panel, appearance: Panel_Appearance) {
	panel.appearance = appearance
	g := &panel.background.graphics

	clear(&g.vertices)
	clear(&g.indices)
	clear(&g.paths)
	clear(&g.points)
	g.styled = false

	size := panel.size
	art, has_art := appearance.art.?
	visible := size.x > 0 && size.y > 0

	if visible && has_art {
		panel_place_art(panel, art)
	} else {
		panel_hide_art(panel)
	}

	if visible && (appearance.focus.width > 0 || !has_art) {
		panel_paint_box(panel, g, has_art)
	}

	object_redraw(panel.object)
}

@(private)
panel_paint_box :: proc(panel: ^Panel, g: ^Graphics, has_art: bool) {
	size := panel.size
	style := panel.style
	appearance := panel.appearance

	round_rect(g, 0, 0, size.x, size.y, style.radius.? or_else 8)

	if has_art {
		stroke(g, appearance.focus.color, appearance.focus.width)

		return
	}

	fill(g, appearance.fill)

	if style.stroke.width > 0 { stroke(g, style.stroke.color, style.stroke.width) }

	if appearance.focus.width > 0 { stroke(g, appearance.focus.color, appearance.focus.width) }
}

@(private)
panel_hide_art :: proc(panel: ^Panel) {
	for sprite in panel.pieces {
		if sprite == nil { break }

		sprite.visible = false
		sprite.sprite.texture = nil
	}
}

@(private)
panel_place_art :: proc(panel: ^Panel, art: Panel_Art) {
	if panel.pieces[0] == nil {
		for &piece in panel.pieces {
			piece = object_add(panel.object, .Sprite)
			piece.interaction = .None
			object_move_before(piece, panel.background)
		}
	}

	texture := art.texture
	source := Vec2{f32(texture.width), f32(texture.height)}
	scale := art.scale.? or_else 1
	left, right := layout_insets(art.slice)
	sx := panel_slices(source.x, left.x, right.x, 1)
	sy := panel_slices(source.y, left.y, right.y, 1)
	dx := panel_slices(panel.size.x, sx[1], source.x - sx[2], scale)
	dy := panel_slices(panel.size.y, sy[1], source.y - sy[2], scale)

	for piece, i in panel.pieces {
		x, y := i % 3, i / 3
		area := Rect{{sx[x], sy[y]}, {sx[x + 1] - sx[x], sy[y + 1] - sy[y]}}
		size := Vec2{dx[x + 1] - dx[x], dy[y + 1] - dy[y]}

		piece.x, piece.y = dx[x], dy[y]
		piece.visible = min(size.x, size.y, area.size.x, area.size.y) > 0
		piece.sprite = {
			texture = texture,
			size = size,
			source = area,
		}
	}
}

@(private)
panel_slices :: proc(size, start, end, scale: f32) -> [4]f32 {
	sum := start + end
	factor := min(scale, size / sum) if sum > 0 else scale

	return {0, start * factor, size - end * factor, size}
}
