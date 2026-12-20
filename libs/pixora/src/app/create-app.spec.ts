import { expect, test, vi } from 'vitest';

import { disconnect, mountFixture, nextFrame, pixiCalls, resize, rootOf } from '../../test/app-fixture.js';
import { AppTicker, ContainerObject, createApp, Scene, SceneManager, signal, Viewport } from '../index.js';

test('prefers WebGPU, retries with WebGL2 preferred, and owns the canvas and ticker', async () => {
  const { mount, canvases, mounted } = mountFixture();

  pixiCalls.init.mockImplementationOnce(() => {
    throw new Error('WebGPU unavailable');
  });

  const app = await createApp({ mount, renderer: { background: 0x112233, antialias: true } });

  expect(pixiCalls.init.mock.calls.map(([options]) => options.preference)).toEqual([['webgpu'], ['webgl']]);
  expect(pixiCalls.init).toHaveBeenLastCalledWith(
    expect.objectContaining({ preferWebGLVersion: 2, autoStart: false, background: 0x112233, antialias: true }),
  );
  expect(canvases[0].remove).toHaveBeenCalledOnce();
  expect([...mounted]).toEqual([app.pixi.canvas]);
  expect(app.injector.get(Viewport)).toBe(app.viewport);
  expect(app.injector.get(AppTicker)).toBe(app.pixi.ticker);
  expect(app.injector.get(SceneManager)).toBe(app.scenes);
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledOnce();

  app.destroy();
  app.destroy();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(pixiCalls.destroy).toHaveBeenCalledOnce();
  expect(cancelAnimationFrame).toHaveBeenCalled();
  expect(mounted.size).toBe(0);
});

test('reports a pinned renderer failure and removes its canvas', async () => {
  const { mount, canvases, mounted } = mountFixture();
  const failure = new Error('WebGPU initialization error');

  pixiCalls.init.mockImplementationOnce(() => {
    throw failure;
  });

  const result = createApp({ mount, renderer: { preference: 'webgpu' } });

  await expect(result).rejects.toThrow(/tried webgpu/);

  await expect(result).rejects.toHaveProperty('cause.errors.0.cause', failure);

  expect(pixiCalls.init).toHaveBeenCalledOnce();
  expect(canvases[0].remove).toHaveBeenCalledOnce();
  expect(mounted.size).toBe(0);
});

test('cleans up after a failure mounting the initialized canvas', async () => {
  const { mount, appendChild, mounted } = mountFixture();

  appendChild.mockImplementationOnce((canvas) => {
    mounted.add(canvas);

    throw new Error('mount failed');
  });

  await expect(createApp({ mount })).rejects.toThrow(/mount failed/);

  expect(mounted.size).toBe(0);
  expect(disconnect).toHaveBeenCalledOnce();
  expect(pixiCalls.destroy).toHaveBeenCalledOnce();
  expect(requestAnimationFrame).not.toHaveBeenCalled();
});

test('fits and centers the scene root on the next frame, keeping object transforms and scene identity', async () => {
  const { mount, view } = mountFixture(800, 300, 2);
  const app = await createApp<{ play: undefined }>({ mount, viewport: { mode: 'fit', width: 320, height: 200 } });
  const x = signal(24);

  class Play extends Scene {
    override onInit() {
      this.add(ContainerObject, { inputs: { x } });
    }
  }

  app.scenes.register('play', Play);

  const transition = app.scenes.goTo('play');

  nextFrame(app);

  await transition;

  const root = rootOf(app);
  const [scene] = root.children;
  const [marker] = scene.children;

  expect(root.position).toMatchObject({ x: 160, y: 0 });
  expect(root.mask).toBeTruthy();
  expect(marker.x).toBe(24);
  expect(app.viewport.size.value).toEqual({ width: 320, height: 200 });
  expect(app.viewport.scale.value).toBe(1.5);
  expect(app.viewport.orientation.value).toBe('landscape');

  resize(200, 400);
  resize(320, 500);
  expect(app.viewport.orientation.value).toBe('landscape');
  nextFrame(app);
  expect(app.viewport.orientation.value).toBe('portrait');
  expect(app.viewport.scale.value).toBe(1);
  expect(root.position).toMatchObject({ x: 0, y: 150 });
  expect(root.children[0]).toBe(scene);
  expect(scene.scale).toMatchObject({ x: 1, y: 1 });
  expect(marker.x).toBe(24);
  expect(pixiCalls.resize).toHaveBeenLastCalledWith(320, 500, 2);

  view.devicePixelRatio = 1.25;
  nextFrame(app);
  expect(pixiCalls.resize).toHaveBeenLastCalledWith(320, 500, 1.25);
  app.destroy();
});

test('handles a collapsed mount in resize mode and recovers on the next frame', async () => {
  const { mount } = mountFixture(0, 0);
  const app = await createApp({ mount });

  expect(app.viewport.size.value).toEqual({ width: 0, height: 0 });
  expect(app.viewport.scale.value).toBe(1);
  expect(pixiCalls.resize).toHaveBeenLastCalledWith(1, 1, 1);
  nextFrame(app);
  expect(pixiCalls.render).not.toHaveBeenCalled();

  resize(400, 200);
  nextFrame(app);
  expect(app.pixi.canvas.hidden).toBe(false);
  expect(app.viewport.size.value).toEqual({ width: 400, height: 200 });
  expect(pixiCalls.render).toHaveBeenCalledOnce();
  app.destroy();
});

test('rejects invalid fit dimensions before initializing PixiJS', async () => {
  const { mount } = mountFixture();

  await expect(createApp({ mount, viewport: { mode: 'fit', width: 0, height: 20 } })).rejects.toThrow(/positive/);

  expect(pixiCalls.init).not.toHaveBeenCalled();
});

test('updates with capped deltaMS and flushes bindings before the first and later renders despite update errors', async () => {
  const { mount } = mountFixture();
  const failure = new Error('update failed');
  const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const positions: number[] = [];
  const deltas: number[] = [];
  const app = await createApp<{ play: undefined }>({ mount });

  class Broken extends ContainerObject {
    override onUpdate() {
      throw failure;
    }
  }

  class Moving extends ContainerObject {
    override onUpdate(dt: number) {
      deltas.push(dt);
      position.value += dt;
    }
  }

  const position = signal(30);

  class Play extends Scene {
    override onInit() {
      this.add(Broken);
      this.add(Moving, { inputs: { x: position } });
    }
  }

  pixiCalls.render.mockImplementation(() => positions.push(rootOf(app).children[0].children[1].x));
  app.scenes.register('play', Play);

  const transition = app.scenes.goTo('play');

  app.pixi.ticker.minFPS = 20;
  nextFrame(app, 200);

  await transition;

  nextFrame(app, 10);

  expect(deltas).toEqual([50, 10]);
  expect(positions).toEqual([80, 90]);
  expect(report.mock.calls).toEqual([
    ['Pixora frame error', failure],
    ['Pixora frame error', failure],
  ]);
  app.destroy();
});
