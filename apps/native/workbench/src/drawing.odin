package workbench

import px "pixora:src"

build_masks :: proc(view: ^Screen_View) {
	text(view, view.root, "Graphics mask", {64, 108})
	text(view, view.root, "Nested rectangle and graphics masks", {316, 108})
	source := px.object_add(view.root, .Graphics)

	px.circle(&source.graphics, 152, 234, 72)
	px.circle(&source.graphics, 414, 234, 72)
	px.fill(&source.graphics, 0xffffff)
	left := box(view.root, {{64, 144}, {176, 180}}, MINT)
	right := box(view.root, {{316, 144}, {196, 180}}, AMBER)

	px.object_set_mask(left, source)
	px.object_set_mask(right, px.Rect{{98, 16}, {98, 148}})
	px.object_set_mask(box(right, {{}, {196, 180}}, 0x9a8cff), source)
}

build_blend :: proc(view: ^Screen_View) {
	modes := [?]px.Blend_Mode{.Normal, .Add, .Multiply, .Screen}
	names := [?]string{"Normal", "Add", "Multiply", "Screen"}

	for mode, i in modes {
		x := 32 + f32(i) * 148

		text(view, view.root, names[i], {x, 140})
		box(view.root, {{x, 186}, {88, 88}}, 0x803020)
		overlay := box(view.root, {{x + 36, 218}, {88, 88}}, 0x2080a0)

		overlay.blend = mode
	}
}

@(private)
alpha := [1]px.Filter{px.Alpha_Filter(0.5)}
@(private)
swap_channels := [1]px.Filter{px.Color_Matrix{{0, 0, 1, 0, 0}, {0, 1, 0, 0, 0}, {1, 0, 0, 0, 0}, {0, 0, 0, 1, 0}}}
@(private)
blur := [1]px.Filter{px.Blur_Filter(8)}

build_filters :: proc(view: ^Screen_View) {
	names := [?]string{"Group alpha", "Color matrix", "Blur"}
	filters := [?][]px.Filter{alpha[:], swap_channels[:], blur[:]}

	for name, i in names {
		x := 64 + f32(i) * 176

		text(view, view.root, name, {x, 140})
		group := px.object_add(view.root)

		group.filters = filters[i]
		box(group, {{x, 188}, {80, 80}}, 0xe84c40)
		box(group, {{x + 28, 220}, {80, 80}}, 0xf6ac46)
	}
}

build_layout :: proc(view: ^Screen_View) {
	text(view, view.root, "Padded row with centered tiles and proportional widths", {64, 108})
	panel := box(view.root, {{64, 144}, {512, 208}}, 0x203044)
	row, _ := px.layout_root(
		&view.workbench.app.layout,
		panel,
		px.Rect{{}, {512, 208}},
		{direction = .Row, gap = 16, padding = px.Insets{24, 24, 24, 24}, align = .Center, snap = true},
	)

	colors := [3]px.Color{MINT, AMBER, 0x9a8cff}

	for &tile, i in view.tiles {
		px.panel_create(&tile, panel, {size = {140, 72}, fill = colors[i]})
		px.layout_add(row, tile.object, {width = px.Percent(30)})
	}
}
