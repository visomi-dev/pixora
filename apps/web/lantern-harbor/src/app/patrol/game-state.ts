import { batch, computed, EventBus, inject, signal } from 'pixora';

import { BREACH_Y, SHIP_Y, STARTING_LIVES, WIDTH } from '../shared/settings';

import { type LanternKind, WAVES } from './waves';

type Kind = LanternKind | 'shard' | 'spark' | 'pulse';

const RADII: Record<Kind, number> = { lantern: 17, splitter: 20, ember: 18, shard: 10, spark: 7, pulse: 6 };
const POINTS: Record<LanternKind | 'shard', number> = { lantern: 100, splitter: 150, ember: 200, shard: 50 };
const SHIP_RADIUS = 14;
const SHIP_SPEED = 305;

type Point = { x: number; y: number };

export class Body {
  readonly x;
  readonly y;
  readonly radius;

  age = 0;

  constructor(
    readonly kind: Kind,
    readonly origin: Point,
    readonly fall: number,
    readonly curve = 0,
  ) {
    this.x = signal(origin.x);
    this.y = signal(origin.y);
    this.radius = RADII[kind];
  }
}

export type PlayEvents = {
  spawn: Body;
  remove: Body;
  burst: Point & { kind: Kind; points: number };
  damage: undefined;
  wave: (typeof WAVES)[number];
};

export type FlightInput = { axis: number; fire: boolean; target?: number };

export function circlesTouch(dx: number, dy: number, reach: number): boolean {
  return dx * dx + dy * dy <= reach * reach;
}

export class GameState {
  private readonly events = inject<EventBus<PlayEvents>>(EventBus);
  private readonly threats = new Set<Body>();
  private readonly pulses = new Set<Body>();

  private elapsed = 0;
  private nextArrival = 0;
  private cooldown = 0;
  private shield = 0;

  readonly score = signal(0);
  readonly lives = signal(STARTING_LIVES);
  readonly wave = signal(0);
  readonly shipX = signal(WIDTH / 2);
  readonly cleared = signal(false);
  readonly outcome = computed(() => {
    if (this.lives.value === 0) {
      return 'gameOver';
    }

    return this.cleared.value ? 'victory' : null;
  });

  start(): void {
    this.events.emit('wave', WAVES[0]);
  }

  advance(ms: number, controls: FlightInput): void {
    // Substeps keep a fast pulse from jumping across a small shard on a slow frame.
    batch(() => {
      const steps = Math.ceil(ms / 8);

      for (let step = 0; step < steps && !this.outcome.value; step++) {
        this.step(ms / steps / 1000, controls);
      }
    });
  }

  private step(dt: number, { axis, fire, target }: FlightInput): void {
    const x = this.shipX.value;
    const distance =
      target === undefined ? axis * SHIP_SPEED * dt : Math.max(-SHIP_SPEED * dt, Math.min(SHIP_SPEED * dt, target - x));

    this.shipX.value = Math.max(24, Math.min(WIDTH - 24, x + distance));
    this.cooldown -= dt;
    this.shield -= dt;

    if (fire && this.cooldown <= 0) {
      this.cooldown = 0.18;
      this.spawn(new Body('pulse', { x: this.shipX.value, y: SHIP_Y - 20 }, -675), this.pulses);
    }

    this.advanceWave(dt);
    this.moveThreats(dt);
    this.movePulses(dt);
  }

  private advanceWave(dt: number): void {
    const wave = WAVES[this.wave.value];
    const arrival = wave.arrivals[this.nextArrival];

    this.elapsed += dt;

    if (arrival && this.elapsed >= 1.12 + this.nextArrival * 1.1) {
      this.nextArrival++;
      this.spawn(new Body(arrival.kind, { x: arrival.x, y: 112 }, wave.speed, arrival.curve), this.threats);
    }

    if (this.nextArrival < wave.arrivals.length || this.threats.size > 0) {
      return;
    }

    const next = WAVES[this.wave.value + 1];

    if (next) {
      this.elapsed = 0;
      this.nextArrival = 0;
      this.wave.value++;
      this.events.emit('wave', next);
    } else {
      this.cleared.value = true;
    }
  }

  private moveThreats(dt: number): void {
    for (const body of [...this.threats]) {
      const previous = body.age;

      body.age += dt;
      body.y.value += body.fall * dt;
      body.x.value = body.origin.x + Math.sin(body.age * 1.35) * body.curve;

      if (body.kind === 'spark') {
        this.moveSpark(body);
        continue;
      }

      if (body.y.value >= BREACH_Y) {
        this.remove(body, this.threats);
        this.damage();
      } else if (body.kind === 'ember' && previous < 2 && body.age >= 2) {
        const x = body.x.value;

        this.spawn(new Body('spark', { x, y: body.y.value + 19 }, 143, (this.shipX.value - x) * 0.26), this.threats);
      }
    }
  }

  private moveSpark(spark: Body): void {
    if (circlesTouch(spark.x.value - this.shipX.value, spark.y.value - SHIP_Y, spark.radius + SHIP_RADIUS)) {
      this.remove(spark, this.threats);
      this.damage();
    } else if (spark.y.value > 632) {
      this.remove(spark, this.threats);
    }
  }

  private movePulses(dt: number): void {
    for (const pulse of this.pulses) {
      pulse.y.value += pulse.fall * dt;

      if (pulse.y.value < 108) {
        this.remove(pulse, this.pulses);
        continue;
      }

      const hit = [...this.threats].find((body) =>
        circlesTouch(pulse.x.value - body.x.value, pulse.y.value - body.y.value, pulse.radius + body.radius),
      );

      if (hit) {
        this.remove(pulse, this.pulses);
        this.hit(hit);
      }
    }
  }

  private hit(body: Body): void {
    const { kind } = body;
    const x = body.x.value;
    const y = body.y.value;
    const points = kind === 'spark' || kind === 'pulse' ? 0 : POINTS[kind];

    this.remove(body, this.threats);
    this.score.value += points;
    this.events.emit('burst', { x, y, points, kind });

    if (!(kind === 'splitter')) {
      return;
    }

    this.spawn(new Body('shard', { x: x - 14, y }, body.fall + 27, -18), this.threats);
    this.spawn(new Body('shard', { x: x + 14, y }, body.fall + 27, 18), this.threats);
  }

  private damage(): void {
    if (!(this.shield <= 0 && this.lives.value > 0)) {
      return;
    }

    this.shield = 0.9;
    this.lives.value--;
    this.events.emit('damage', undefined);
  }

  private spawn(body: Body, collection: Set<Body>): void {
    collection.add(body);
    this.events.emit('spawn', body);
  }

  private remove(body: Body, collection: Set<Body>): void {
    collection.delete(body);
    this.events.emit('remove', body);
  }
}
