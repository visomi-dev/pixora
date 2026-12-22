const lifetime = new AbortController();

addEventListener(
  'pagehide',
  (event) => {
    if (!event.persisted) {
      lifetime.abort();
    }
  },
  { signal: lifetime.signal },
);

for (const button of document.querySelectorAll<HTMLButtonElement>('button[data-copy]')) {
  const source = document.getElementById(button.dataset['copy'] ?? '');
  const status = button.nextElementSibling;

  if (!source || !status) {
    continue;
  }

  button.hidden = false;
  let reset: number | undefined;

  const copyText = async () => {
    clearTimeout(reset);

    try {
      await navigator.clipboard.writeText(source.textContent ?? '');

      status.textContent = button.dataset['copied'] ?? '';
    } catch {
      getSelection()?.selectAllChildren(source);
      status.textContent = button.dataset['fallback'] ?? '';
    }
    reset = window.setTimeout(() => {
      status.textContent = '';
    }, 2200);
  };

  button.addEventListener(
    'click',
    () => {
      void copyText();
    },
    { signal: lifetime.signal },
  );
  lifetime.signal.addEventListener('abort', () => clearTimeout(reset), { once: true });
}

function afterPaint(load: () => void) {
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (window.requestIdleCallback) {
        window.requestIdleCallback(load, { timeout: 1000 });
      } else {
        setTimeout(load, 0);
      }
    }),
  );
}

for (const element of document.querySelectorAll<HTMLElement>('[data-scene]')) {
  const harbor = element.dataset['scene'] === 'harbor';
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting) {
        return;
      }

      observer.disconnect();
      const loadWhenIdle = () =>
        afterPaint(() => {
          if (lifetime.signal.aborted) {
            return;
          }

          const load = harbor
            ? import('./scenes/harbor').then((module) => module.mountHarbor(element, lifetime.signal))
            : import('./scenes/signals-stage').then((module) => module.mountSignals(element, lifetime.signal));

          // The server-rendered poster and content also cover failed chunk requests.
          void load.catch(() => undefined);
        });

      if (harbor) {
        const poster = element.querySelector('img');

        void poster?.decode().then(loadWhenIdle, loadWhenIdle);
      } else {
        loadWhenIdle();
      }
    },
    { rootMargin: harbor ? '0px' : '300px' },
  );

  observer.observe(element);
  lifetime.signal.addEventListener('abort', () => observer.disconnect(), { once: true });
}
