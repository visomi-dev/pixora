import 'pixi.js/unsafe-eval';

import { createApp, type Scene, Scope, signal, type ReadonlySignal } from 'pixora';

const motion = '(prefers-reduced-motion: reduce)';

function webglAvailable(): boolean {
  const probe = document.createElement('canvas');
  const context = probe.getContext('webgl2') ?? probe.getContext('webgl');

  context?.getExtension('WEBGL_lose_context')?.loseContext();

  return context !== null;
}

export async function mountScene<Payload>(
  element: HTMLElement,
  lifetime: AbortSignal,
  scene: new () => Scene<Payload>,
  payload: (scope: Scope, reduced: ReadonlySignal<boolean>, redraw: () => void) => NoInfer<Payload>,
  connect?: (scope: Scope) => void,
): Promise<void> {
  const mount = element.querySelector<HTMLElement>('.scene-mount');

  if (!mount || !webglAvailable() || lifetime.aborted) {
    return;
  }

  const scope = new Scope();
  const controller = new AbortController();

  scope.onDestroy(() => controller.abort());
  const dispose = () => scope.dispose();

  lifetime.addEventListener('abort', dispose, { once: true });
  scope.onDestroy(() => lifetime.removeEventListener('abort', dispose));

  try {
    const app = await createApp<{ landing: unknown }>({ mount, renderer: { preference: 'webgl', antialias: true } });

    scope.onDestroy(app.destroy);

    if (scope.disposed) {
      return;
    }

    const { ticker, canvas, renderer } = app.pixi;
    const resize = renderer.resize.bind(renderer);

    let resolutionCap = 2;

    // Pixora re-applies native DPR on resize. Keep the selected cap at the renderer boundary.
    renderer.resize = (width, height, resolution = renderer.resolution) =>
      resize(width, height, Math.min(resolution, resolutionCap));
    renderer.resize(mount.clientWidth, mount.clientHeight, devicePixelRatio);
    renderer.events.autoPreventDefault = false;
    canvas.setAttribute('aria-hidden', 'true');
    ticker.maxFPS = 60;

    const preference = matchMedia(motion);
    const reduced = signal(preference.matches);
    let visible = false;
    let ready = false;
    let pendingFrame = 0;
    let skipFrame = true;
    let elapsed = 0;
    let frames = 0;
    let longest = 0;

    function measureFrame() {
      if (!ticker.started || !visible || document.hidden) {
        return;
      }

      if (skipFrame) {
        skipFrame = false;

        return;
      }

      const interval = Math.min(ticker.elapsedMS, 100);

      elapsed += interval;
      frames++;
      longest = Math.max(longest, interval);

      if (elapsed - longest < 2000) {
        return;
      }

      ticker.remove(measureFrame);

      // Ignore the longest interval so a single stall cannot downshift the renderer.
      if ((elapsed - longest) / (frames - 1) <= 28 || renderer.resolution <= 1.5) {
        return;
      }

      resolutionCap = 1.5;
      renderer.resize(renderer.screen.width, renderer.screen.height);
    }

    function renderOnce(time: number) {
      const maxFPS = ticker.maxFPS;

      // An explicit redraw must run even when it falls inside the live ticker's frame interval.
      ticker.maxFPS = 0;

      try {
        ticker.lastTime = time - 17;
        ticker.update(time);
      } finally {
        ticker.maxFPS = maxFPS;
      }
    }

    function renderRedraw(time: number) {
      pendingFrame = 0;
      // A stopped Pixora ticker still supports a single update and render for input or resize.
      renderOnce(time);
    }

    function redraw() {
      if (!ready || ticker.started || pendingFrame || document.hidden) {
        return;
      }

      pendingFrame = requestAnimationFrame(renderRedraw);
    }

    function sync() {
      if (!ready) {
        return;
      }

      const running = visible && !document.hidden && !reduced.value;

      if (running && !ticker.started) {
        skipFrame = true;
        ticker.start();
      } else if (!running) {
        ticker.stop();
      }

      element.dataset['running'] = String(running);

      if (visible) {
        redraw();
      }
    }

    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    });

    observer.observe(element);
    scope.onDestroy(() => observer.disconnect());

    const resizeObserver = new ResizeObserver(redraw);

    resizeObserver.observe(mount);
    scope.onDestroy(() => resizeObserver.disconnect());
    scope.onDestroy(() => cancelAnimationFrame(pendingFrame));

    const { signal: abort } = controller;

    document.addEventListener('visibilitychange', sync, { signal: abort });
    preference.addEventListener(
      'change',
      () => {
        reduced.value = preference.matches;
        sync();
      },
      { signal: abort },
    );
    canvas.addEventListener(
      'webglcontextlost',
      (event) => {
        event.preventDefault();
        dispose();
      },
      { signal: abort },
    );

    scope.onDestroy(() => {
      delete element.dataset['ready'];
      delete element.dataset['running'];
    });

    app.scenes.register('landing', scene);

    await app.scenes.goTo('landing', payload(scope, reduced, redraw));

    if (scope.disposed) {
      return;
    }

    ticker.stop();
    renderOnce(performance.now());
    ticker.add(measureFrame);
    ready = true;
    connect?.(scope);
    element.dataset['ready'] = '';
    sync();
  } catch {
    dispose();
  }
}
