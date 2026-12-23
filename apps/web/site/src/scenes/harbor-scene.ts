import { Container, Rectangle, type Graphics } from 'pixi.js';
import {
  computed,
  type ContainerObject,
  defineObject,
  defineScene,
  GraphicsObject,
  inject,
  injectPointer,
  onDestroy,
  onInit,
  onUpdate,
  Viewport,
  type ReadonlySignal,
  type PointerInteraction,
  type ViewportSize,
  type Signal,
} from 'pixora';

import { amber, drawLantern, drawShip, glass, halo, mint, pink } from './flight-art';
import { drawLighthouse, harborLayout, harborPaint, placeLighthouse, seededRandom } from './harbor-art';
import { createStarMotion, createStarTwinkle } from './star-twinkle';

const colors = [glass, pink, glass, amber, pink, glass, amber, pink];
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

type HarborValues = {
  element: HTMLElement;
  copyBounds: ReadonlySignal<{ bottom: number; buttons: number }>;
  reduced: ReadonlySignal<boolean>;
  redraw: () => void;
  score: Signal<number>;
};

function defineHarbor(state: HarborValues) {
  return defineObject((host) => {
    const { size } = inject(Viewport);
    const pointer = injectPointer();
    let harbor: ReturnType<typeof buildHarbor> | undefined;

    onInit(() => {
      harbor = buildHarbor(host, state, size, pointer);
    });
    onUpdate((ms) => {
      harbor?.update(ms);
    });
    onDestroy(() => harbor?.destroy());

    return {
      steer(x: number, direct: boolean) {
        harbor?.steer(x, direct);
      },
    };
  });
}

function buildHarbor(
  host: ContainerObject,
  state: HarborValues,
  size: ReadonlySignal<ViewportSize>,
  pointer: PointerInteraction,
) {
  const hitArea = new Rectangle();

  host.display.hitArea = hitArea;

  const layout = computed(() => {
    const { width, height } = size.value;

    return harborLayout(width, height, state.copyBounds.value.bottom, state.copyBounds.value.buttons);
  });
  const paint = harborPaint();
  const lampHalos = new Map([glass, pink, amber].map((color) => [color, halo(color, 0.42, 2 / 58)]));
  const random = seededRandom(11);
  const twinkleRandom = seededRandom(59);
  const add = (draw: (g: Graphics) => void) => host.add(GraphicsObject, { inputs: { draw } }).display;
  const { width: initialWidth } = size.value;

  add((g) => paint.sky(g, layout.value));
  const stars = Array.from({ length: Math.round(initialWidth / 9) }, () => {
    const x = random(),
      y = random() * 0.6,
      side = (random() * 1.3 + 0.4) * 1.5;

    random(); // Keep the original phase draw in the layout sequence.
    const twinkle = createStarTwinkle(twinkleRandom);
    const restingAlpha = (twinkle.minAlpha + twinkle.maxAlpha) / 2;
    const art = add((g) => {
      g.rect(0, 0, side, side).fill(0xdff3f5);
    });

    return { x, y, twinkle, restingAlpha, art };
  });
  const updateStars = createStarMotion(stars, state.redraw);

  add((g) => paint.landscape(g, layout.value));
  const waves = Array.from({ length: Math.round(initialWidth / 7) }, () => {
    const x = random(),
      y = random(),
      length = random() * 46 + 14,
      phase = random() * 6;
    const depth = y * y;

    return {
      x,
      depth,
      phase,
      art: add((g) => {
        g.rect(0, 0, length * (0.4 + depth), 1 + depth * 1.5).fill(0x8fe0d6);
      }),
    };
  });
  const moonlight = Array.from({ length: 17 }, (_, i) =>
    add((g) => {
      g.rect(-0.5, 0, 1, 2 + i * 0.12).fill({ color: 0xffcf8c, alpha: 0.62 - i * 0.03 });
    }),
  );
  const lighthouses = [1, -1].map((side) => ({
    side,
    beam: add(paint.beam),
    tower: add(drawLighthouse),
    floorAngle: -Infinity,
  }));
  const effects = host.display.addChild(new Container());

  effects.eventMode = 'none';
  const activityMask = add((g) => {
    const { width, height, safeY } = layout.value;

    g.rect(0, safeY, width, height - safeY).fill(0xffffff);
  });

  effects.mask = activityMask;
  const effectArt = (draw: (g: Graphics) => void) => effects.addChild(add(draw));
  const lamps = colors.map((color) => {
    const reflection = new Container();

    effects.addChild(reflection);
    const strips: Graphics[] = [];

    for (let i = 0; i < 7; i++) {
      const length = 30 - i * 2.6;

      strips.push(
        reflection.addChild(
          add((g) => {
            g.rect(-length / 2, 0, length, 3).fill({ color, alpha: 0.34 * (1 - i / 7) });
          }),
        ),
      );
    }
    const art = effectArt((g) => {
      const gradient = lampHalos.get(color);

      if (gradient) {
        g.rect(-58, -58, 116, 116).fill(gradient);
      }

      drawLantern(g, color);
    });

    return {
      color,
      art,
      reflection,
      strips,
      active: false,
      x: 0,
      y: 0,
      origin: 0,
      phase: 0,
      sway: 0,
      speed: 0,
      alpha: 0,
      scale: 1,
    };
  });
  const shots = Array.from({ length: 12 }, () =>
    effectArt((g) => {
      g.roundRect(-3, -14, 6, 28, 3).fill(mint).rect(-1, -9, 2, 16).fill(0xffffff);
    }),
  );
  const shards = Array.from({ length: 42 }, () => ({
    art: effectArt((g) => {
      g.poly([0, -1, 0.8, 0.6, -0.7, 0.4]).fill(0xffffff);
    }),
    vx: 0,
    vy: 0,
    age: 0,
  }));
  const rings = Array.from({ length: 5 }, () => ({
    art: effectArt((g) => {
      g.ellipse(0, 0, 70, 16).stroke({ color: 0xffffff, width: 2 });
      g.ellipse(0, 0, 38.5, 8.8).stroke({ color: 0xffffff, width: 2 });
    }),
    age: 0,
  }));
  const ship = effects.addChild(new Container());

  ship.addChild(
    add((g) => {
      g.poly([-10, 12, 10, 12, 26, 50, -26, 50]).fill({ color: mint, alpha: 0.2 });
    }),
  );
  const wake = ship.addChild(
    add((g) => {
      g.poly([-10, 8, -6, 22, 0, 16, 6, 22, 10, 8]).fill({ color: mint, alpha: 0.5 });
    }),
  );

  ship.addChild(add(drawShip));

  let time = 0,
    idle = 9,
    nextLamp = 0,
    nextShot = 0,
    shotsFired = 0;
  let shipX = 0.72,
    aim = 0.72;
  let lampIndex = 0;
  let firstFrame = true;
  let previousLayout: ReturnType<typeof harborLayout> | undefined;
  const spawnRandom = seededRandom(37);

  function spawn(initial: boolean) {
    const view = layout.value;

    for (let i = 0; i < lamps.length; i++) {
      const lamp = lamps[lampIndex];

      lampIndex = (lampIndex + 1) % lamps.length;

      if (lamp.active) {
        continue;
      }

      lamp.active = true;
      lamp.origin = view.width * (view.wide ? 0.54 + spawnRandom() * 0.42 : 0.13 + spawnRandom() * 0.74);
      lamp.y = view.spawnY;

      if (initial) {
        lamp.y = view.wide
          ? view.height * (0.12 + spawnRandom() * 0.67)
          : view.spawnY + (view.tide - view.spawnY) * spawnRandom() * 0.86;
      }

      lamp.phase = spawnRandom() * 6;
      lamp.sway = 18 + spawnRandom() * 30;
      lamp.speed = (view.wide ? 30 : 20) + spawnRandom() * 16;
      lamp.alpha = initial ? 1 : 0;
      lamp.scale = (view.wide ? 1.25 : 1) + spawnRandom() * 0.35;
      lamp.x = lamp.origin;

      return;
    }
  }

  function reset(view: ReturnType<typeof harborLayout>) {
    previousLayout = view;
    hitArea.width = view.width;
    hitArea.height = view.height;
    lampIndex = 0;
    for (const lamp of lamps) {
      lamp.active = lamp.art.visible = lamp.reflection.visible = false;
    }
    for (const shot of shots) {
      shot.visible = false;
    }
    for (const { art } of shards) {
      art.visible = false;
    }
    for (const { art } of rings) {
      art.visible = false;
    }
    for (let i = 0; i < (view.wide ? 6 : 4); i++) {
      spawn(true);
    }
    for (const star of stars) {
      star.art.position.set(star.x * view.width, star.y * view.height);
    }
    for (const light of lighthouses) {
      light.floorAngle = placeLighthouse(light, view);
    }
    ship.scale.set(view.wide ? 1.75 : 1.45);
  }

  function fire(manual: boolean) {
    const shot = shots.find((entry) => !entry.visible);

    if (!shot) {
      return;
    }

    const { width, shipY } = layout.value;

    shot.position.set(shipX * width, shipY - 30);
    shot.visible = true;

    if (manual) {
      state.element.dataset['shots'] = String(++shotsFired);
    }
  }

  function steer(x: number, touch: boolean) {
    const { width } = layout.value;
    const edge = Math.min(0.2, 35 / width);

    aim = clamp(x / width, edge, 1 - edge);
    idle = 0;

    if (!touch) {
      return;
    }

    shipX = aim;
    ship.x = shipX * width;
    state.element.dataset['shipX'] = String(Math.round(ship.x));
  }

  pointer.onDrag(({ x, phase }) => {
    if (!state.reduced.value && (phase === 'start' || phase === 'move')) {
      steer(x, true);
    }
  });
  pointer.onTap(({ x }) => {
    if (state.reduced.value) {
      return;
    }

    steer(x, true);
    fire(true);
    nextShot = 0.85;
  });

  function splash(x: number, y: number, color: number) {
    const ring = rings.find(({ art }) => !art.visible);

    if (!ring) {
      return;
    }

    ring.age = 0;
    ring.art.position.set(x, y);
    ring.art.tint = color;
    ring.art.visible = true;
  }

  function shatter(x: number, y: number, color: number) {
    let count = 0;

    for (const shard of shards) {
      if (shard.art.visible) {
        continue;
      }

      const angle = (count / 14) * Math.PI * 2;
      const speed = 60 + spawnRandom() * 130;

      shard.vx = Math.cos(angle) * speed;
      shard.vy = Math.sin(angle) * speed - 40;
      shard.age = 0;
      shard.art.position.set(x, y);
      shard.art.tint = color;
      shard.art.alpha = 1;
      shard.art.rotation = spawnRandom() * 6;
      shard.art.scale.set(3 + spawnRandom() * 7);
      shard.art.visible = true;

      if (++count === 14) {
        break;
      }
    }
    state.score.value += 10;
  }

  function advance(dt: number, view: ReturnType<typeof harborLayout>) {
    idle += dt;
    nextLamp -= dt;
    nextShot -= dt;
    let target = aim;

    if (idle > 3) {
      let leading = view.wide ? view.height * 0.12 : view.spawnY;
      let found = false;

      target = 0.7;
      for (const lamp of lamps) {
        if (lamp.active && lamp.alpha > 0.8 && lamp.y > leading) {
          leading = lamp.y;
          target = lamp.x / view.width;
          found = true;
        }
      }

      if (found && nextShot < 0 && Math.abs(shipX - target) < 0.02) {
        fire(false);
        nextShot = 0.85;
      }
    }

    shipX = clamp(shipX + (target - shipX) * Math.min(1, dt * (idle > 3 ? 2.4 : 9)), 0.06, 0.94);
    const count = lamps.reduce((total, lamp) => total + Number(lamp.active), 0);

    if (nextLamp < 0 && count < (view.wide ? 8 : 5)) {
      spawn(false);
      nextLamp = view.wide ? 1.5 : 2.2;
    }

    moveLanterns(dt, view.tide);
    moveShots(dt, view.safeY);
    moveParticles(dt);
  }

  function moveLanterns(dt: number, tide: number) {
    for (const lamp of lamps) {
      if (!lamp.active) {
        continue;
      }

      lamp.phase += dt;
      lamp.y += lamp.speed * dt;
      lamp.alpha = Math.min(1, lamp.alpha + dt * 1.4);

      if (lamp.y > tide) {
        lamp.active = false;
        splash(lamp.x, lamp.y, lamp.color);
      }
    }
  }

  function moveShots(dt: number, safeY: number) {
    for (const shot of shots) {
      if (!shot.visible) {
        continue;
      }

      const oldY = shot.y;

      shot.y -= 620 * dt;
      for (const lamp of lamps) {
        if (!lamp.active) {
          continue;
        }

        const dy = clamp(lamp.y, shot.y, oldY) - lamp.y;

        if (Math.hypot(lamp.x - shot.x, dy) < 27 * lamp.scale) {
          lamp.active = shot.visible = false;
          shatter(lamp.x, lamp.y, lamp.color);
          break;
        }
      }

      if (shot.y < safeY - 14) {
        shot.visible = false;
      }
    }
  }

  function moveParticles(dt: number) {
    for (const shard of shards) {
      if (!shard.art.visible) {
        continue;
      }

      shard.age += dt;
      shard.art.x += shard.vx * dt;
      shard.art.y += shard.vy * dt;
      shard.vy += 190 * dt;
      shard.art.rotation += 5 * dt;
      shard.art.alpha = Math.max(0, 1 - shard.age / 1.1);

      if (shard.age > 1.1) {
        shard.art.visible = false;
      }
    }
    for (const ring of rings) {
      if (!ring.art.visible) {
        continue;
      }

      ring.age += dt;
      ring.art.scale.set(Math.max(0.01, ring.age));
      ring.art.alpha = Math.max(0, 0.8 - ring.age * 0.7);

      if (ring.age > 1.15) {
        ring.art.visible = false;
      }
    }
  }

  function update(ms: number) {
    // Pixora applies initial display bindings at the end of the first frame.
    if (firstFrame) {
      firstFrame = false;

      return;
    }

    const view = layout.value;
    const resized = view !== previousLayout;

    if (resized) {
      reset(view);
    }

    const reduced = state.reduced.value;
    const dt = reduced || resized ? 0 : Math.min(0.05, ms / 1000);

    if (dt) {
      advance(dt, view);
    }

    time += dt;
    const { width, height, horizon, moonR, moonX, shipY } = view;

    updateStars(time, dt, ms, reduced);

    for (const { art, x, depth, phase } of waves) {
      art.position.set(
        ((x * width + time * (4 + 10 * depth)) % (width + 80)) - 40,
        horizon + 4 + depth * (height - horizon),
      );
      art.alpha = 0.1 + 0.22 * Math.abs(Math.sin(time * 0.8 + phase));
    }
    for (let i = 0; i < moonlight.length; i++) {
      const art = moonlight[i];

      art.position.set(moonX + Math.sin(time + i * 1.4) * 7, horizon + 6 + i * i * 0.55 + i * 3);
      art.scale.x = moonR * (1.25 - i * 0.045) * (0.55 + 0.45 * Math.sin(time * 1.3 + i * 1.9) ** 2);
    }
    for (const { side, beam, floorAngle } of lighthouses) {
      beam.rotation = side * Math.max(floorAngle, Math.sin(time * 0.45 + beam.x) * 0.28 - 0.1);
    }
    for (const lamp of lamps) {
      lamp.art.visible = lamp.reflection.visible = lamp.active;

      if (!lamp.active) {
        continue;
      }

      const sway = Math.sin(lamp.phase * 0.8);

      lamp.x = lamp.origin + sway * lamp.sway;
      lamp.art.position.set(lamp.x, lamp.y);
      lamp.art.rotation = sway * 0.12;
      lamp.art.scale.set(lamp.scale);
      lamp.art.alpha = lamp.reflection.alpha = lamp.alpha * (view.wide ? clamp((lamp.y - 64) / 70, 0, 1) : 1);
      lamp.reflection.position.set(lamp.x, horizon + (horizon - lamp.y) * 0.22 + (height - horizon) * 0.32);
      for (let i = 0; i < lamp.strips.length; i++) {
        const strip = lamp.strips[i];

        strip.position.set(Math.sin(time * 1.6 + i + lamp.phase) * 4, -14 + i * 11);
        strip.scale.x = lamp.scale;
      }
    }
    ship.position.set(shipX * width, shipY + Math.sin(time * 1.7) * 2.5);
    wake.scale.y = 1 + Math.sin(time * 20) * 0.1;
  }

  return {
    steer,
    update,
    destroy() {
      paint.destroy();
      for (const gradient of lampHalos.values()) {
        gradient.destroy();
      }
    },
  };
}

export const HarborScene = defineScene<HarborValues>((host) => {
  const { element, reduced } = host.payload;
  const controller = new AbortController();

  onInit(() => {
    const harbor = host.add(defineHarbor(host.payload));

    element.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType === 'mouse' && !reduced.value) {
          harbor.steer(event.clientX - element.getBoundingClientRect().left, event.buttons > 0);
        }
      },
      { signal: controller.signal },
    );
  });
  onDestroy(() => controller.abort());
});
