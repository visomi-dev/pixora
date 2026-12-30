package harbor

import px "pixora:src"

Action :: enum {
	None,
	Start,
	Instructions,
	Pause,
	Resume,
	Return_To_Menu,
	Retry,
	Back_To_Menu,
	Play_Again,
}
Button_State :: enum {
	Idle,
	Hover,
	Pressed,
}

Button_Bounds :: struct {
	x, y, width, height: f32,
}

Button :: struct {
	using bounds: Button_Bounds,
	primary: bool,
	visual: px.Signal(Button_State),
	widget: px.Button,
	app: ^App,
	action: Action,
}

Fonts :: struct {
	display, body, fire: px.Font,
}

fonts_init :: proc(fonts: ^Fonts) -> bool {
	return(
		px.font_init(&fonts.display, #load("../assets/orbitron-600.ttf", []byte)) &&
		px.font_init(&fonts.body, #load("../../../../libs/odin/examples/assets/inter-400.ttf", []byte)) &&
		px.font_init(&fonts.fire, #load("../assets/inter-700.ttf", []byte)) \
	)
}

Label_Style :: struct {
	position: px.Vec2,
	size: f32,
	color: px.Color,
	align: px.Text_Align,
	body: bool,
}

label :: proc(fonts: ^Fonts, parent: ^px.Object, value: string, style: Label_Style) -> ^px.Object {
	obj := px.object_add(parent, .Text)

	obj.x, obj.y = style.position.x, style.position.y
	obj.text = label_text(fonts, value, style)

	return obj
}

label_text :: proc(fonts: ^Fonts, value: string, style: Label_Style) -> px.Text {
	size, align, body := style.size, style.align, style.body

	return {
		value = value,
		font = &fonts.body if body else &fonts.display,
		fallback = &fonts.display if body else &fonts.body,
		size = size,
		color = style.color,
		align = align,
		line_height = size * 1.37,
		spacing = 1.15 if !body && size < 17 else 0,
		anchor = {f32(int(align)) / 2, 0},
	}
}

Button_Spec :: struct {
	caption: string,
	bounds: Button_Bounds,
	primary: bool,
}

add_button :: proc(scene: ^Scene, parent: ^px.Object, action: Action, spec: Button_Spec) {
	bounds := spec.bounds
	button := &scene.buttons[action]
	color: px.Color = 0x091e24 if spec.primary else INK
	style := px.Button_Style {
		panel = {
			size = {bounds.width, bounds.height},
			radius = f32(9),
			fill = button_color(spec.primary, .Idle),
			stroke = {MINT if spec.primary else LINE, 1.25},
		},
		caption = {
			text = label_text(
				scene.fonts,
				spec.caption,
				{size = 11 if bounds.height < 48 else 15, color = color, align = .Center},
			),
		},
		focus_stroke = px.Panel_Stroke{},
	}

	button^ = {
		bounds = bounds,
		primary = spec.primary,
		app = scene.app,
		action = action,
	}
	px.button_create(
		&button.widget,
		parent,
		style,
		button,
		proc(button: ^Button) {
			// Change screens after the library releases the activation callback's borrowed scope.
			if button.app.pending_action == .None { button.app.pending_action = button.action }
		},
	)
	obj := button.widget.panel.object

	obj.x, obj.y = bounds.x, bounds.y
	obj.interaction = .Passive
	button.visual = px.signal(obj.scope, Button_State.Idle)
	px.effect(obj.scope, button, style_button)
}

style_button :: proc(button: ^Button) {
	style := button.widget.style

	style.panel.fill = button_color(button.primary, px.get(button.visual))
	px.button_style(&button.widget, style)
}

button_color :: proc(primary: bool, state: Button_State) -> px.Color {
	colors := [2][Button_State]px.Color {
		{.Idle = PANEL, .Hover = 0x244957, .Pressed = 0x183b4b},
		{.Idle = MINT, .Hover = 0xbaf7e8, .Pressed = 0x69ceb8},
	}

	return colors[int(primary)][state]
}
