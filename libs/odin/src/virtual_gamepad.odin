package pixora

import "base:runtime"

// A named button in display order. Names and captions are borrowed until the next configuration.
Gamepad_Button :: struct {
	name, label: string,
	color: Maybe(Color),
}

// Shared dimensions and caption font for the gamepad.
Virtual_Gamepad_Options :: struct {
	joystick_size, button_size: f32,
	font: ^Font,
}

// A movable root with a joystick and ordered named buttons. Keep caller-owned storage stable.
Virtual_Gamepad :: struct {
	root: ^Object,
	joystick: Virtual_Joystick,
	buttons, previous: [dynamic]^Gamepad_Control,
	configuring: bool,
	box: Layout_Box,
	allocation: Maybe(Vec2),
}

@(private)
Gamepad_Control :: struct {
	name: string,
	allocator: runtime.Allocator,
	button: Virtual_Button,
}

@(private)
DEFAULT_GAMEPAD_BUTTONS :: [4]Gamepad_Button{{name = "fire"}, {name = "jump"}, {name = "action1"}, {name = "action2"}}

// Creates a pad with fire, jump, action1 and action2.
virtual_gamepad_create :: proc(pad: ^Virtual_Gamepad, parent: ^Object, options: Virtual_Gamepad_Options = {}) {
	root := object_add(parent)

	pad^ = {
		root = root,
	}
	pad.box = {
		data = pad,
		apply = virtual_gamepad_allocate,
	}
	root.layout_box = &pad.box
	pad.buttons.allocator = root.allocator
	pad.previous.allocator = root.allocator
	virtual_joystick_create(&pad.joystick, root, options.joystick_size)
	on_destroy(root.scope, pad, virtual_gamepad_release)

	defaults := DEFAULT_GAMEPAD_BUTTONS

	virtual_gamepad_configure(pad, defaults[:], options)
}

// Replaces the button layout. A duplicate or empty name leaves the old layout intact.
virtual_gamepad_configure :: proc(
	pad: ^Virtual_Gamepad,
	buttons: []Gamepad_Button,
	options: Virtual_Gamepad_Options = {},
) -> bool {
	if pad.root == nil || pad.configuring || !gamepad_unique(buttons) { return false }

	owner := pad.root.scope

	pad.configuring = true
	defer {
		if !disposed(owner) { pad.configuring = false }
	}

	virtual_joystick_resize(&pad.joystick, options.joystick_size)
	pad.buttons, pad.previous = pad.previous, pad.buttons

	for config, i in buttons {
		control := gamepad_control(pad, config, options)

		gamepad_place(pad, control, i, virtual_size(options.button_size, 50))
		append(&pad.buttons, control)
	}

	for control in pad.previous {
		if control != nil {
			destroy(control.button.root)

			if disposed(owner) { return false }
		}
	}
	clear(&pad.previous)
	size := object_local_bounds(pad.root).size

	if pad.box.size != size {
		pad.box.size = size
		layout_object_changed(pad.root)
		virtual_gamepad_allocate(pad, pad.allocation)
	}

	return true
}

// Releases the pad and its controls. Repeating the call is safe.
virtual_gamepad_destroy :: proc(pad: ^Virtual_Gamepad) {
	if pad.root != nil { destroy(pad.root) }
}

// True while at least one pointer holds the named button.
virtual_gamepad_pressed :: proc(pad: ^Virtual_Gamepad, name: string) -> bool {
	for control in pad.buttons {
		if control.name == name { return peek(control.button.pressed) }
	}

	return false
}

@(private)
gamepad_unique :: proc(buttons: []Gamepad_Button) -> bool {
	for button, i in buttons {
		if button.name == "" { return false }

		for earlier in buttons[:i] {
			if earlier.name == button.name { return false }
		}
	}

	return true
}

@(private)
gamepad_control :: proc(
	pad: ^Virtual_Gamepad,
	config: Gamepad_Button,
	options: Virtual_Gamepad_Options,
) -> ^Gamepad_Control {
	color, mark := gamepad_appearance(config.name)
	style := Virtual_Button_Options{options.button_size, config.color.? or_else color, config.label, options.font}

	for &control in pad.previous {
		if control != nil && control.name == config.name {
			retained := control

			control = nil
			retained.name = config.name
			virtual_button_style(&retained.button, style)

			return retained
		}
	}

	control := new(Gamepad_Control, pad.root.allocator)

	control.name = config.name
	control.allocator = pad.root.allocator
	virtual_button_create(&control.button, pad.root, style)
	on_destroy(control.button.root.scope, control, proc(control: ^Gamepad_Control) {
		free(control, control.allocator)
	})
	control.button.mark = mark
	redraw(control.button.root)

	return control
}

@(private)
gamepad_place :: proc(pad: ^Virtual_Gamepad, control: ^Gamepad_Control, index: int, size: f32) {
	root := control.button.root
	x, y := pad.joystick.size + 12 + f32(index % 2) * size * 1.15, f32(index / 2) * size * 1.15

	if root.x != x || root.y != y {
		root.x, root.y = x, y
		object_redraw(root)
	}

	object_move_before(root, nil)
}

@(private)
gamepad_appearance :: proc(name: string) -> (Color, Button_Mark) {
	switch name {
	case "jump":
		return 0x3f876b, .Triangle
	case "action1":
		return 0x4c6da1, .Square
	case "action2":
		return 0x8865a3, .Diamond
	}

	return DEFAULT_BUTTON_COLOR, .Dot
}

@(private)
virtual_gamepad_release :: proc(pad: ^Virtual_Gamepad) {
	delete(pad.buttons)
	delete(pad.previous)
	pad^ = {}
}

@(private)
virtual_gamepad_allocate :: proc(data: rawptr, allocation: Maybe(Vec2)) {
	pad := cast(^Virtual_Gamepad)data
	size := pad.box.size
	scale: f32 = 1

	if area, given := allocation.?; given && min(size.x, size.y) > 0 {
		scale = min(area.x / size.x, area.y / size.y)
	}

	pad.allocation = allocation

	if pad.root.layout_scale == scale { return }

	pad.root.layout_scale = scale
	object_redraw(pad.root)
}
