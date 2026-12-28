import { Text } from 'pixi.js';
import { expect, test, vi } from 'vitest';

import {
  disconnect,
  mountFixture,
  nextFrame,
  pixiCalls,
  resize,
  resizeObservations,
  rootOf,
  stubTextCanvas,
} from '../../test/app-fixture';
import {
  AppTicker,
  Button,
  ContainerObject,
  createApp,
  defineScene,
  inject,
  Label,
  Layout,
  type LayoutItem,
  onInit,
  Scene,
  SceneManager,
  signal,
  TextObject,
  Viewport,
} from '../index';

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
  expect(app.viewport.safeArea.value).toEqual({ x: 0, y: 0, width: 640, height: 480 });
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
  const { mount, appendChild, mounted, probes } = mountFixture();

  appendChild.mockImplementationOnce((canvas) => {
    mounted.add(canvas);

    throw new Error('mount failed');
  });

  await expect(createApp({ mount })).rejects.toThrow(/mount failed/);

  expect(mounted.size).toBe(0);
  expect(probes.size).toBe(0);
  expect(disconnect).toHaveBeenCalledOnce();
  expect(pixiCalls.destroy).toHaveBeenCalledOnce();
  expect(requestAnimationFrame).not.toHaveBeenCalled();
});

test('measures resize-mode insets in logical units and publishes mount changes on the next frame', async () => {
  const { mount, canvasRect, insets } = mountFixture(375, 812, 2);

  Object.assign(insets, { paddingLeft: '40px', paddingRight: '20px', paddingTop: '59px', paddingBottom: '30px' });

  const app = await createApp({ mount });
  const initial = app.viewport.safeArea.value;

  expect(initial).toEqual({ x: 40, y: 59, width: 315, height: 723 });
  Object.assign(canvasRect, { width: 300, height: 400 });
  resize(300, 400);
  expect(app.viewport.safeArea.value).toBe(initial);

  nextFrame(app);
  expect(app.viewport.size.value).toEqual({ width: 300, height: 400 });
  expect(app.viewport.safeArea.value).toEqual({ x: 40, y: 59, width: 260, height: 341 });
  app.destroy();
});

test('publishes late insets from a probe resize without changing the logical or renderer size', async () => {
  const { mount, insets, probes } = mountFixture(375, 812);
  const app = await createApp({ mount });
  const size = app.viewport.size.value;
  const initial = app.viewport.safeArea.value;
  const [probe] = probes;

  expect(initial).toEqual({ x: 0, y: 0, width: 375, height: 812 });
  expect(resizeObservations.get(probe)?.box).toBe('border-box');

  Object.assign(insets, { paddingTop: '59px', paddingBottom: '34px' });
  nextFrame(app);
  expect(app.viewport.safeArea.value).toBe(initial);

  resizeObservations.get(probe)?.notify(0, 0);
  expect(app.viewport.safeArea.value).toBe(initial);
  nextFrame(app);
  expect(app.viewport.safeArea.value).toEqual({ x: 0, y: 59, width: 375, height: 719 });
  expect(app.viewport.size.value).toBe(size);
  expect(pixiCalls.resize).toHaveBeenCalledOnce();

  app.destroy();
  expect(resizeObservations.has(probe)).toBe(false);
});

test('accounts for letterbox bars that partly or fully absorb fit-mode insets', async () => {
  const { mount, insets } = mountFixture(800, 300, 3);

  Object.assign(insets, { paddingLeft: '240px', paddingRight: '180px', paddingTop: '30px' });

  const app = await createApp({ mount, viewport: { mode: 'fit', width: 200, height: 150 } });

  expect(app.viewport.safeArea.value).toEqual({ x: 20, y: 15, width: 180, height: 135 });
  app.destroy();
});

test('uses only the overlap between the canvas and window safe area, clamping disjoint rectangles', async () => {
  const { mount, view, canvasRect, insets } = mountFixture(300, 180);

  Object.assign(view, { innerWidth: 450, innerHeight: 320 });
  Object.assign(canvasRect, { left: 75, top: 60 });
  Object.assign(insets, { paddingLeft: '40px', paddingRight: '40px', paddingTop: '42px', paddingBottom: '20px' });

  const app = await createApp({ mount });

  expect(app.viewport.safeArea.value).toEqual({ x: 0, y: 0, width: 300, height: 180 });
  Object.assign(insets, { paddingLeft: '380px', paddingTop: '250px' });
  view.dispatchEvent(new Event('resize'));
  nextFrame(app);
  expect(app.viewport.safeArea.value).toEqual({ x: 300, y: 180, width: 0, height: 0 });
  app.destroy();
});

test('removes the safe-area probe and window and screen orientation listeners on destruction', async () => {
  const { mount, view, probes } = mountFixture();
  const orientation = new EventTarget();

  Object.assign(view, { screen: { orientation } });

  const windowOn = vi.spyOn(view, 'addEventListener');
  const windowOff = vi.spyOn(view, 'removeEventListener');
  const orientationOn = vi.spyOn(orientation, 'addEventListener');
  const orientationOff = vi.spyOn(orientation, 'removeEventListener');
  const app = await createApp({ mount });

  expect(probes.size).toBe(1);
  expect(windowOn.mock.calls).toEqual([['resize', expect.any(Function)]]);
  expect(orientationOn.mock.calls).toEqual([['change', expect.any(Function)]]);
  app.destroy();
  expect(probes.size).toBe(0);
  expect(windowOff.mock.calls).toEqual(windowOn.mock.calls);
  expect(orientationOff.mock.calls).toEqual(orientationOn.mock.calls);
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
  expect(app.viewport.safeArea.value).toEqual({ x: 0, y: 0, width: 320, height: 200 });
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

test('fits owned text and button captions at viewport pixel density without changing logical layout', async () => {
  stubTextCanvas();

  const { mount, view } = mountFixture(480, 300);
  const app = await createApp<{ play: undefined }>({ mount, viewport: { mode: 'fit', width: 320, height: 200 } });

  let title!: Text;
  let display!: Text;
  let caption: Text | undefined;
  let item!: LayoutItem;

  app.scenes.register(
    'play',
    defineScene((host) => {
      const layout = inject(Layout);

      onInit(() => {
        const label = host.add(Label, { inputs: { text: 'First second third', style: { fontSize: 12 } } });
        const button = host.add(Button, { inputs: { label: 'Play', onTap: () => undefined } });

        title = host.add(TextObject, { inputs: { text: 'Title' } }).display;
        display = label.display;
        caption = button.display.children.find((child): child is Text => child instanceof Text);
        item = layout.root(host).add(label, { width: 35, anchor: { x: 'center' } });
      });
    }),
  );

  const transition = app.scenes.goTo('play');

  nextFrame(app);

  await transition;

  expect(caption?.text).toBe('Play');

  const { width, height } = display.bounds;
  const rect = item.rect;
  const resolutions = () => [title.resolution, display.resolution, caption?.resolution];

  expect(display.style.wordWrapWidth).toBe(35);
  expect(rect).toMatchObject({ x: 142.5, width: 35, height });
  expect(resolutions()).toEqual([1.5, 1.5, 1.5]);

  const setResolution = vi.spyOn(display, 'resolution', 'set');

  resize(560, 350);
  resize(568, 355);
  nextFrame(app);
  expect(resolutions()).toEqual([1.775, 1.775, 1.775]);
  expect(setResolution).toHaveBeenCalledTimes(1);

  resize(600, 355);
  nextFrame(app);
  expect(setResolution).toHaveBeenCalledTimes(1);

  view.devicePixelRatio = 2;
  nextFrame(app);
  expect(resolutions()).toEqual([3.55, 3.55, 3.55]);

  resize(320, 200);
  nextFrame(app);
  expect(resolutions()).toEqual([2, 2, 2]);
  expect(display.bounds).toMatchObject({ width, height });
  expect(display.style.wordWrapWidth).toBe(35);
  expect(item.rect).toEqual(rect);

  resize(240, 150);
  nextFrame(app);
  expect(resolutions()).toEqual([1.5, 1.5, 1.5]);

  resize(160, 80);
  nextFrame(app);
  expect(resolutions()).toEqual([1, 1, 1]);

  resize(960, 600);
  nextFrame(app);
  expect(resolutions()).toEqual([4, 4, 4]);
  app.destroy();
});

test.each(['fit', 'resize'] as const)(
  'keeps %s text safe in a collapsed mount and restores rendering',
  async (mode) => {
    const { mount, view } = mountFixture(0, 0);
    const viewport = mode === 'fit' ? { mode, width: 320, height: 200 } : { mode };
    const app = await createApp<{ play: undefined }>({ mount, viewport });

    let display!: Text;

    app.scenes.register(
      'play',
      defineScene((host) => {
        onInit(() => {
          display = host.add(TextObject, { inputs: { text: 'Title' } }).display;
        });
      }),
    );

    const transition = app.scenes.goTo('play');

    nextFrame(app);

    await transition;

    expect(display.resolution).toBeNull();
    expect(pixiCalls.render).not.toHaveBeenCalled();

    view.devicePixelRatio = 2;
    resize(480, 300);
    nextFrame(app);
    expect(display.resolution).toBe(mode === 'fit' ? 3 : null);
    expect(pixiCalls.resize).toHaveBeenLastCalledWith(480, 300, 2);
    expect(pixiCalls.render).toHaveBeenCalledOnce();

    resize(0, 300);
    nextFrame(app);
    expect(display.resolution).toBe(mode === 'fit' ? 3 : null);
    expect(pixiCalls.render).toHaveBeenCalledOnce();
    app.destroy();
  },
);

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
