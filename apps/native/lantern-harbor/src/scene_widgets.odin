package harbor

import px "pixora:src"

// The browser's accessible buttons follow this order, omitting None.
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
}

Fonts :: struct {
	display, body, fire: px.Font,
}

fonts_init :: proc(fonts: ^Fonts) -> bool {
	return(
		px.font_init(&fonts.display, #load("../assets/orbitron-600.ttf", []byte)) &&
		px.font_init(&fonts.body, #load("../assets/inter-400.ttf", []byte)) &&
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
	size, align, body := style.size, style.align, style.body

	obj.x, obj.y = style.position.x, style.position.y
	obj.text = {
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

	return obj
}

Button_Spec :: struct {
	caption: string,
	bounds: Button_Bounds,
	primary: bool,
}

add_button :: proc(scene: ^Scene, parent: ^px.Object, action: Action, spec: Button_Spec) {
	obj := px.object_add(parent, .Graphics)
	bounds := spec.bounds

	obj.x, obj.y = bounds.x, bounds.y
	button := &scene.buttons[action]

	button^ = {bounds, spec.primary, px.signal(obj.scope, Button_State.Idle)}
	px.draw(obj, button, draw_button)
	color: px.Color = 0x091e24 if spec.primary else INK
	text := label(
		scene.fonts,
		obj,
		spec.caption,
		{
			position = {bounds.width / 2, bounds.height / 2},
			size = 11 if bounds.height < 48 else 15,
			color = color,
			align = .Center,
		},
	)

	text.text.anchor.y = 0.5
}

draw_button :: proc(b: ^Button, g: ^px.Graphics) {
	secondary := [Button_State]px.Color {
		.Idle = PANEL,
		.Hover = 0x244957,
		.Pressed = 0x183b4b,
	}
	primary := [Button_State]px.Color {
		.Idle = MINT,
		.Hover = 0xbaf7e8,
		.Pressed = 0x69ceb8,
	}
	state := px.get(b.visual)

	px.round_rect(g, 0, 0, b.width, b.height, 9)
	px.fill(g, primary[state] if b.primary else secondary[state])
	px.stroke(g, MINT if b.primary else LINE, 1.25)
}
