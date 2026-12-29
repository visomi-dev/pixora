package pixora

// Disabled takes precedence over a held contact, then hover.
Button_State :: enum {
	Idle,
	Hovered,
	Pressed,
	Disabled,
}

// Appearance overrides a state-specific fill or nine-slice background.
Button_Appearance :: struct {
	fill: Maybe(Color),
	art: Maybe(Panel_Art),
}

// A caption and optional icon, with a native accessible name defaulting to the caption.
Button_Style :: struct {
	panel: Panel_Style,
	caption: Label_Style,
	accessible_name: string,
	disabled: bool,
	icon: ^Texture,
	icon_size: Maybe(f32),
	focus_stroke: Maybe(Panel_Stroke), // Zero width leaves the focus indicator to the host.
	hovered, pressed, disabled_appearance: Button_Appearance,
}

// Clear caller-owned storage before creation and keep it stable through object teardown.
Button :: struct {
	panel: Panel,
	state: Signal(Button_State),
	style: Button_Style,
	caption_stamp, name_stamp: Text_Stamp,
	focused: bool,
	caption, icon: ^Object,
	armed: [dynamic]i32,
	released: Maybe(i32),
	caption_bytes: [dynamic]byte,
	metrics: Button_Metrics,
	data: rawptr,
	activate: proc(data: rawptr),
}

@(private)
Button_Metrics :: struct {
	icon_size: Vec2,
	font, fallback: u64,
}

// Adds a button. Its activation procedure can dispose the button or request a scene transition.
button_create :: proc(
	button: ^Button,
	parent: ^Object,
	style: Button_Style,
	data: ^$D,
	activate: proc(data: ^D),
) -> bool {
	if !button_style_valid(style) { return false }

	button^ = {}
	panel_create(&button.panel, parent, button_panel_style(style))
	object := button.panel.object

	button.style = style
	button.caption_stamp, button.name_stamp = text_stamp(style.caption.text.value), text_stamp(style.accessible_name)
	button.state = signal(object.scope, Button_State.Idle)
	button.caption = object_add(object, .Text)
	button.icon = object_add(object, .Sprite)
	button.caption.interaction, button.icon.interaction = .None, .None
	button.armed.allocator, button.caption_bytes.allocator = object.allocator, object.allocator
	button.data, button.activate = data, transmute(proc(data: rawptr))activate
	object.button = button
	ui_link_branch(object)
	on_destroy(object.scope, button, button_release)

	for notice in Pointer_Notice { pointer_on(object, notice, object.scope, button, button_pointer) }

	button_refresh(button, true)
	button_publish(button)

	return true
}

// Applies a new caption, appearance or disabled state as one change.
button_style :: proc(button: ^Button, style: Button_Style) -> bool {
	if button.panel.object == nil || !button_style_valid(style) { return false }

	caption, name := text_stamp(style.caption.text.value), text_stamp(style.accessible_name)
	changed := button_style_changed(button, style, caption, name)

	button.style = style
	button.caption_stamp, button.name_stamp = caption, name

	if !changed {
		if style.caption.minimum == nil { button.caption.text.value = style.caption.text.value }

		return true
	}

	if style.disabled { clear(&button.armed) }

	panel_style_apply(&button.panel, button_panel_style(style))
	panel_refresh(&button.panel)
	button_publish(button)

	return true
}

@(private)
button_style_changed :: proc(button: ^Button, style: Button_Style, caption, name: Text_Stamp) -> bool {
	if button.caption_stamp != caption || button.name_stamp != name { return true }

	previous, next := button.style, style

	previous.accessible_name, next.accessible_name = "", ""
	previous.caption.text, next.caption.text = text_attributes(previous.caption.text), text_attributes(next.caption.text)

	return previous != next
}

@(private)
button_panel_style :: proc(style: Button_Style) -> Panel_Style {
	panel := style.panel

	if panel.size == {} { panel.size = {160, 44} }

	return panel
}

@(private)
button_style_valid :: proc(style: Button_Style) -> bool {
	return(
		panel_style_valid(style.panel) &&
		label_style_valid(style.caption) &&
		layout_size_valid({style.icon_size.? or_else 24, (style.focus_stroke.? or_else {}).width}) &&
		panel_art_valid(style.hovered.art) &&
		panel_art_valid(style.pressed.art) &&
		panel_art_valid(style.disabled_appearance.art) \
	)
}

@(private)
button_release :: proc(button: ^Button) {
	delete(button.armed)
	delete(button.caption_bytes)
}

@(private)
button_pointer :: proc(button: ^Button, sample: Pointer_Sample) -> string {
	if disposed(button.panel.object.scope) { return "" }

	#partial switch sample.phase {
	case .Start:
		if !button.style.disabled { append(&button.armed, sample.id) }
	case .End, .Cancel:
		button.released = nil

		for id, i in button.armed {
			if id == sample.id {
				unordered_remove(&button.armed, i)
				button.released = id

				break
			}
		}
	case .Tap:
		if button.released == sample.id { button_activate(button) }

		return ""
	}

	button_refresh(button, false)
	button_publish(button)

	return ""
}

@(private)
button_activate :: proc(button: ^Button) {
	if button.style.disabled || button.activate == nil { return }

	guard: Scope_Borrow

	scope_borrow(&guard, button.panel.object.scope)
	defer scope_return(&guard)

	button.activate(button.data)
}

@(private)
button_state :: proc(button: ^Button) -> Button_State {
	if button.style.disabled { return .Disabled }

	if len(button.armed) > 0 { return .Pressed }

	if pointer_hovered(button.panel.object) { return .Hovered }

	return .Idle
}

@(private)
button_refresh :: proc(button: ^Button, arrangement: bool) {
	state := button_state(button)
	style := button.style
	panel := &button.panel
	colors := [Button_State]Color {
		.Idle = panel.style.fill.? or_else 0x203044,
		.Hovered = 0x324d69,
		.Pressed = 0x152438,
		.Disabled = 0x4d535c,
	}
	overrides := #partial [Button_State]Button_Appearance {
		.Hovered = style.hovered,
		.Pressed = style.pressed,
		.Disabled = style.disabled_appearance,
	}
	override := overrides[state]
	art := panel.style.art if override.art == nil else override.art
	focus := Panel_Stroke{}

	if button.focused && !style.disabled { focus = style.focus_stroke.? or_else {0xffffff, 2} }

	appearance := Panel_Appearance{override.fill.? or_else colors[state], art, focus}

	if arrangement {
		panel.object.hit_rect = Rect{{}, panel.size}
		button_arrange(button)
	}

	if arrangement || panel.appearance != appearance { panel_paint(panel, appearance) }

}

@(private)
button_publish :: proc(button: ^Button) {
	state := button_state(button)

	if state != peek(button.state) { set(button.state, state) }
}

@(private)
button_arrange :: proc(button: ^Button) {
	style := button.style
	size := button.panel.size
	text := style.caption.text
	metrics := button_metrics(button)
	icon_size := metrics.icon_size
	gap := f32(8) if icon_size.x > 0 && text.value != "" else 0

	button.metrics = metrics
	text.anchor = {0.5, 0.5}

	if minimum, supplied := style.caption.minimum.?; supplied {
		text.value = button_one_line(button, text.value)
		text.wrap_width = 0
		text = fit_text(text, minimum, {max(0, size.x - 8 - icon_size.x - gap), max(0, size.y - 8)})
	}

	width := 0 if text.value == "" else text_measure(&text).x

	button.caption.text = text
	button.caption.x, button.caption.y = (size.x + icon_size.x + gap) / 2, size.y / 2
	button.icon.x, button.icon.y = (size.x - width - gap) / 2, size.y / 2
	button.icon.visible = icon_size.x > 0
	button.icon.sprite = {
		texture = style.icon,
		size = icon_size,
		anchor = {0.5, 0.5},
	}
}

@(private)
button_icon_size :: proc(button: ^Button) -> Vec2 {
	icon := button.style.icon
	size := button.style.icon_size.? or_else 24

	if icon == nil || size == 0 || min(icon.width, icon.height) <= 0 { return {} }

	return Vec2{f32(icon.width), f32(icon.height)} * (size / f32(max(icon.width, icon.height)))
}

@(private)
button_one_line :: proc(button: ^Button, value: string) -> string {
	clear(&button.caption_bytes)

	for b, i in transmute([]byte)value {
		switch b {
		case '\r':
			append(&button.caption_bytes, byte(' '))
		case '\n':
			if i == 0 || value[i - 1] != '\r' { append(&button.caption_bytes, byte(' ')) }
		case:
			append(&button.caption_bytes, b)
		}
	}

	return string(button.caption_bytes[:])
}

@(private)
button_metrics :: proc(button: ^Button) -> Button_Metrics {
	text := button.style.caption.text
	metrics := Button_Metrics {
		icon_size = button_icon_size(button),
	}

	if text.font != nil { metrics.font = text.font.identity }

	if text.fallback != nil { metrics.fallback = text.fallback.identity }

	return metrics
}

@(private)
button_metrics_changed :: proc(button: ^Button) -> bool {
	if button.metrics == button_metrics(button) { return false }

	button_arrange(button)
	object_redraw(button.panel.object)

	return true
}
