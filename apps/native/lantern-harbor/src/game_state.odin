package harbor

import "core:math"

import px "pixora:src"

Point :: [2]f64

radii := [Kind]f64 {
	.Lantern = 17,
	.Splitter = 20,
	.Ember = 18,
	.Shard = 10,
	.Spark = 7,
	.Pulse = 6,
}
points := [Kind]int {
	.Lantern = 100,
	.Splitter = 150,
	.Ember = 200,
	.Shard = 50,
	.Spark = 0,
	.Pulse = 0,
}
SHIP_RADIUS :: 14
SHIP_SPEED :: 305

Body :: struct {
	kind: Kind,
	x, y: f64,
	origin: Point,
	fall, curve, age, radius: f64,
	draw_order: int,
}

Outcome :: enum {
	In_Progress,
	Game_Over,
	Victory,
}

Event_Kind :: enum {
	Spawn,
	Remove,
	Burst,
	Damage,
	Wave,
}

Event :: struct {
	kind: Event_Kind,
	body_kind: Kind,
	position: Point,
	hit: Kind,
	points, wave: int,
}

Flight_Input :: struct {
	axis: f64,
	fire: bool,
	target: Maybe(f64),
}

Game_Store :: struct {
	score, lives, wave: px.Signal(int),
	cleared: px.Signal(bool),
	outcome: px.Computed(Outcome),
}

Game :: struct {
	store: Game_Store,
	threats, pulses: [dynamic]Body,
	elapsed, cooldown, shield: f64,
	next_arrival: int,
	ship_x: f64,
	next_draw_order: int,
	data: rawptr,
	listen: proc(data: rawptr, game: ^Game, event: Event),
}

game_init :: proc(
	game: ^Game,
	scope: px.Scope,
	data: rawptr = nil,
	listen: proc(_: rawptr, _: ^Game, _: Event) = nil,
) {
	game^ = {
		ship_x = f64(WIDTH / 2),
		listen = listen,
		data = data,
	}
	game.store = {
		score = px.signal(scope, 0),
		lives = px.signal(scope, int(STARTING_LIVES)),
		wave = px.signal(scope, 0),
		cleared = px.signal(scope, false),
	}
	game.store.outcome = px.computed(scope, &game.store, proc(store: ^Game_Store) -> Outcome {
		if px.get(store.lives) == 0 { return .Game_Over }

		return .Victory if px.get(store.cleared) else .In_Progress
	})
	game.threats = make([dynamic]Body, context.allocator)
	game.pulses = make([dynamic]Body, context.allocator)
	px.on_destroy(scope, game, proc(g: ^Game) {
		delete(g.threats)
		delete(g.pulses)
	})
}

emit :: proc(g: ^Game, event: Event) {
	if g.listen != nil { g.listen(g.data, g, event) }
}

game_start :: proc(g: ^Game) {
	emit(g, {kind = .Wave, wave = 0})
}

circles_touch :: proc(dx, dy, reach: f64) -> bool {
	return dx * dx + dy * dy <= reach * reach
}

game_advance :: proc(g: ^Game, ms: f64, input: Flight_Input) {
	if ms <= 0 { return }

	_ = px.batch()
	steps := int(math.ceil(ms / 8))

	for _ in 0 ..< steps {
		if px.get(g.store.outcome) != .In_Progress { break }

		game_step(g, ms / f64(steps) / 1000, input)
	}
}

game_step :: proc(g: ^Game, dt: f64, input: Flight_Input) {
	x := g.ship_x
	limit := SHIP_SPEED * dt
	distance := input.axis * SHIP_SPEED * dt

	if target, ok := input.target.?; ok {
		distance = clamp(target - x, -limit, limit)
	}

	g.ship_x = clamp(x + distance, 24, WIDTH - 24)
	g.cooldown -= dt
	g.shield -= dt

	if input.fire && g.cooldown <= 0 {
		g.cooldown = 0.18
		spawn(g, &g.pulses, {kind = .Pulse, origin = {g.ship_x, SHIP_Y - 20}, fall = -675})
	}

	advance_wave(g, dt)
	move_threats(g, dt)
	move_pulses(g, dt)
}

advance_wave :: proc(g: ^Game, dt: f64) {
	index := px.get(g.store.wave)
	wave := waves[index]

	g.elapsed += dt

	if g.next_arrival < len(wave.arrivals) && g.elapsed >= 1.12 + f64(g.next_arrival) * 1.1 {
		arrival := wave.arrivals[g.next_arrival]

		g.next_arrival += 1
		spawn(g, &g.threats, {arrival.kind, {arrival.x, 112}, wave.speed, arrival.curve})
	}

	if g.next_arrival < len(wave.arrivals) || len(g.threats) > 0 { return }

	if index + 1 < len(waves) {
		g.elapsed = 0
		g.next_arrival = 0
		px.set(g.store.wave, index + 1)
		emit(g, {kind = .Wave, wave = index + 1})
	} else {
		px.set(g.store.cleared, true)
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
		y := body.y + body.fall * dt
		x := body.origin.x + math.sin(body.age * 1.35) * body.curve

		body.x, body.y = x, y
		g.threats[index] = body
		breach := body.kind != .Spark && y >= BREACH_Y
		spark_hit := body.kind == .Spark && circles_touch(x - g.ship_x, y - SHIP_Y, body.radius + SHIP_RADIUS)

		if breach || spark_hit || (body.kind == .Spark && y > 632) {
			remove(g, &g.threats, index)
			count -= 1

			if breach || spark_hit { damage(g) }

			continue
		}

		if body.kind == .Ember && previous < 2 && body.age >= 2 {
			spawn(g, &g.threats, {.Spark, {x, y + 19}, 143, (g.ship_x - x) * 0.26})
		}

		index += 1
	}
}

move_pulses :: proc(g: ^Game, dt: f64) {
	index := 0

	for index < len(g.pulses) {
		pulse := g.pulses[index]
		y := pulse.y + pulse.fall * dt

		g.pulses[index].y = y

		if y < 108 {
			remove(g, &g.pulses, index)
			continue
		}

		hit_index := -1

		for body, i in g.threats {
			if circles_touch(pulse.x - body.x, y - body.y, pulse.radius + body.radius) {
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
	x, y := body.x, body.y
	points := points[kind]

	remove(g, &g.threats, index)
	px.set(g.store.score, px.get(g.store.score) + points)
	emit(g, {kind = .Burst, position = {x, y}, hit = kind, points = points})

	if kind != .Splitter { return }

	spawn(g, &g.threats, {.Shard, {x - 14, y}, fall + 27, -18})
	spawn(g, &g.threats, {.Shard, {x + 14, y}, fall + 27, 18})
}

damage :: proc(g: ^Game) {
	vulnerable := g.shield <= 0 && px.get(g.store.lives) > 0

	if !vulnerable { return }

	g.shield = 0.9
	px.set(g.store.lives, px.get(g.store.lives) - 1)
	emit(g, {kind = .Damage})
}

Body_Spawn :: struct {
	kind: Kind,
	origin: Point,
	fall, curve: f64,
}

spawn :: proc(g: ^Game, collection: ^[dynamic]Body, spec: Body_Spawn) {
	append(
		collection,
		Body {
			kind = spec.kind,
			origin = spec.origin,
			x = spec.origin.x,
			y = spec.origin.y,
			fall = spec.fall,
			curve = spec.curve,
			radius = radii[spec.kind],
			draw_order = g.next_draw_order,
		},
	)
	g.next_draw_order += 1
	emit(g, {kind = .Spawn, body_kind = spec.kind, position = spec.origin})
}

remove :: proc(g: ^Game, collection: ^[dynamic]Body, index: int) {
	body := collection[index]

	ordered_remove(collection, index)
	emit(g, {kind = .Remove, body_kind = body.kind, position = {body.x, body.y}})
}
