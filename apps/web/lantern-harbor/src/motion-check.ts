import 'pixi.js/unsafe-eval';

import {
  computed,
  createApp,
  defineScene,
  DestroyRef,
  effect,
  GraphicsObject,
  Input,
  onInit,
  Scope,
  signal,
} from 'pixora';

import './motion-check.css';

const width = 320;
const height = 96;
const mount = document.querySelector<HTMLElement>('#tilt')!;
const support = document.querySelector('#support')!;
const permission = document.querySelector('#permission')!;
const activity = document.querySelector('#activity')!;
const denied = document.querySelector<HTMLElement>('#denied')!;
const failed = document.querySelector<HTMLElement>('#failed')!;
const start = document.querySelector<HTMLButtonElement>('#start')!;
const stop = document.querySelector<HTMLButtonElement>('#stop')!;

function formatReading(labels: string[], values?: (number | null)[]): string {
  return labels.map((label, index) => `${label} ${values?.[index]?.toFixed(2) ?? '—'}`).join('  ');
}

function tiltFraction(angle: number | null | undefined): number {
  return Math.max(-1, Math.min(1, (angle ?? 0) / 45));
}

try {
  const app = await createApp<{ tilt: undefined }>({
    mount,
    viewport: { mode: 'fit', width, height },
    renderer: { background: 0x101d2e, preference: 'webgl', antialias: true },
  });
  const { motion } = app.injector.get<Input>(Input);
  const lifetime = new Scope();
  const listeners = new AbortController();
  const requesting = signal(false);

  app.injector.get<Pick<Scope, 'onDestroy'>>(DestroyRef).onDestroy(() => lifetime.dispose());
  lifetime.onDestroy(() => listeners.abort());
  app.scenes.register(
    'tilt',
    defineScene((scene) => {
      onInit(() => {
        scene.add(GraphicsObject, {
          inputs: {
            x: width / 2,
            y: height / 2,
            draw: (g) => g.circle(0, 0, 20).stroke({ color: 0x51677f, width: 1 }),
          },
        });
        scene.add(GraphicsObject, {
          inputs: {
            x: computed(() => width / 2 + tiltFraction(motion.orientation.value?.gamma) * (width / 2 - 12)),
            y: computed(() => height / 2 + tiltFraction(motion.orientation.value?.beta) * (height / 2 - 12)),
            draw: (g) => g.circle(0, 0, 8).fill(0x7ed9cd),
          },
        });
      });
    }),
  );

  window.addEventListener(
    'pagehide',
    ({ persisted }) => {
      if (persisted) {
        motion.stop();
      } else {
        app.destroy();
      }
    },
    { signal: listeners.signal },
  );

  await app.scenes.goTo('tilt');

  start.addEventListener(
    'click',
    () => {
      requesting.value = true;

      void motion.requestPermission().then((granted) => {
        if (granted) {
          motion.start();
        }

        requesting.value = false;
      });
    },
    { signal: listeners.signal },
  );
  stop.addEventListener('click', motion.stop, { signal: listeners.signal });

  support.textContent = motion.isSupported ? 'Supported' : 'Unsupported';
  lifetime.run(() => {
    effect(() => {
      const state = motion.permission.value;
      const active = motion.isActive.value;
      const pending = requesting.value;

      permission.textContent = pending ? 'Waiting' : state[0].toUpperCase() + state.slice(1);
      activity.textContent = active ? 'Active' : 'Inactive';
      denied.hidden = state !== 'denied' || pending;
      start.disabled = !motion.isSupported || active || pending;
      stop.disabled = !active;
    });

    for (const [id, reading] of [
      ['acceleration', motion.acceleration],
      ['gravity', motion.accelerationIncludingGravity],
    ] as const) {
      const element = document.getElementById(id)!;

      effect(() => {
        const value = reading.value;

        element.textContent = formatReading(['x', 'y', 'z'], value ? [value.x, value.y, value.z] : undefined);
      });
    }

    for (const [id, reading] of [
      ['rotation', motion.rotationRate],
      ['orientation', motion.orientation],
    ] as const) {
      const element = document.getElementById(id)!;

      effect(() => {
        const value = reading.value;

        element.textContent = formatReading(
          ['α', 'β', 'γ'],
          value ? [value.alpha, value.beta, value.gamma] : undefined,
        );
      });
    }
  });
} catch {
  support.textContent = 'Unavailable';
  failed.hidden = false;
}
