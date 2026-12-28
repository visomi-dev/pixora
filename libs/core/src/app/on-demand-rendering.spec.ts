import { afterEach, expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiCalls, resize } from '../../test/app-fixture';
import {
  type App,
  type AppOptions,
  Button,
  type Container,
  ContainerObject,
  createApp,
  defineObject,
  defineScene,
  GraphicsObject,
  inject,
  Input,
  Layout,
  type LayoutItem,
  onInit,
  onUpdate,
  RenderRequest,
  Scene,
  signal,
  tween,
} from '../index';

type Scenes = { base: undefined; overlay: undefined };

let app: App<Scenes>;

afterEach(() => app?.destroy());

async function start(options: AppOptions, scene: new () => Scene = Scene) {
  const created = await createApp<Scenes>(options);

  app = created;
  app.scenes.register('base', scene);
  app.scenes.register('overlay', Scene);
}

async function commit(change = app.scenes.goTo('base')) {
  nextFrame(app);

  await change;
}

function drawsOnce(change: () => void) {
  pixiCalls.render.mockClear();
  change();
  expect(pixiCalls.render).not.toHaveBeenCalled();
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledOnce();
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledOnce();
}

test('draws the initial frame and keeps ticking without rendering an unchanged scene', async () => {
  const ticks = vi.fn();

  await start({ mount: mountFixture().mount });

  app.pixi.ticker.add(ticks);
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledOnce();

  await commit();

  expect(pixiCalls.render).toHaveBeenCalledTimes(2);

  for (let i = 0; i < 120; i++) {
    nextFrame(app);
  }

  expect(ticks).toHaveBeenCalledTimes(122);
  expect(app.pixi.ticker.started).toBe(true);
  expect(pixiCalls.render).toHaveBeenCalledTimes(2);
});

test('updates a button name without redrawing an idle scene', async () => {
  const accessibleName = signal('Close');
  const { mount } = mountFixture();

  await start(
    { mount },
    defineScene((host) => {
      onInit(() => {
        host.add(Button, { inputs: { label: '×', accessibleName, onTap: vi.fn() } });
      });
    }),
  );

  await commit();

  pixiCalls.render.mockClear();

  accessibleName.value = 'Close dialog';
  nextFrame(app);
  nextFrame(app);

  expect(pixiCalls.render).not.toHaveBeenCalled();
});

test('draws successfully applied bindings in the frame that flushes them', async () => {
  const x = signal(0);
  let object!: ContainerObject;

  await start(
    { mount: mountFixture().mount },
    defineScene((host) => {
      onInit(() => {
        object = host.add(ContainerObject, { inputs: { x } });
      });
    }),
  );

  await commit();

  const atRender = vi.fn();

  pixiCalls.render.mockImplementation(() => atRender(object.display.x));
  drawsOnce(() => {
    x.value = 3;
    x.value = 12;
    expect(object.display.x).toBe(0);
  });
  expect(atRender).toHaveBeenCalledWith(12);
});

test('draws a GraphicsObject after its draw effect changes', async () => {
  const color = signal(0xffffff);
  const paint = vi.fn();

  await start(
    { mount: mountFixture().mount },
    defineScene((host) => {
      onInit(() => {
        host.add(GraphicsObject, {
          inputs: {
            draw(graphics) {
              paint(color.value);
              graphics.circle(0, 0, 12).fill(color.value);
            },
          },
        });
      });
    }),
  );

  await commit();

  drawsOnce(() => {
    color.value = 0xff00ff;
    expect(paint).toHaveBeenLastCalledWith(0xff00ff);
  });
});

test('draws viewport size, fit scale, DPR and renderer resize changes', async () => {
  const { mount, view } = mountFixture();

  await start({ mount, viewport: { mode: 'fit', width: 640, height: 480 } });

  await commit();

  drawsOnce(() => resize(320, 240));
  expect(app.viewport.scale.value).toBe(0.5);
  drawsOnce(() => {
    view.devicePixelRatio = 2;
  });
  expect(pixiCalls.resize).toHaveBeenLastCalledWith(320, 240, 2);
  drawsOnce(() => app.pixi.renderer.resize(400, 300, 1));
});

test('draws in the frame that applies layout', async () => {
  let item!: LayoutItem;

  await start(
    { mount: mountFixture().mount },
    defineScene((host) => {
      const layout = inject(Layout);

      onInit(() => {
        item = layout.root(host).add(host.add(ContainerObject), { width: 10, height: 20 });
      });
    }),
  );

  await commit();

  const atRender = vi.fn();

  pixiCalls.render.mockImplementation(() => atRender(item.rect?.width));
  drawsOnce(() => item.update({ width: 35 }));
  expect(atRender).toHaveBeenCalledWith(35);
});

test('draws after watched fonts finish loading', async () => {
  const { mount, document } = mountFixture();
  const fonts = new EventTarget();

  Object.assign(document, { fonts });

  await start({ mount });

  await commit();

  drawsOnce(() => fonts.dispatchEvent(new Event('loadingdone')));
});

test('draws scene commits and removals in stack order', async () => {
  const draws = vi.fn();

  await start({ mount: mountFixture().mount });

  pixiCalls.render.mockImplementation(() => draws(app.scenes.stack.peek()));

  await commit();

  await commit(app.scenes.push('overlay'));

  await commit(app.scenes.pop());

  await commit(app.scenes.goTo('overlay'));

  nextFrame(app);
  expect(draws.mock.calls).toEqual([[['base']], [['base', 'overlay']], [['base']], [['overlay']]]);
});

test('draws on modal pause and resume without drawing for updates underneath the modal', async () => {
  const update = vi.fn();

  class Active extends Scene {
    override onUpdate() {
      update();
    }
  }

  await start({ mount: mountFixture().mount }, Active);

  await commit();

  await commit(app.scenes.push('overlay', undefined, { modal: true }));

  nextFrame(app);
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledTimes(2);
  expect(update).toHaveBeenCalledOnce();

  await commit(app.scenes.pop());

  expect(pixiCalls.render).toHaveBeenCalledTimes(3);
  expect(update).toHaveBeenCalledTimes(2);
});

test('draws for objects attached and destroyed asynchronously even without display bindings', async () => {
  let scene!: Scene;
  let child!: Scene;

  await start(
    { mount: mountFixture().mount },
    defineScene((host) => {
      scene = host;
    }),
  );

  await commit();

  await Promise.resolve();

  drawsOnce(() => {
    child = scene.add(Scene);
  });

  await Promise.resolve();

  drawsOnce(() => child.destroy());
});

test.each(['class', 'registered'] as const)('draws direct display changes in each %s update', async (style) => {
  class Active extends Scene {
    override onUpdate() {
      this.display.x++;
    }
  }

  const Functional = defineScene((host) => {
    onUpdate(() => {
      host.display.x++;
    });
  });

  await start({ mount: mountFixture().mount }, style === 'class' ? Active : Functional);

  await commit();

  const draws = vi.fn();

  pixiCalls.render.mockImplementation(() => {
    const scene = app.pixi.stage.children[0].children[0];

    draws(scene.x);
  });
  nextFrame(app);
  nextFrame(app);
  expect(draws.mock.calls).toEqual([[2], [3]]);
});

test.each(['class', 'function'] as const)(
  'draws on request after a %s object changes outside the frame',
  async (style) => {
    let sceneRequestRender!: () => void;
    let object!: ContainerObject & { requestRender: () => void; move: (x: number, redraw: boolean) => void };

    class Marker extends ContainerObject {
      readonly requestRender = inject(RenderRequest);

      move(x: number, redraw: boolean) {
        this.display.x = x;

        if (redraw) {
          this.requestRender();
        }
      }
    }

    class Screen extends Scene {
      readonly requestRender = inject(RenderRequest);

      override onInit() {
        sceneRequestRender = this.requestRender;
        object = this.add(Marker);
      }
    }

    const FunctionalMarker = defineObject((host) => {
      const requestRender = inject(RenderRequest);

      return {
        requestRender,
        move(x: number, redraw: boolean) {
          host.display.x = x;

          if (redraw) {
            requestRender();
          }
        },
      };
    });

    const FunctionalScreen = defineScene((host) => {
      sceneRequestRender = inject(RenderRequest);
      onInit(() => {
        object = host.add(FunctionalMarker);
      });
    });

    await start({ mount: mountFixture().mount }, style === 'class' ? Screen : FunctionalScreen);

    await commit();

    expect(sceneRequestRender).toBe(app.requestRender);
    expect(object.requestRender).toBe(app.requestRender);
    pixiCalls.render.mockClear();

    await Promise.resolve().then(() => object.move(12, false));

    nextFrame(app);
    expect(object.display.x).toBe(12);
    expect(pixiCalls.render).not.toHaveBeenCalled();

    const atRender = vi.fn();

    pixiCalls.render.mockImplementationOnce(() => atRender(object.display.x));

    await Promise.resolve().then(() => object.move(24, true));

    expect(pixiCalls.render).not.toHaveBeenCalled();
    nextFrame(app);
    expect(pixiCalls.render).toHaveBeenCalledOnce();
    expect(atRender).toHaveBeenCalledWith(24);
    nextFrame(app);
    expect(pixiCalls.render).toHaveBeenCalledOnce();
  },
);

test('injects the app redraw function into app and scene services', async () => {
  class DisplayService {
    readonly requestRender = inject(RenderRequest);

    dim(display: Container) {
      display.alpha = 0.5;
      this.requestRender();
    }
  }

  let scene!: Scene;
  let service!: DisplayService;
  const Screen = defineScene((host) => {
    scene = host;
    service = inject(DisplayService);
  });

  const created = await createApp<Scenes>({ mount: mountFixture().mount, providers: [DisplayService] });

  app = created;
  app.scenes.register('base', Screen, { providers: [DisplayService] });
  app.scenes.register('overlay', Scene);

  await commit();

  const appService = app.injector.get<DisplayService>(DisplayService);
  const requestRender = service.requestRender;

  expect(service).not.toBe(appService);
  expect(appService.requestRender).toBe(app.requestRender);
  expect(requestRender).toBe(app.requestRender);
  drawsOnce(() => service.dim(scene.display));

  await commit(app.scenes.goTo('overlay'));

  expect(scene.scope.disposed).toBe(true);
  expect(requestRender).not.toThrow();

  app.destroy();
  pixiCalls.render.mockClear();
  expect(requestRender).not.toThrow();
  expect(pixiCalls.render).not.toHaveBeenCalled();
});

test('draws during a tween delay, during interpolation and on completion', async () => {
  const target = signal(0);

  await start(
    { mount: mountFixture().mount },
    defineScene((host) => {
      onInit(() => {
        tween(target, { delayMs: 32, durationMs: 32, to: 1 }, host.scope);
      });
    }),
  );

  await commit();

  nextFrame(app);
  expect(target.value).toBe(0);
  expect(pixiCalls.render).toHaveBeenCalledTimes(2);
  nextFrame(app);
  nextFrame(app);
  expect(target.value).toBe(1);
  expect(pixiCalls.render).toHaveBeenCalledTimes(4);
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledTimes(4);
});

test('draws same-frame input mutations through bound signals', async () => {
  const x = signal(0);
  let object!: ContainerObject;

  await start(
    { mount: mountFixture().mount },
    defineScene((host) => {
      inject(Input).keyboard.onDown(() => {
        x.value = 42;
      });
      onInit(() => {
        object = host.add(ContainerObject, { inputs: { x } });
      });
    }),
  );

  await commit();

  const atRender = vi.fn();

  pixiCalls.render.mockImplementation(() => atRender(object.display.x));
  drawsOnce(() => app.pixi.canvas.dispatchEvent(Object.assign(new Event('keydown'), { code: 'Space' })));
  expect(atRender).toHaveBeenCalledWith(42);
});

test('draws each visible tick in always mode', async () => {
  await start({ mount: mountFixture().mount, render: 'always' });

  await commit();

  nextFrame(app);
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledTimes(3);
});

test('retries a failed render on the next tick', async () => {
  const failure = new Error('synthetic render failure');
  const report = vi.spyOn(console, 'error').mockImplementation(() => undefined);

  await start({ mount: mountFixture().mount });

  pixiCalls.render.mockImplementationOnce(() => {
    throw failure;
  });
  nextFrame(app);
  nextFrame(app);
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledTimes(2);
  expect(report).toHaveBeenCalledWith('Pixora frame error', failure);
});

test('keeps requests and queued writes made during rendering for the next frame', async () => {
  const x = signal(0);
  let object!: ContainerObject;

  await start(
    { mount: mountFixture().mount },
    defineScene((host) => {
      onInit(() => {
        object = host.add(ContainerObject, { inputs: { x } });
      });
    }),
  );

  await commit();

  pixiCalls.render.mockClear();
  const positions: number[] = [];

  pixiCalls.render.mockImplementationOnce(() => app.requestRender());
  pixiCalls.render.mockImplementationOnce(() => {
    x.value = 42;
    positions.push(object.display.x);
  });
  pixiCalls.render.mockImplementationOnce(() => positions.push(object.display.x));

  app.requestRender();
  nextFrame(app);
  nextFrame(app);
  nextFrame(app);
  nextFrame(app);
  expect(pixiCalls.render).toHaveBeenCalledTimes(3);
  expect(positions).toEqual([0, 42]);
});

test('coalesces manual requests and ignores requests after destruction', async () => {
  await start({ mount: mountFixture().mount });

  await commit();

  drawsOnce(() => {
    app.requestRender();
    app.requestRender();
  });

  app.destroy();
  pixiCalls.render.mockClear();
  expect(app.requestRender).not.toThrow();
  expect(pixiCalls.render).not.toHaveBeenCalled();
});

test('keeps the pending draw while hidden and draws when the canvas becomes visible', async () => {
  await start({ mount: mountFixture().mount });

  await commit();

  pixiCalls.render.mockClear();
  app.pixi.canvas.hidden = true;
  app.requestRender();
  nextFrame(app);
  nextFrame(app);
  expect(pixiCalls.render).not.toHaveBeenCalled();

  drawsOnce(() => {
    app.pixi.canvas.hidden = false;
  });

  app.pixi.canvas.hidden = true;
  nextFrame(app);
  drawsOnce(() => {
    app.pixi.canvas.hidden = false;
  });
});

test('draws when returning to a visible document', async () => {
  const { mount, document } = mountFixture();

  await start({ mount });

  await commit();

  document.hidden = true;
  document.dispatchEvent(new Event('visibilitychange'));
  nextFrame(app);

  drawsOnce(() => {
    document.hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
  });
});

test('draws after WebGL context restoration', async () => {
  await start({ mount: mountFixture().mount, renderer: { preference: 'webgl' } });

  await commit();

  drawsOnce(() => app.pixi.canvas.dispatchEvent(new Event('webglcontextrestored')));
});

test('draws when Pixi replaces the WebGPU device', async () => {
  await start({ mount: mountFixture().mount, renderer: { preference: 'webgpu' } });

  const gpu = { device: {} };

  Object.assign(app.pixi.renderer, { gpu });

  await commit();

  drawsOnce(() => {
    gpu.device = {};
  });
});
