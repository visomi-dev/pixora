import { loaderSettled } from '../loader';

import type { Example } from './catalog';
import { gateFrames } from './frame-clock';

const root = document.body;
const name = root.dataset['example'] as Example;
const oneShot = name === 'assets-and-tweens';
const restart = document.querySelector<HTMLButtonElement>('#restart')!;
const motion = document.querySelector<HTMLButtonElement>('#motion');
const output = document.querySelector<HTMLElement>('#console');
const mount = document.querySelector<HTMLElement>('#game');
const loader = document.querySelector<HTMLElement>('#loader')!;
const status = document.querySelector<HTMLElement>('#status')!;
const lifetime = new AbortController();
const holdFrames = gateFrames();
let visible = false;
let paused = false;
let started = false;
let drawn = false;
let loadTimer = 0;

function report(message: string) {
  status.textContent = message;
}

function fail(message = 'This example could not run. Try restarting it.') {
  if (lifetime.signal.aborted) {
    return;
  }

  root.dataset['state'] = 'failed';
  report(message);
  loader.hidden = true;
  lifetime.abort();

  for (const control of root.querySelectorAll<HTMLButtonElement>('.controls button:not(#restart)')) {
    control.disabled = true;
  }
}

function sync() {
  holdFrames(!visible || paused || (drawn && !loader.hidden) || document.hidden || lifetime.signal.aborted);
  window.clearTimeout(loadTimer);

  if (visible && !document.hidden && root.dataset['state'] === 'loading') {
    loadTimer = window.setTimeout(fail, 30000);
  }
}

function setPaused(value: boolean) {
  paused = value;

  if (motion) {
    motion.textContent = paused ? 'Play' : 'Pause';
    motion.hidden = oneShot && !paused;
  }

  sync();
}

if (history.state?.restartExample) {
  history.replaceState(null, '');
  restart.focus({ preventScroll: true });
}

restart.addEventListener('click', () => {
  if (document.activeElement === restart) {
    history.replaceState({ restartExample: true }, '');
  }

  location.reload();
});

if (output) {
  const log = console.log;

  console.log = (...messages: unknown[]) => {
    log(...messages);
    const lines = output.textContent.split('\n').slice(-20);

    output.textContent = [...lines, messages.map(String).join(' ')].filter(Boolean).join('\n');
    output.scrollTop = output.scrollHeight;
  };
  lifetime.signal.addEventListener(
    'abort',
    () => {
      console.log = log;
    },
    { once: true },
  );
}

const logError = console.error;

console.error = (...messages: unknown[]) => {
  logError(...messages);

  if (messages[0] === 'Pixora frame error') {
    queueMicrotask(() => fail());
  }
};
lifetime.signal.addEventListener(
  'abort',
  () => {
    console.error = logError;
  },
  { once: true },
);

async function start() {
  root.dataset['state'] = 'loading';
  loader.hidden = false;
  report('Loading example…');
  sync();

  try {
    if (name !== 'signals' && mount) {
      const probe = document.createElement('canvas');
      const gl = probe.getContext('webgl2') ?? probe.getContext('webgl');

      if (!gl) {
        fail('WebGL is unavailable. This example needs WebGL.');

        return;
      }

      gl.getExtension('WEBGL_lose_context')?.loseContext();
      const { runSample } = await import('./run-sample');

      lifetime.signal.throwIfAborted();

      await runSample(name, root.dataset['form'] === 'function', {
        mount,
        report,
        fail,
        lifetime: lifetime.signal,
      });
    } else {
      await import('../../samples/signals');
    }

    lifetime.signal.throwIfAborted();
    // Scene entry and its first draw need RAF. Freeze only once they have finished.
    drawn = true;
    sync();

    if (motion) {
      setPaused(matchMedia('(prefers-reduced-motion: reduce)').matches);
      motion.disabled = false;
    }

    await loaderSettled(loader);

    lifetime.signal.throwIfAborted();
    loader.hidden = true;
    report('');
    root.dataset['state'] = 'ready';

    sync();
  } catch (error) {
    if (lifetime.signal.aborted) {
      return;
    }

    console.error('Live example failed to start', error);
    fail();
  }
}

const visibility = new IntersectionObserver(([entry]) => {
  visible = entry.isIntersecting;
  sync();

  if (!visible || started) {
    return;
  }

  started = true;
  void start();
});

// The midpoint reaches the viewport once half the body is visible. In a shorter
// viewport it can still intersect, even when half the body would never fit.
visibility.observe(document.querySelector('#stage-center')!);

const options = { signal: lifetime.signal };

lifetime.signal.addEventListener(
  'abort',
  () => {
    visibility.disconnect();
    sync();
  },
  { once: true },
);
motion?.addEventListener(
  'click',
  () => {
    setPaused(!paused);

    if (oneShot) {
      restart.focus({ preventScroll: true });
    }
  },
  options,
);
mount?.addEventListener('webglcontextlost', () => fail('The WebGL context was lost. Try restarting the example.'), {
  ...options,
  capture: true,
});
document.addEventListener('visibilitychange', sync, options);
window.addEventListener('error', () => fail(), options);
window.addEventListener('unhandledrejection', () => fail(), options);
window.addEventListener('pagehide', () => lifetime.abort(), { once: true });
window.addEventListener('pageshow', (event) => {
  if (event.persisted) {
    location.reload();
  }
});
