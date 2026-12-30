import { expect, test } from '@playwright/test';

type Host = {
  destroy: () => void;
};

test('browser host releases the app and calls onExit once when step stops or throws', async ({ page }) => {
  await page.route('**/host-test', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script src="./odin.js"></script><canvas tabindex="0" width="320" height="200"></canvas>',
    }),
  );

  await page.goto('./host-test');

  const result = await page.evaluate(async () => {
    const hostPath = './pixora-web/host.mjs';
    const { runWeb } = await import(hostPath);
    const instantiate = WebAssembly.instantiate;
    const canvas = document.querySelector('canvas')!;
    const outcomes = [];

    for (const kind of ['stop', 'throw', 'destroy']) {
      const failure = new Error('synthetic step failure');
      let closeCalls = 0;
      let steps = 0;
      let exits = 0;
      let matched = false;
      let uncaught = 0;
      let appRunning: (() => boolean) | undefined;

      Object.defineProperty(WebAssembly, 'instantiate', {
        value: async (source: BufferSource, imports: WebAssembly.Imports) => {
          const { instance, module } = await instantiate(source, imports);
          const close = instance.exports['close'];
          const running = imports['pixora']?.['running'];

          if (typeof close !== 'function' || typeof running !== 'function') {
            throw new Error('Missing lifecycle hooks');
          }

          appRunning = () => Boolean(running());

          Object.defineProperty(instance, 'exports', {
            value: {
              ...instance.exports,
              step: () => {
                steps++;

                if (kind === 'throw') {
                  throw failure;
                }

                return kind === 'destroy';
              },
              test_close: (...args: unknown[]) => {
                closeCalls++;
                close(...args);
              },
            },
          });

          return { instance, module };
        },
      });
      const suppressTestFailure = (event: ErrorEvent) => {
        if (!(event.error === failure)) {
          return;
        }

        uncaught++;
        event.preventDefault();
      };

      window.addEventListener('error', suppressTestFailure);
      const host: Host = await runWeb({
        canvas,
        wasm: './workbench.wasm',
        exports: { destroy: 'test_close' },
        onExit: (error?: unknown) => {
          exits++;
          matched = error === (kind === 'throw' ? failure : undefined);
        },
      });

      if (kind === 'destroy') {
        host.destroy();
      }

      await new Promise((resolve) => requestAnimationFrame(resolve));

      const automatic = {
        closeCalls,
        exits,
        matched,
        running: appRunning?.(),
        probes: document.querySelectorAll('div').length,
      };

      host.destroy();
      host.destroy();

      await new Promise((resolve) => requestAnimationFrame(resolve));

      outcomes.push({ ...automatic, closeCallsAfterDestroy: closeCalls, exitsAfterDestroy: exits, steps, uncaught });
      window.removeEventListener('error', suppressTestFailure);
    }

    WebAssembly.instantiate = instantiate;

    return outcomes;
  });

  const exited = {
    closeCalls: 1,
    exits: 1,
    matched: true,
    running: false,
    probes: 0,
    closeCallsAfterDestroy: 1,
    exitsAfterDestroy: 1,
    uncaught: 0,
  };

  expect(result).toEqual([
    { ...exited, steps: 1 },
    { ...exited, steps: 1 },
    { ...exited, steps: 0 },
  ]);
});
