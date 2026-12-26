import 'pixi.js/unsafe-eval';

import { AssetRegistry, DestroyRef, effect, Scope } from 'pixora';

import { createGame } from './app/game';
import { loaderSettled } from './app/harbor/loader';
import { Navigation } from './app/harbor/navigation';
import { TITLE } from './app/shared/settings';

import './style.css';

const mount = document.querySelector<HTMLElement>('#game')!;
const loading = document.querySelector<HTMLElement>('#loading')!;
const progress = loading.querySelector('progress')!;

document.title = TITLE;

try {
  const app = await createGame(mount, navigator.maxTouchPoints > 0);
  const nav = app.injector.get<Navigation>(Navigation);
  const lifetime = new Scope();
  const registry = app.injector.get<AssetRegistry>(AssetRegistry);
  const { canvas } = app.pixi;
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const focus = () => canvas.focus({ preventScroll: true });
  const pause = () => void nav.pause();

  canvas.setAttribute('aria-label', TITLE);
  app.injector.get<Pick<Scope, 'onDestroy'>>(DestroyRef).onDestroy(() => lifetime.dispose());
  lifetime.onDestroy(() => listeners.abort());
  lifetime.run(() => {
    effect(() => {
      progress.value = registry.progress.value;
    });
    effect(() => {
      const error = nav.error.value;

      const ready = app.scenes.stack.value.length > 0 && !error;
      let current = true;

      if (ready) {
        void loaderSettled(loading).then(() => {
          if (current) {
            loading.hidden = true;
          }
        });
      } else {
        loading.hidden = false;
      }

      if (error) {
        loading.textContent = error;
      }

      return () => {
        current = false;
      };
    });
  });

  window.addEventListener('blur', pause, options);
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) {
        pause();
      }
    },
    options,
  );
  window.addEventListener(
    'pagehide',
    ({ persisted }) => {
      if (!persisted) {
        app.destroy();
      }
    },
    options,
  );
  canvas.addEventListener('pointerdown', focus, options);
  mount.addEventListener(
    'keydown',
    (event) => {
      // Enter and Space belong to the focused button. Navigation shortcuts work from either focus target.
      if (
        event.target instanceof HTMLButtonElement &&
        !event.repeat &&
        ['Escape', 'KeyI', 'KeyP'].includes(event.code)
      ) {
        nav.shortcut(event.code);
      }
    },
    options,
  );

  await nav.go('menu');

  focus();
} catch (error) {
  loading.textContent = 'The harbor could not open. Reload to try again.';
  console.error(error);
}
