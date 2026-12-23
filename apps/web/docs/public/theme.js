(() => {
  const key = 'pixora.theme';
  const selector = 'button[data-theme-switcher]';
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  const motion = matchMedia('(prefers-reduced-motion: no-preference)');
  let storage;
  let preference;
  let transition = 0;

  function readPreference(value) {
    return value === 'light' || value === 'dark' ? value : undefined;
  }

  try {
    storage = window.localStorage;
    preference = readPreference(storage.getItem(key));
  } catch {
    // Fall back to the system preference if storage is unavailable.
  }

  function applyTheme(animate = false) {
    const dark = preference === undefined ? system.matches : preference === 'dark';

    if (animate && motion.matches && dark !== root.classList.contains('dark')) {
      const currentTransition = ++transition;

      root.dataset.themeTransition = '';
      requestAnimationFrame(async () => {
        // Let the browser finish the CSS effects even if a busy frame delays their start.
        const animations = document
          .getAnimations()
          .filter(
            (animation) =>
              animation instanceof CSSTransition ||
              (animation instanceof CSSAnimation && animation.animationName.startsWith('ui-theme-')),
          );

        await Promise.allSettled(animations.map((animation) => animation.finished));

        if (currentTransition === transition) {
          delete root.dataset.themeTransition;
        }
      });
    }

    root.classList.toggle('dark', dark);
    root.classList.toggle('light', !dark);

    for (const control of document.querySelectorAll(selector)) {
      control.setAttribute('aria-pressed', String(dark));
    }
  }

  applyTheme();
  document.addEventListener(
    'DOMContentLoaded',
    () => {
      applyTheme();
      for (const control of document.querySelectorAll(selector)) {
        control.disabled = false;
      }

      system.addEventListener('change', () => applyTheme(true));
      window.addEventListener('storage', (event) => {
        if (event.storageArea !== storage || (event.key !== key && event.key !== null)) {
          return;
        }

        preference = readPreference(event.newValue);
        applyTheme(true);
      });
      document.addEventListener('click', (event) => {
        if (!(event.target instanceof Element && event.target.closest(selector))) {
          return;
        }

        preference = root.classList.contains('dark') ? 'light' : 'dark';

        try {
          storage?.setItem(key, preference);
        } catch {
          // Theme changes remain usable when storage is blocked.
        }
        applyTheme(true);
      });
    },
    { once: true },
  );
})();
