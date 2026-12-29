package pixora

import "base:runtime"
import "core:math"

Graphics :: struct {
	vertices: [dynamic]Vertex,
	indices: [dynamic]u32,
	points: [dynamic]Vec2,
	paths: [dynamic]Path,
	polygon: [dynamic]int,
	styled: bool,
	allocator: runtime.Allocator,
	data: rawptr,
	callback: proc(rawptr, ^Graphics),
	effect: Effect,
}

Path :: struct {
	start, count: int,
	closed: bool,
}

@(private)
ensure_graphics :: proc(g: ^Graphics) {
	if g.points.allocator.procedure != nil {return}
	if g.allocator.procedure == nil {g.allocator = context.allocator}
	g.vertices = make([dynamic]Vertex, g.allocator)
	g.indices = make([dynamic]u32, g.allocator)
	g.points = make([dynamic]Vec2, g.allocator)
	g.paths = make([dynamic]Path, g.allocator)
	g.polygon = make([dynamic]int, g.allocator)
}

@(private)
begin_path :: proc(g: ^Graphics, closed: bool) {
	ensure_graphics(g)
	if g.styled {
		clear(&g.paths)
		clear(&g.points)
		g.styled = false
	}
	append(&g.paths, Path{start = len(g.points), closed = closed})
}

@(private)
add_point :: proc(g: ^Graphics, p: Vec2) {
	append(&g.points, p)
	g.paths[len(g.paths) - 1].count += 1
}

rect :: proc(g: ^Graphics, x, y, width, height: f32) {
	poly(g, {{x, y}, {x + width, y}, {x + width, y + height}, {x, y + height}})
}

Gradient_Stop :: struct {
	offset: f32,
	color: Color,
	alpha: f32,
}

// Draw a rectangle with strictly increasing stops spanning 0 (top) to 1 (bottom).
vertical_gradient_rect :: proc(g: ^Graphics, x, y, width, height: f32, stops: []Gradient_Stop) {
	assert(len(stops) >= 2 && stops[0].offset == 0 && stops[len(stops) - 1].offset == 1)
	ensure_graphics(g)
	base := u32(len(g.vertices))
	for stop, i in stops {
		row := y + height * stop.offset
		color := vertex_color(stop.color, stop.alpha)
		append(&g.vertices, Vertex{position = {x, row}, color = color},
			Vertex{position = {x + width, row}, color = color})
		if i > 0 {
			assert(stop.offset > stops[i - 1].offset)
			a := base + u32(2 * (i - 1))
			append(&g.indices, a, a + 1, a + 3, a, a + 3, a + 2)
		}
	}
}

round_rect :: proc(g: ^Graphics, x, y, width, height, radius: f32) {
	r := clamp(radius, 0, min(width, height) / 2)
	if r == 0 {
		rect(g, x, y, width, height)
		return
	}
	begin_path(g, true)
	centers := [?]Vec2{{x + width - r, y + r}, {x + width - r, y + height - r}, {x + r, y + height - r}, {x + r, y + r}}
	for center, corner in centers {
		for side in 0 ..= 6 {
			angle := (f32(corner - 1) + f32(side) / 6) * math.PI / 2
			point := center + Vec2{math.cos(angle), math.sin(angle)} * r
			if len(g.points) == g.paths[len(g.paths) - 1].start || length(point - g.points[len(g.points) - 1]) > 0.0001 {
				add_point(g, point)
			}
		}
	}
	path := &g.paths[len(g.paths) - 1]
	if length(g.points[path.start] - g.points[len(g.points) - 1]) < 0.0001 {
		pop(&g.points)
		path.count -= 1
	}
}

circle :: proc(g: ^Graphics, x, y, radius: f32) {
	if radius <= 0 {return}
	begin_path(g, true)
	segments := clamp(int(math.ceil(math.sqrt(radius) * 8)), 16, 96)
	for i in 0 ..< segments {
		angle := 2 * math.PI * f32(i) / f32(segments)
		add_point(g, Vec2{x, y} + Vec2{math.cos(angle), math.sin(angle)} * radius)
	}
}

poly :: proc(g: ^Graphics, points: []Vec2) {
	begin_path(g, true)
	for point in points {add_point(g, point)}
}

move_to :: proc(g: ^Graphics, x, y: f32) {
	begin_path(g, false)
	add_point(g, {x, y})
}

line_to :: proc(g: ^Graphics, x, y: f32) {
	if g.styled || len(g.paths) == 0 {move_to(g, 0, 0)}
	if g.points[len(g.points) - 1] != (Vec2{x, y}) {add_point(g, {x, y})}
}

@(private)
length :: proc(v: Vec2) -> f32 {
	return math.sqrt(v.x * v.x + v.y * v.y)
}

@(private)
cross :: proc(a, b: Vec2) -> f32 {
	return a.x * b.y - a.y * b.x
}

fill :: proc(g: ^Graphics, color: Color, alpha: f32 = 1) {
	g.styled = true
	for path in g.paths {
		points := g.points[path.start : path.start + path.count]
		count := len(points)
		if count < 3 {continue}
		base := u32(len(g.vertices))
		rgba := vertex_color(color, alpha)
		clear(&g.polygon)
		area: f32
		for p, i in points {
			area += cross(p, points[(i + 1) % count])
			append(&g.vertices, Vertex{position = p, color = rgba})
			append(&g.polygon, i)
		}
		if area == 0 {continue}
		direction: f32 = 1 if area > 0 else -1
		// Clip ears so the ship's concave outline fills without crossing its edges.
		for len(g.polygon) > 2 {
			clipped := false
			n := len(g.polygon)
			for b, i in g.polygon {
				a, c := g.polygon[(i + n - 1) % n], g.polygon[(i + 1) % n]
				ab, bc, ca := points[b] - points[a], points[c] - points[b], points[a] - points[c]
				turn := direction * cross(ab, bc)
				if turn < 0 {continue}
				inside := false
				if turn > 0 {
					for p in g.polygon {
						if p == a || p == b || p == c {continue}
						point := points[p]
						if direction * cross(ab, point - points[a]) >= 0 &&
						   direction * cross(bc, point - points[b]) >= 0 &&
						   direction * cross(ca, point - points[c]) >= 0 {
							inside = true
							break
						}
					}
				}
				if inside {continue}
				if turn > 0 {append(&g.indices, base + u32(a), base + u32(b), base + u32(c))}
				ordered_remove(&g.polygon, i)
				clipped = true
				break
			}
			if !clipped {break}
		}
	}
}

@(private)
normal :: proc(v: Vec2) -> Vec2 {
	d := length(v)
	return Vec2{-v.y, v.x} / d if d > 0 else {}
}

stroke :: proc(g: ^Graphics, color: Color, width: f32 = 1, alpha: f32 = 1) {
	g.styled = true
	if width <= 0 {return}
	rgba := vertex_color(color, alpha)
	for path in g.paths {
		points := g.points[path.start : path.start + path.count]
		n := len(points)
		if n < 2 {continue}
		base := u32(len(g.vertices))
		for p, i in points {
			incoming := normal(p - points[(i + n - 1) % n])
			outgoing := normal(points[(i + 1) % n] - p)
			if !path.closed && i == 0 {incoming = outgoing}
			if !path.closed && i == n - 1 {outgoing = incoming}
			join := incoming + outgoing
			denominator := join.x * outgoing.x + join.y * outgoing.y
			offset := join * (width / 2 / denominator) if denominator > 0.2 else outgoing * (width / 2)
			append(&g.vertices, Vertex{position = p + offset, color = rgba}, Vertex{position = p - offset, color = rgba})
		}
		for i in 0 ..< (n if path.closed else n - 1) {
			a := base + u32(i * 2)
			b := base + u32((i + 1) % n * 2)
			append(&g.indices, a, a + 1, b, b, a + 1, b + 1)
		}
	}
}
