#+build js

package web

import px "pixora:src"

foreign import browser "pixora"

foreign browser {
	@(private)
	controls_begin :: proc "c" (version: u64, x, y, scale: f64, ui: ^px.Ui) -> bool ---

	@(private)
	control_put :: proc "c" (id: u64, name: [^]byte, length: int, bounds: ^px.Rect, flags: u32) ---

	@(private)
	controls_end :: proc "c" () ---
}

@(private)
sync_controls :: proc(ui: ^px.Ui, placement: px.Viewport_Placement, hidden: bool) {
	version := ui.version * 2 + u64(hidden)

	visible_ui := nil if hidden else ui

	if !controls_begin(version, placement.offset.x, placement.offset.y, placement.scale, visible_ui) { return }

	defer controls_end()

	if hidden { return }

	for control in px.ui_controls(ui) {
		bounds := control.bounds
		flags := u32(control.disabled) | (u32(control.region) << 1)

		control_put(control.id, raw_data(control.name), len(control.name), &bounds, flags)
	}
}

// The browser queries the last UI frame during its non-passive wheel listener.
@(export)
pixora_preview_wheel :: proc(ui: ^px.Ui, x, y, delta: f64, pages: bool) -> bool {
	return px.ui_preview_wheel(ui, {position = {x, y}, delta = {0, delta}, pages = pages})
}
