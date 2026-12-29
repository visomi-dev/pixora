package pixora

import "core:math"

// A circle in object-local units used for interaction independently of the painted geometry.
Hit_Circle :: struct {
	center: Vec2,
	radius: f32,
}

// Appearance of a virtual button. Zero size uses 50 units. Text borrows an explicit font.
Virtual_Button_Options :: struct {
	size: f32,
	color: Maybe(Color),
	label: string,
	font: ^Font,
}

@(private)
Button_Mark :: enum {
	Dot,
	Triangle,
	Square,
	Diamond,
}

// A caller-owned button with scope-owned drawing and held state. Keep it at a stable address.
Virtual_Button :: struct {
	root: ^Object,
	pressed: Signal(bool),
	style: Signal(Virtual_Button_Options),
	mark: Button_Mark,
	label: ^Object,
	box: Layout_Box,
	allocation: Maybe(Vec2),
}

@(private)
DEFAULT_BUTTON_COLOR :: 0xb14e55

@(private)
virtual_button_allocate :: proc(data: rawptr, size: Maybe(Vec2)) {
	button := cast(^Virtual_Button)data

	if button.allocation == size { return }

	button.allocation = size
	redraw(button.root)
}

@(private)
virtual_pad :: proc(g: ^Graphics, center: Vec2, radius: f32, color: Color) {
	circle(g, center.x, center.y, radius)
	fill(g, color, 0.85)
	stroke(g, 0x8894a6, 2)
}

// Adds a round button. Its object owns its subscriptions and drawing resources.
virtual_button_create :: proc(button: ^Virtual_Button, parent: ^Object, options: Virtual_Button_Options = {}) {
	root := object_add(parent, .Graphics)

	button^ = {
		root = root,
		pressed = signal(root.scope, false),
		style = signal(root.scope, options),
		label = object_add(root, .Text),
	}
	button.box = {
		data = button,
		apply = virtual_button_allocate,
	}
	root.layout_box = &button.box
	draw(root, button, virtual_button_draw)

	for notice in ([]Pointer_Notice{.Start, .End, .Cancel}) {
		pointer_on(root, notice, root.scope, button, virtual_button_contact)
	}
}

// Updates dimensions and styling while preserving any contacts holding the button.
virtual_button_style :: proc(button: ^Virtual_Button, options: Virtual_Button_Options) {
	set(button.style, options)
}

@(private)
virtual_button_contact :: proc(button: ^Virtual_Button, _: Pointer_Sample) -> string {
	if !disposed(button.root.scope) { set(button.pressed, pointer_pressed(button.root)) }

	return ""
}

@(private)
virtual_button_draw :: proc(button: ^Virtual_Button, g: ^Graphics) {
	style := get(button.style)
	held := get(button.pressed)
	preferred := virtual_size(style.size, 50)

	if button.box.size.x != preferred {
		button.box.size = {preferred, preferred}
		layout_object_changed(button.root)
	}

	allocated := button.allocation.? or_else button.box.size
	size := min(allocated.x, allocated.y)
	center := allocated / 2
	color := style.color.? or_else DEFAULT_BUTTON_COLOR
	mark_color := color if held else Color(0xffffff)
	label := button.label

	button.root.hit_circle = Hit_Circle{center, size / 2}
	label.x, label.y = center.x, center.y
	label.visible = style.label != "" && style.font != nil
	label.text = {
		value = style.label,
		font = style.font,
		anchor = {0.5, 0.5},
		size = max(1, size * 0.22),
		align = .Center,
		color = mark_color,
	}

	virtual_pad(g, center, size / 2, 0xffffff if held else color)

	if !label.visible { virtual_button_mark(g, center, size * 0.18, button.mark, mark_color) }
}

@(private)
virtual_button_mark :: proc(g: ^Graphics, center: Vec2, radius: f32, mark: Button_Mark, color: Color) {
	points: [4]Vec2
	count := 4

	switch mark {
	case .Dot:
		circle(g, center.x, center.y, radius)
		fill(g, color)

		return
	case .Triangle:
		points = {{0, -1}, {1, 0.8}, {-1, 0.8}, {}}
		count = 3
	case .Square:
		points = {{-0.8, -0.8}, {0.8, -0.8}, {0.8, 0.8}, {-0.8, 0.8}}
	case .Diamond:
		points = {{0, -1}, {1, 0}, {0, 1}, {-1, 0}}
	}

	for &point in points[:count] { point = center + point * radius }

	poly(g, points[:count])
	fill(g, color)
}

@(private)
virtual_size :: proc(value, fallback: f32) -> f32 {
	return value if value > 0 && value <= max(f32) else fallback
}

// Axes and angle are zero inside the dead zone. Magnitude includes travel within the dead zone.
Joystick_Direction :: struct {
	axes: Vec2,
	angle, magnitude: f32,
}

// A caller-owned joystick. Hold the struct at a stable address until its object is destroyed.
Virtual_Joystick :: struct {
	root, knob: ^Object,
	direction: Joystick_Direction,
	owner: Maybe(i32),
	size: f32,
	box: Layout_Box,
	allocation: Maybe(Vec2),
}

// Adds an 80-unit joystick by default. Travel is 30% of its diameter.
virtual_joystick_create :: proc(stick: ^Virtual_Joystick, parent: ^Object, size: f32 = 80) {
	root := object_add(parent, .Graphics)

	stick^ = {
		root = root,
		knob = object_add(root, .Graphics),
		size = virtual_size(size, 80),
	}
	stick.box = {
		size = {stick.size, stick.size},
		data = stick,
		apply = virtual_joystick_allocate,
	}
	root.layout_box = &stick.box
	draw(root, stick, virtual_joystick_base)
	draw(stick.knob, stick, virtual_joystick_knob)
	joystick_place_knob(stick)

	for notice in ([]Pointer_Notice{.Start, .Move, .End, .Cancel}) {
		pointer_on(root, notice, root.scope, stick, virtual_joystick_contact)
	}
}

// Resizes the retained pad and knob while keeping the current normalized direction.
virtual_joystick_resize :: proc(stick: ^Virtual_Joystick, diameter: f32) {
	size := virtual_size(diameter, 80)

	if stick.box.size.x == size { return }

	stick.box.size = {size, size}
	layout_object_changed(stick.root)
	virtual_joystick_apply(stick)
}

@(private)
virtual_joystick_allocate :: proc(data: rawptr, size: Maybe(Vec2)) {
	stick := cast(^Virtual_Joystick)data

	if stick.allocation == size { return }

	stick.allocation = size
	virtual_joystick_apply(stick)
}

@(private)
virtual_joystick_apply :: proc(stick: ^Virtual_Joystick) {
	area := stick.allocation.? or_else stick.box.size

	stick.size = min(area.x, area.y)
	redraw(stick.root)
	redraw(stick.knob)
	joystick_place_knob(stick)
}

@(private)
virtual_joystick_base :: proc(stick: ^Virtual_Joystick, g: ^Graphics) {
	radius := stick.size / 2
	center := (stick.allocation.? or_else stick.box.size) / 2

	stick.root.hit_circle = Hit_Circle{center, radius}
	virtual_pad(g, center, radius, 0x303e54)
}

@(private)
virtual_joystick_knob :: proc(stick: ^Virtual_Joystick, g: ^Graphics) {
	virtual_pad(g, {}, stick.size * 0.2, 0xa4d5ff)
}

@(private)
virtual_joystick_contact :: proc(stick: ^Virtual_Joystick, sample: Pointer_Sample) -> string {
	if sample.phase == .Start && stick.owner == nil { stick.owner = sample.id }

	if stick.owner != sample.id { return "" }

	if sample.phase == .End || sample.phase == .Cancel {
		stick.owner = nil
		stick.direction = {}
	} else {
		stick.direction = joystick_direction(
			sample.local - (stick.allocation.? or_else stick.box.size) / 2,
			stick.size * 0.3,
		)
	}

	if !disposed(stick.root.scope) { joystick_place_knob(stick) }

	return ""
}

@(private)
joystick_direction :: proc(offset: Vec2, radius: f32) -> Joystick_Direction {
	if radius <= 0 { return {} }

	length := math.sqrt(offset.x * offset.x + offset.y * offset.y)
	magnitude := min(1, length / radius)

	if magnitude <= 0.3 { return {magnitude = magnitude} }

	return {offset / length * magnitude, math.atan2(offset.y, offset.x), magnitude}
}

@(private)
joystick_place_knob :: proc(stick: ^Virtual_Joystick) {
	pos := (stick.allocation.? or_else stick.box.size) / 2 + stick.direction.axes * stick.size * 0.3
	knob := stick.knob

	if pos == (Vec2{knob.x, knob.y}) { return }

	knob.x, knob.y = pos.x, pos.y
	object_redraw(knob)
}
