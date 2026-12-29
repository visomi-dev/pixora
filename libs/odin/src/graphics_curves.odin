package pixora

import "core:math"

// Adds a closed path with independent horizontal and vertical radii.
ellipse :: proc(g: ^Graphics, center, radii: Vec2) {
	if !(radii.x > 0 && radii.y > 0 && max(radii.x, radii.y) <= max(f32)) { return }

	begin_path(g, true)
	segments := (curve_segments(max(radii.x, radii.y)) + 3) / 4 * 4

	for i in 0 ..< segments {
		add_point(g, center + circle_point(math.TAU * f32(i) / f32(segments)) * radii)
	}
}

// Describes one circular arc. Angles are radians, increasing clockwise in drawing coordinates.
Arc :: struct {
	center: Vec2,
	radius, start, end: f32,
	counterclockwise: bool,
}

// Adds an arc to the current open path, connecting its starting point if needed.
arc :: proc(g: ^Graphics, a: Arc) {
	if !(a.radius > 0 && a.radius <= max(f32)) { return }

	sweep := arc_sweep(a)

	if sweep == 0 { return }

	start := a.center + circle_point(a.start) * a.radius

	if open_path(g) {
		line_to(g, start.x, start.y)
	} else {
		move_to(g, start.x, start.y)
	}

	steps := max(1, int(math.ceil(f32(curve_segments(a.radius)) * abs(sweep) / math.TAU)))

	for i in 1 ..= steps {
		point := a.center + circle_point(a.start + sweep * f32(i) / f32(steps)) * a.radius

		line_to(g, point.x, point.y)
	}
}

@(private)
arc_sweep :: proc(a: Arc) -> f32 {
	direction: f32 = -1 if a.counterclockwise else 1
	span := (a.end - a.start) * direction

	if !(abs(span) <= max(f32)) { return 0 }

	if span >= math.TAU { return direction * math.TAU }

	span = math.mod(span, math.TAU)

	return direction * (span + math.TAU if span < 0 else span)
}

// Adds a quadratic Bezier segment from the current point, or from zero on an empty path.
quadratic_to :: proc(g: ^Graphics, control, end: Vec2) {
	start := curve_start(g)

	bezier_to(g, start + (control - start) * (2.0 / 3), end + (control - end) * (2.0 / 3), end)
}

// Adds a cubic Bezier segment from the current point, or from zero on an empty path.
bezier_to :: proc(g: ^Graphics, control1, control2, end: Vec2) {
	start := curve_start(g)
	distance := length(start - control1) + length(control1 - control2) + length(control2 - end)

	if !(distance <= max(f32)) { return }

	steps := curve_segments(distance)

	for i in 1 ..< steps {
		t := f32(i) / f32(steps)
		u := 1 - t
		point := start * (u * u * u) + control1 * (3 * u * u * t) + control2 * (3 * u * t * t) + end * (t * t * t)

		line_to(g, point.x, point.y)
	}
	line_to(g, end.x, end.y)
}

// Connects the end of the active path back to its beginning when stroked.
close_path :: proc(g: ^Graphics) {
	if !open_path(g) { return }

	path := &g.paths[len(g.paths) - 1]

	if path.count > 1 && length(g.points[path.start] - g.points[len(g.points) - 1]) <= 0.0001 {
		pop(&g.points)
		path.count -= 1
	}

	path.closed = true
}

@(private)
curve_start :: proc(g: ^Graphics) -> Vec2 {
	if !open_path(g) { move_to(g, 0, 0) }

	return g.points[len(g.points) - 1]
}

@(private)
open_path :: proc(g: ^Graphics) -> bool {
	return !g.styled && len(g.paths) > 0 && !g.paths[len(g.paths) - 1].closed
}

@(private)
circle_point :: proc(angle: f32) -> Vec2 {
	return {math.cos(angle), math.sin(angle)}
}

@(private)
curve_segments :: proc(length: f32) -> int {
	return int(clamp(math.ceil(math.sqrt(length) * 8), 16, 96))
}
