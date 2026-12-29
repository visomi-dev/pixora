package pixora

// Describes an axis-aligned rectangle in the coordinate space of its consumer.
Rect :: struct {
	origin, size: Vec2,
}

// The default inherits the nearest explicit mode, with Normal at the root.
Blend_Mode :: enum u8 {
	Inherit,
	Normal,
	Add,
	Multiply,
	Screen,
}

// Multiplies a composed layer's opacity by a factor from zero to one.
Alpha_Filter :: distinct f32

// Four RGBA rows with an offset in the fifth column. Applied to straight color before premultiplication.
Color_Matrix :: [4][5]f32

// Blurs a composed layer horizontally and vertically with a five-tap Gaussian.
// Strength is the distance between taps, in frame coordinates.
Blur_Filter :: distinct f32

// One operation in a borrowed, ordered list on an Object.
Filter :: union {
	Alpha_Filter,
	Color_Matrix,
	Blur_Filter,
}

// A rectangle in target-local coordinates or a Graphics object in scene coordinates.
Mask :: union {
	Rect,
	^Object,
}

// Sets or clears a subtree mask. A Graphics source is hidden while referenced and clears its users on destruction.
// Returns false for a non-Graphics or self-referencing source.
object_set_mask :: proc(obj: ^Object, mask: Mask) -> bool {
	if source, ok := mask.(^Object); ok {
		if source == nil || source == obj || source.kind != .Graphics { return false }
	}

	if obj.mask == mask { return true }

	unlink_mask_user(obj)
	obj.mask = mask

	if source, ok := mask.(^Object); ok {
		obj.next_mask_user = source.first_mask_user

		if obj.next_mask_user != nil { obj.next_mask_user.previous_mask_user = obj }

		source.first_mask_user = obj
		object_redraw(source)
	}

	object_redraw(obj)

	return true
}

@(private)
unlink_mask_user :: proc(obj: ^Object) {
	source, ok := obj.mask.(^Object)

	if !ok { return }

	if obj.previous_mask_user == nil {
		source.first_mask_user = obj.next_mask_user
	} else {
		obj.previous_mask_user.next_mask_user = obj.next_mask_user
	}

	if obj.next_mask_user != nil { obj.next_mask_user.previous_mask_user = obj.previous_mask_user }

	obj.previous_mask_user, obj.next_mask_user = nil, nil
	object_redraw(source)
}

@(private)
mask_visible :: proc(obj: ^Object) -> bool {
	for node := obj; node != nil; node = node.parent {
		if !node.visible { return false }
	}

	return true
}
