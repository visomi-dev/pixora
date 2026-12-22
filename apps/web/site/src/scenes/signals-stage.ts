import { type Graphics } from 'pixi.js';
import {
  computed,
  defineObject,
  defineScene,
  GraphicsObject,
  inject,
  input,
  onDestroy,
  onInit,
  onUpdate,
  signal,
  TextObject,
  Viewport,
  type ReadonlySignal,
  type Signal,
} from 'pixora';

import { amber, drawLantern, glass, glowColors, halo, ink, pink } from './flight-art';
import { mountScene } from './mount-scene';

const Lantern = defineObject((host) => {
  const glow = input(glass);
  const gradients = new Map([glass, pink, amber].map((color) => [color, halo(color, 0.42, 2 / 58)]));

  onDestroy(() => {
    for (const gradient of gradients.values()) {
      gradient.destroy();
    }
  });
  onInit(() => {
    host.add(GraphicsObject, {
      inputs: {
        draw(g) {
          const color = glow.value;
          const gradient = gradients.get(color);

          if (gradient) {
            g.rect(-58, -58, 116, 116).fill(gradient);
          }

          drawLantern(g, color);
        },
      },
    });
  });

  return { glow };
});

type StageValues = {
  x: Signal<number>;
  scale: Signal<number>;
  rotation: Signal<number>;
  glow: Signal<number>;
};

const SignalsStage = defineScene<StageValues & { reduced: ReadonlySignal<boolean> }>((host) => {
  const { x, scale, rotation, glow, reduced } = host.payload;
  const { size } = inject(Viewport);
  const bob = signal(0);
  const left = computed(() => (x.value * size.value.width) / 320);
  const top = computed(() => size.value.height * 0.42 + bob.value);
  const zoom = computed(() => (scale.value * Math.min(size.value.width, size.value.height)) / 105);
  const reflections: Graphics[] = [];

  onInit(() => {
    host.add(GraphicsObject, {
      inputs: {
        draw(g) {
          const { width, height } = size.value;

          g.rect(0, 0, width, height).fill(0x04101b);
          g.rect(0, height * 0.8, width, height * 0.2).fill(0x0b2c3b);
        },
      },
    });
    host.add(GraphicsObject, {
      inputs: {
        y: top,
        draw(g) {
          for (let i = 0; i < size.value.width; i += 10) {
            g.rect(i, -0.75, 2, 1.5);
          }
          g.fill(0x2b4c5c);
        },
      },
    });
    host.add(GraphicsObject, {
      inputs: {
        x: left,
        draw(g) {
          for (let i = 0; i < size.value.height * 0.8; i += 10) {
            g.rect(-0.75, i, 1.5, 2);
          }
          g.fill(0x2b4c5c);
        },
      },
    });
    for (let i = 0; i < 5; i++) {
      reflections.push(
        host.add(GraphicsObject, {
          inputs: {
            y: computed(() => size.value.height * (0.8 + (i * 0.2) / 6.5) + 10),
            alpha: 0.65 - i * 0.11,
            tint: glow,
            draw: (g) => {
              g.rect(-0.5, 0, 1, 4).fill(0xffffff);
            },
          },
        }).display,
      );
    }
    host.add(Lantern, { inputs: { x: left, y: top, scale: zoom, rotation, glow } });
    host.add(TextObject, {
      inputs: {
        x: computed(() => Math.max(10, Math.min(size.value.width - 62, left.value + 10))),
        y: 10,
        text: computed(() => `x ${x.value}`),
        style: { fontFamily: 'JetBrains Mono, monospace', fontSize: 16, fontWeight: '600', fill: ink },
      },
    });
  });

  let time = 0;

  onUpdate((dt) => {
    if (!reduced.value) {
      time += Math.min(0.05, dt / 1000);
    }

    bob.value = reduced.value ? 0 : Math.sin(time * 1.2) * 6;
    for (let i = 0; i < reflections.length; i++) {
      const reflection = reflections[i];

      reflection.x = left.value + (reduced.value ? 0 : Math.sin(time * 1.6 + i) * 5);
      reflection.scale.x = zoom.value * (30 - i * 4);
    }
  });
});

export function mountSignals(element: HTMLElement, lifetime: AbortSignal): Promise<void> {
  const values = { x: signal(160), scale: signal(1.4), rotation: signal(0), glow: signal(glass) };
  const controls = element.parentElement?.querySelector<HTMLElement>('.signal-controls');
  let redraw: (() => void) | undefined;

  return mountScene(
    element,
    lifetime,
    SignalsStage,
    (_scope, reduced, render) => {
      redraw = render;

      return { ...values, reduced };
    },
    (scope) => {
      if (!controls) {
        return;
      }

      const listeners = new AbortController();

      scope.onDestroy(() => {
        listeners.abort();
        controls.hidden = true;
      });
      const { signal: abort } = listeners;

      for (const name of ['x', 'scale', 'rotation'] as const) {
        const slider = controls.querySelector<HTMLInputElement>(`#range-${name}`);
        const output = controls.querySelector<HTMLOutputElement>(`#value-${name}`);

        if (!slider || !output) {
          continue;
        }

        const digits = { x: 0, scale: 1, rotation: 2 }[name];
        const read = () => {
          const value = slider.valueAsNumber / 10 ** digits;

          values[name].value = value;
          output.value = value.toFixed(digits);
          slider.setAttribute('aria-valuetext', output.value);
          redraw?.();
        };

        slider.addEventListener('input', read, { signal: abort });
        read();
      }
      const swatches = controls.querySelectorAll<HTMLButtonElement>('button[data-glow]');
      const output = controls.querySelector<HTMLOutputElement>('#value-glow');

      for (const button of swatches) {
        button.addEventListener(
          'click',
          () => {
            const color = button.dataset['glow'];

            if (color !== 'glass' && color !== 'pink' && color !== 'amber') {
              return;
            }

            values.glow.value = glowColors[color];
            for (const swatch of swatches) {
              swatch.setAttribute('aria-pressed', String(swatch === button));
            }

            if (output) {
              output.value = button.getAttribute('aria-label') ?? '';
            }

            redraw?.();
          },
          { signal: abort },
        );
      }
      controls.hidden = false;
    },
  );
}
