package harbor

import "base:runtime"
import "core:math"
import px "pixora:src"

Point :: [2]f64

RADII := [Kind]f64{.Lantern = 17, .Splitter = 20, .Ember = 18, .Shard = 10, .Spark = 7, .Pulse = 6}
POINTS := [Kind]int{.Lantern = 100, .Splitter = 150, .Ember = 200, .Shard = 50, .Spark = 0, .Pulse = 0}
SHIP_RADIUS :: 14
SHIP_SPEED :: 305

Body :: struct {
	scope: px.Scope,
	allocator: runtime.Allocator,
	kind: Kind,
	x, y: px.Signal(f64),
	origin: Point,
	fall, curve, age, radius: f64,
	drawing: ^px.Object,
}

Outcome :: enum {In_Progress, Game_Over, Victory}

Event_Kind :: enum {Spawn, Remove, Burst, Damage, Wave}

Event :: struct {
	kind: Event_Kind,
	body: ^Body,
	position: Point,
	hit: Kind,
	points, wave: int,
}

Flight_Input :: struct {
	axis: f64,
	fire: bool,
	target: Maybe(f64),
}

Game :: struct {
	scope: px.Scope,
	allocator: runtime.Allocator,
	threats, pulses: [dynamic]^Body,
	elapsed, cooldown, shield: f64,
	next_arrival: int,
	score, lives, wave: px.Signal(int),
	ship_x: px.Signal(f64),
	cleared: px.Signal(bool),
	outcome: px.Computed(Outcome),
	data: rawptr,
	listen: proc(data: rawptr, game: ^Game, event: Event),
}

game_init :: proc(game: ^Game, scope: px.Scope, data: rawptr = nil, listen: proc(rawptr, ^Game, Event) = nil) {
	game^ = {
		scope = scope,
		allocator = context.allocator,
		score = px.signal(scope, 0),
		lives = px.signal(scope, int(STARTING_LIVES)),
		wave = px.signal(scope, 0),
		ship_x = px.signal(scope, f64(WIDTH / 2)),
		cleared = px.signal(scope, false),
		listen = listen,
		data = data,
	}
	game.outcome = px.computed(scope, game, proc(g: ^Game) -> Outcome {
		if px.get(g.lives) == 0 {return .Game_Over}
		return .Victory if px.get(g.cleared) else .In_Progress
	})
	game.threats = make([dynamic]^Body, game.allocator)
	game.pulses = make([dynamic]^Body, game.allocator)
	px.on_destroy(scope, game, proc(g: ^Game) {
		delete(g.threats)
		delete(g.pulses)
	})
}

emit :: proc(g: ^Game, event: Event) {
	if g.listen != nil {g.listen(g.data, g, event)}
}

game_start :: proc(g: ^Game) {
	emit(g, {kind = .Wave, wave = 0})
}

circles_touch :: proc(dx, dy, reach: f64) -> bool {
	return dx * dx + dy * dy <= reach * reach
}

game_advance :: proc(g: ^Game, ms: f64, input: Flight_Input) {
	if ms <= 0 {return}
	if px.batch() {
		steps := int(math.ceil(ms / 8))
		for _ in 0 ..< steps {
			if px.get(g.outcome) != .In_Progress {break}
			game_step(g, ms / f64(steps) / 1000, input)
		}
	}
}

game_step :: proc(g: ^Game, dt: f64, input: Flight_Input) {
	x := px.get(g.ship_x)
	limit := SHIP_SPEED * dt
	distance := input.axis * SHIP_SPEED * dt
	if target, ok := input.target.?; ok {
		distance = clamp(target - x, -limit, limit)
	}
	px.set(g.ship_x, clamp(x + distance, 24, WIDTH - 24))
	g.cooldown -= dt
	g.shield -= dt

	if input.fire && g.cooldown <= 0 {
		g.cooldown = 0.18
		spawn(g, &g.pulses, .Pulse, {px.get(g.ship_x), SHIP_Y - 20}, -675)
	}

	advance_wave(g, dt)
	move_threats(g, dt)
	move_pulses(g, dt)
}

advance_wave :: proc(g: ^Game, dt: f64) {
	index := px.get(g.wave)
	wave := WAVES[index]
	g.elapsed += dt
	if g.next_arrival < len(wave.arrivals) && g.elapsed >= 1.12 + f64(g.next_arrival) * 1.1 {
		arrival := wave.arrivals[g.next_arrival]
		g.next_arrival += 1
		spawn(g, &g.threats, arrival.kind, {arrival.x, 112}, wave.speed, arrival.curve)
	}
	if g.next_arrival < len(wave.arrivals) || len(g.threats) > 0 {return}
	if index + 1 < len(WAVES) {
		g.elapsed = 0
		g.next_arrival = 0
		px.set(g.wave, index + 1)
		emit(g, {kind = .Wave, wave = index + 1})
	} else {
		px.set(g.cleared, true)
	}
}

move_threats :: proc(g: ^Game, dt: f64) {
	// The web simulation takes a snapshot here. Appended sparks move on the next substep.
	count := len(g.threats)
	index := 0
	for index < count {
		body := g.threats[index]
		previous := body.age
		body.age += dt
		y := px.get(body.y) + body.fall * dt
		x := body.origin.x + math.sin(body.age * 1.35) * body.curve
		px.set(body.y, y)
		px.set(body.x, x)
		breach := body.kind != .Spark && y >= BREACH_Y
		spark_hit := body.kind == .Spark && circles_touch(x - px.get(g.ship_x), y - SHIP_Y, body.radius + SHIP_RADIUS)
		if breach || spark_hit || (body.kind == .Spark && y > 632) {
			remove(g, &g.threats, index)
			count -= 1
			if breach || spark_hit {damage(g)}
			continue
		}
		if body.kind == .Ember && previous < 2 && body.age >= 2 {
			spawn(g, &g.threats, .Spark, {x, y + 19}, 143, (px.get(g.ship_x) - x) * 0.26)
		}
		index += 1
	}
}

move_pulses :: proc(g: ^Game, dt: f64) {
	index := 0
	for index < len(g.pulses) {
		pulse := g.pulses[index]
		y := px.get(pulse.y) + pulse.fall * dt
		px.set(pulse.y, y)
		if y < 108 {
			remove(g, &g.pulses, index)
			continue
		}

		hit_index := -1
		for body, i in g.threats {
			if circles_touch(px.get(pulse.x) - px.get(body.x), y - px.get(body.y), pulse.radius + body.radius) {
				hit_index = i
				break
			}
		}
		if hit_index >= 0 {
			remove(g, &g.pulses, index)
			hit(g, hit_index)
		} else {
			index += 1
		}
	}
}

hit :: proc(g: ^Game, index: int) {
	body := g.threats[index]
	kind, fall := body.kind, body.fall
	x, y := px.get(body.x), px.get(body.y)
	points := POINTS[kind]
	remove(g, &g.threats, index)
	px.set(g.score, px.get(g.score) + points)
	emit(g, {kind = .Burst, position = {x, y}, hit = kind, points = points})
	if kind == .Splitter {
		spawn(g, &g.threats, .Shard, {x - 14, y}, fall + 27, -18)
		spawn(g, &g.threats, .Shard, {x + 14, y}, fall + 27, 18)
	}
}

damage :: proc(g: ^Game) {
	if g.shield <= 0 && px.get(g.lives) > 0 {
		g.shield = 0.9
		px.set(g.lives, px.get(g.lives) - 1)
		emit(g, {kind = .Damage})
	}
}

spawn :: proc(g: ^Game, collection: ^[dynamic]^Body, kind: Kind, origin: Point, fall: f64, curve: f64 = 0) {
	scope := px.create_child(g.scope)
	body := new(Body, g.allocator)
	body^ = {
		scope = scope, allocator = g.allocator, kind = kind, origin = origin, fall = fall, curve = curve, radius = RADII[kind],
		x = px.signal(scope, origin.x), y = px.signal(scope, origin.y),
	}
	px.on_destroy(scope, body, proc(b: ^Body) {free(b, b.allocator)})
	append(collection, body)
	emit(g, {kind = .Spawn, body = body})
}

remove :: proc(g: ^Game, collection: ^[dynamic]^Body, index: int) {
	body := collection[index]
	ordered_remove(collection, index)
	emit(g, {kind = .Remove, body = body})
	px.dispose(body.scope)
}
