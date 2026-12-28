import 'pixi.js/unsafe-eval';
import { asset, type AppOptions, createApp, type Scene, TextStyle } from 'pixora';

import pilot from '../art/pilot.png?url';
import tone from '../art/tap.wav?url';

import type { Example } from './catalog';

type Controls = {
  mount: HTMLElement;
  lifetime: AbortSignal;
  report: (message: string) => void;
  fail: () => void;
};

type Play = (new () => Scene<undefined>) | (() => Scene<undefined>);

function button(id: string) {
  return document.querySelector<HTMLButtonElement>(`#${id}`)!;
}

function own(app: { destroy: () => void }, lifetime: AbortSignal) {
  if (lifetime.aborted) {
    app.destroy();
    lifetime.throwIfAborted();
  }

  lifetime.addEventListener('abort', () => app.destroy(), { once: true });
}

async function openScene(
  controls: Controls,
  scene: Play,
  { still = false, ...options }: Pick<AppOptions, 'assets' | 'providers'> & { still?: boolean } = {},
  size = { width: 320, height: 180 },
) {
  const app = await createApp<{ play: undefined }>({
    ...options,
    mount: controls.mount,
    viewport: { mode: 'fit', ...size },
    renderer: { preference: 'webgl', background: 0x101d2a },
  });

  own(app, controls.lifetime);

  if (still) {
    // The entry tween starts in the same tick that commits the scene.
    app.pixi.ticker.speed = 0;
  }

  app.scenes.register('play', scene);

  await app.scenes.goTo('play');

  return app;
}

async function openScenes(controls: Controls, functional: boolean) {
  const scenes = await (functional ? import('../../samples/scenes-functional') : import('../../samples/scenes'));
  const app = await createApp<{ play: { wave: number }; pause: undefined }>({
    mount: controls.mount,
    viewport: { mode: 'fit', width: 128, height: 96 },
    renderer: { preference: 'webgl', background: 0x101d2a },
  });

  own(app, controls.lifetime);

  await scenes.start(app);

  const pause = button('pause');
  const resume = button('resume');

  function changeScene(from: HTMLButtonElement, to: HTMLButtonElement, change: () => Promise<void>) {
    from.addEventListener(
      'click',
      () => {
        from.disabled = true;
        void change().then(() => {
          to.disabled = false;
          to.focus({ preventScroll: true });
        }, controls.fail);
      },
      { signal: controls.lifetime },
    );
  }

  pause.disabled = false;
  changeScene(pause, resume, () => scenes.pause(app));
  changeScene(resume, pause, () => scenes.resume(app));
}

async function openSound(controls: Controls, functional: boolean) {
  const { Play, providers } = await (functional
    ? import('../../samples/sound-functional')
    : import('../../samples/sound'));
  const app = await openScene(controls, Play, { assets: { assets: { laser: asset(tone) } }, providers });
  const play = button('sound');
  const canvas = app.pixi.canvas;
  let feedbackTimer = 0;

  function flash() {
    controls.report('Sound triggered');
    window.clearTimeout(feedbackTimer);
    feedbackTimer = window.setTimeout(() => controls.report(''), 800);
  }

  play.disabled = false;
  canvas.addEventListener('click', flash, { signal: controls.lifetime });
  controls.lifetime.addEventListener('abort', () => window.clearTimeout(feedbackTimer), { once: true });
  play.addEventListener(
    'click',
    () => {
      // The native button unlocks audio. Forward its activation to the sample's canvas tap handler.
      const { x, y, width, height } = canvas.getBoundingClientRect();
      const pointer = {
        pointerId: 1,
        pointerType: 'mouse',
        isPrimary: true,
        clientX: x + width / 2,
        clientY: y + height / 2,
      };

      canvas.dispatchEvent(new PointerEvent('pointerdown', { ...pointer, buttons: 1 }));
      canvas.dispatchEvent(new PointerEvent('pointerup', pointer));
      flash();
    },
    { signal: controls.lifetime },
  );
}

async function openScrollList(controls: Controls, functional: boolean) {
  const { Menu } = await (functional
    ? import('../../samples/scroll-list-functional')
    : import('../../samples/scroll-list'));

  await openScene(controls, Menu, {}, { width: 280, height: 216 });
}

export async function runSample(name: Exclude<Example, 'signals'>, functional: boolean, controls: Controls) {
  TextStyle.defaultTextStyle.fill = 0xe2e8f0;

  switch (name) {
    case 'first-game':
      await (functional ? import('../../samples/first-game-functional') : import('../../samples/first-game'));

      break;
    case 'objects': {
      const { Play } = await (functional
        ? import('../../samples/objects-functional')
        : import('../../samples/objects'));

      await openScene(controls, Play, {}, { width: 128, height: 80 });

      break;
    }
    case 'input-and-events': {
      const { Play } = await (functional
        ? import('../../samples/input-and-events-functional')
        : import('../../samples/input-and-events'));

      await openScene(controls, Play, {}, { width: 144, height: 80 });

      break;
    }
    case 'scenes':
      await openScenes(controls, functional);

      break;
    case 'layout': {
      const { Hud } = await (functional ? import('../../samples/layout-functional') : import('../../samples/layout'));

      await openScene(controls, Hud);

      break;
    }
    case 'scroll-list':
      await openScrollList(controls, functional);

      break;
    case 'assets-and-tweens': {
      const { Play, manifest } = await (functional
        ? import('../../samples/assets-and-tweens-functional')
        : import('../../samples/assets-and-tweens'));

      const app = await openScene(controls, Play, { assets: { ...manifest, textures: { pilot } }, still: true });

      // The harness holds RAF until the loader clears. The queued ticker draws
      // the starting pose again before restoring normal speed.
      requestAnimationFrame(() => {
        app.pixi.ticker.speed = 1;
      });

      break;
    }
    case 'sound':
      await openSound(controls, functional);

      break;
    case 'optional-3d': {
      const [{ startBeacon }, { default: modelUrl }] = await Promise.all([
        import('../../samples/optional-3d'),
        import('../art/signal-beacon.gltf?url'),
        import('../beacon-uniforms.mjs'),
      ]);
      const app = await startBeacon(controls.mount, modelUrl, controls.report);

      own(app, controls.lifetime);

      break;
    }
  }
}
