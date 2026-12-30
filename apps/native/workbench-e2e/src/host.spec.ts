import { expect, test } from '@playwright/test';

type Host = {
  destroy: () => void;
};

test.beforeEach(async ({ page }) => {
  await page.route('**/host-test', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><script src="./odin.js"></script><canvas tabindex="0" width="320" height="200"></canvas>',
    }),
  );

  await page.goto('./host-test');
});

test('browser host releases the app and calls onExit once when step stops or throws', async ({ page }) => {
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

test('rendering imports read fresh WASM memory after growth', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const hostPath = './pixora-web/host.mjs';
    const { runWeb } = await import(hostPath);
    const canvas = document.querySelector('canvas')!;
    const gl = canvas.getContext('webgl2', { stencil: true })!;
    const instantiate = WebAssembly.instantiate;
    const outcomes: Record<string, unknown> = {};

    Object.defineProperty(WebAssembly, 'instantiate', {
      value: async (source: BufferSource, imports: WebAssembly.Imports) => {
        const { instance, module } = await instantiate(source, imports);
        const api = instance.exports;
        const memory = api['memory'] as WebAssembly.Memory;
        const draw = imports['pixora'] as Record<string, (...args: number[]) => number>;

        function afterGrowth(name: string, run: (pointer: number) => unknown) {
          // Seed the old views before growing independently for each import.
          draw['upload_mesh'](0, 0, 0, 0);
          const pointer = memory.grow(1) * 65536;

          try {
            outcomes[name] = run(pointer);
          } catch (error) {
            outcomes[name] = String(error);
          }
        }

        Object.defineProperty(instance, 'exports', {
          value: {
            ...api,
            step(seconds: number, context: number) {
              (api['step'] as (seconds: number, context: number) => void)(seconds, context);

              afterGrowth('texture', (pointer) => {
                new Uint32Array(memory.buffer, pointer, 5).set([pointer + 20, 1, 1, 1, 1]);
                new Uint8Array(memory.buffer, pointer + 20, 4).set([255, 0, 0, 255]);
                const uniform = gl.uniform1i.bind(gl);
                let mode = -1;

                gl.uniform1i = (location, value) => {
                  mode = value;
                  uniform(location, value);
                };

                try {
                  draw['use_texture'](999, pointer, 1);
                } finally {
                  gl.uniform1i = uniform;
                }

                return mode === 1;
              });

              draw['begin_layer']();
              afterGrowth('bounds', (pointer) => {
                new Float32Array(memory.buffer, pointer, 4).set([0, 0, 10, 10]);

                return draw['prepare_layer'](pointer);
              });

              // Prepare a valid layer even when the bounds assertion above fails.
              const bounds = memory.buffer.byteLength - 65536;

              draw['upload_mesh'](0, 0, 0, 0);
              draw['prepare_layer'](bounds);
              afterGrowth('matrix', (pointer) => {
                new Float32Array(memory.buffer, pointer, 20).fill(1);
                draw['apply_filter'](2, 1, pointer);

                return gl.getError() === gl.NO_ERROR;
              });
              afterGrowth('blur', (pointer) => {
                const spacings: number[] = [];
                const uniform = gl.uniform2f.bind(gl);

                new Float32Array(memory.buffer, pointer, 4).set([4, 2, 1, 0.5]);
                gl.uniform2f = (location, x, y) => {
                  spacings.push(x || y);
                  uniform(location, x, y);
                };

                try {
                  draw['apply_blur'](pointer);
                } finally {
                  gl.uniform2f = uniform;
                }

                return spacings.length === 8 && spacings.every((value) => Number.isFinite(value) && value > 0);
              });
              draw['end_layer']();

              return false;
            },
          },
        });

        return { instance, module };
      },
    });

    try {
      await new Promise<void>((resolve, reject) => {
        runWeb({
          canvas,
          wasm: './workbench.wasm',
          onExit: (error?: unknown) => (error ? reject(error) : resolve()),
        }).catch(reject);
      });
    } finally {
      WebAssembly.instantiate = instantiate;
    }

    return outcomes;
  });

  expect(result).toEqual({ texture: true, bounds: true, matrix: true, blur: true });
});
