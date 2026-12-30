package desktop

import "core:math"
import sdl "vendor:sdl3"

import px "pixora:src"

@(private)
Window_Scale :: struct {
	points_per_coord: f64,
	pixel_ratio: f32,
}

@(private)
window_scale :: proc(density, display: f32) -> Window_Scale {
	valid_density := density if density > 0 else 1
	ratio := display if display > 0 else valid_density

	return {f64(valid_density) / f64(ratio), ratio}
}

@(private)
read_window_scale :: proc(window: ^sdl.Window) -> Window_Scale {
	return window_scale(sdl.GetWindowPixelDensity(window), sdl.GetWindowDisplayScale(window))
}

@(private)
rounded_size :: proc(size: [2]f64) -> [2]i32 {
	return {i32(math.round(size.x)), i32(math.round(size.y))}
}

@(private)
initial_size :: proc(points, available: [2]i32, scale: Window_Scale) -> [2]i32 {
	size := ([2]f64)(points) / scale.points_per_coord
	fit := min(1, f64(available.x) / size.x, f64(available.y) / size.y)

	fitted := rounded_size(size * fit)

	return {max(1, fitted.x), max(1, fitted.y)}
}

@(private)
size_initial_window :: proc(window: ^sdl.Window, requested: [2]i32) -> bool {
	display := sdl.GetDisplayForWindow(window)
	usable: sdl.Rect
	top, left, bottom, right: i32
	available := [2]i32{max(i32), max(i32)}

	if sdl.GetDisplayUsableBounds(display, &usable) {
		_ = sdl.GetWindowBordersSize(window, &top, &left, &bottom, &right)
		available = {usable.w - left - right, usable.h - top - bottom}
	}

	size := initial_size(requested, available, read_window_scale(window))

	if size == requested { return true }

	if !sdl.SetWindowSize(window, size.x, size.y) { return false }

	center := sdl.WINDOWPOS_CENTERED_DISPLAY(i32(display))

	_ = sdl.SetWindowPosition(window, center, center)

	return true
}

@(private)
safe_bounds :: proc(window: ^sdl.Window, scale: Window_Scale) -> Maybe(px.Rect) {
	safe: sdl.Rect

	if !sdl.GetWindowSafeArea(window, &safe) { return nil }

	return logical_bounds(safe, scale)
}

@(private)
logical_bounds :: proc(bounds: sdl.Rect, scale: Window_Scale) -> px.Rect {
	points := f32(scale.points_per_coord)

	return {{f32(bounds.x) * points, f32(bounds.y) * points}, {f32(bounds.w) * points, f32(bounds.h) * points}}
}

@(private)
window_measure_input :: proc(host: ^Host($D, $Payload), size: [2]i32, scale: Window_Scale) -> Maybe(px.Rect) {
	safe := safe_bounds(host.window, scale)

	when ODIN_PLATFORM_SUBTARGET == .Android {
		window_input_size(&host.input, size, scale, host.app.viewport.design, safe)

		return nil
	}

	window_input_size(&host.input, size, scale, host.app.viewport.design)

	return safe
}

@(private)
window_pixel_viewport :: proc(
	input: ^Window_Input,
	placement: px.Viewport_Placement,
	backing: [2]i32,
) -> px.App_Pixel_Viewport {
	if input.size == input.surface { return px.app_pixel_viewport(placement, backing) }

	if min(input.size.x, input.size.y) <= 0 { return {} }

	ratio := ([2]f64)(backing) / input.surface
	size := rounded_size(input.size * ratio)
	origin := rounded_size(input.origin * ratio)
	pixels := px.app_pixel_viewport(placement, size)

	pixels.offset += {origin.x, backing.y - origin.y - size.y}

	return pixels
}
