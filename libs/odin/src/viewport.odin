package pixora

// Resize follows the host surface. Fit centers and clips a fixed design rectangle.
Viewport_Mode :: enum {
	Resize,
	Fit,
}

// Fit requires a positive, finite design size. Resize is the default.
Viewport_Options :: struct {
	mode: Viewport_Mode,
	design: [2]f64,
}

// A host sample in surface units. Safe bounds, when supplied, are relative to the surface.
Viewport_Measurement :: struct {
	size: [2]f64,
	pixel_ratio: f32,
	safe_bounds: Maybe(Rect),
}

// Orientation follows the surface, with square surfaces treated as landscape.
Orientation :: enum {
	Landscape,
	Portrait,
}

// Where logical content sits in a surface. Backends clip at the content rectangle in fit mode.
Viewport_Placement :: struct {
	size, offset: [2]f64,
	scale: f64,
}

// Measurements published together before scene transitions and updates.
Viewport :: struct {
	size: Signal([2]f64),
	scale: Signal(f64),
	orientation: Signal(Orientation),
	safe_area: Signal(Rect),
	placement: Viewport_Placement,
	pixel_ratio: f32,
	design: [2]f64,
	desired, applied: Viewport_Measurement,
}

// Computes centered fit placement, or identity placement for a fluid viewport.
viewport_placement :: proc(surface, design: [2]f64) -> Viewport_Placement {
	if design == {} { return {surface, {}, 1} }

	factor := min(surface.x / design.x, surface.y / design.y)
	size := design * factor

	return {size, (surface - size) / 2, factor}
}

// Stages the latest host measurement for publication at the start of the next app frame.
viewport_measure :: proc(view: ^Viewport, measurement: Viewport_Measurement) {
	view.desired = measurement
	view.desired.size.x = surface_extent(measurement.size.x)
	view.desired.size.y = surface_extent(measurement.size.y)

	if !(measurement.pixel_ratio > 0 && measurement.pixel_ratio <= max(f32)) {
		view.desired.pixel_ratio = 1
	}
}

@(private)
surface_extent :: proc(size: f64) -> f64 {
	return size if size > 0 && size <= max(f64) else 0
}

@(private)
viewport_valid :: proc(options: Viewport_Options) -> bool {
	design := options.design

	return options.mode == .Resize || (surface_extent(design.x) > 0 && surface_extent(design.y) > 0)
}

@(private)
viewport_init :: proc(view: ^Viewport, owner: Scope, options: Viewport_Options, initial: Viewport_Measurement) {
	view^ = {
		design = options.design if options.mode == .Fit else {},
		size = signal(owner, [2]f64{}),
		scale = signal(owner, f64(1)),
		orientation = signal(owner, Orientation.Landscape),
		safe_area = signal(owner, Rect{}),
	}

	viewport_measure(view, initial)
	viewport_apply(view)
}

@(private)
viewport_apply :: proc(view: ^Viewport) -> bool {
	next := view.desired

	if next == view.applied { return false }

	redraw := next.size != view.applied.size || next.pixel_ratio != view.applied.pixel_ratio
	placement := viewport_placement(next.size, view.design)
	logical := next.size if view.design == {} else view.design

	view.applied = next
	view.placement = placement
	view.pixel_ratio = next.pixel_ratio

	_ = batch()

	set(view.size, logical)
	set(view.orientation, .Landscape if next.size.x >= next.size.y else .Portrait)
	set(view.scale, placement.scale)
	set(view.safe_area, viewport_safe_area(placement, next.safe_bounds, Vec2(logical)))

	return redraw
}

@(private)
viewport_safe_area :: proc(placement: Viewport_Placement, safe: Maybe(Rect), logical: Vec2) -> Rect {
	bounds, supplied := safe.?

	if !supplied { return {{}, logical} }

	if placement.scale <= 0 || placement.size.x <= 0 || placement.size.y <= 0 { return {} }

	offset, scale := Vec2(placement.offset), f32(placement.scale)
	start := viewport_clamp((bounds.origin - offset) / scale, {}, logical)
	end := viewport_clamp((bounds.origin + bounds.size - offset) / scale, start, logical)

	return {start, end - start}
}

@(private)
viewport_clamp :: proc(value, low, high: Vec2) -> Vec2 {
	return {clamp(value.x, low.x, high.x), clamp(value.y, low.y, high.y)}
}

// Maps surface coordinates using the newest host measurement, including points in the letterbox.
viewport_pointer :: proc(view: ^Viewport, event: Pointer_Event) -> (Pointer_Event, bool) {
	placement := viewport_placement(view.desired.size, view.design)

	return pointer_in_placement(placement, event)
}

// Converts a surface sample into logical coordinates and records whether it lies in the visible placement.
pointer_in_placement :: proc(placement: Viewport_Placement, sample: Pointer_Event) -> (Pointer_Event, bool) {
	if placement.scale <= 0 || min(placement.size.x, placement.size.y) <= 0 { return sample, false }

	event := sample
	relative := event.position - placement.offset

	event.position = relative / placement.scale
	event.inside = relative.x >= 0 && relative.y >= 0 && relative.x < placement.size.x && relative.y < placement.size.y

	return event, true
}

// Maps a wheel sample using the same surface placement as pointer input.
wheel_in_placement :: proc(placement: Viewport_Placement, sample: Wheel_Event) -> (Wheel_Event, bool) {
	point, ok := pointer_in_placement(placement, {position = sample.position})

	if !ok { return sample, false }

	wheel := sample

	wheel.position, wheel.inside = point.position, point.inside

	if !wheel.pages { wheel.delta /= placement.scale }

	return wheel, true
}
