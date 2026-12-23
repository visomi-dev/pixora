import { CubeGeometry, FlatMaterial, updateView3DTransforms } from '@pixi/3d';
import { Assets, type Container, EventBoundary, FederatedPointerEvent, Rectangle } from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiCalls, resize } from '../../test/app-fixture';
import { Camera3DObject, Container3DObject, type GltfSource, Mesh3DObject, Model3DObject, View3D } from '../3d';
import {
  type App,
  asset,
  AssetRegistry,
  computed,
  ContainerObject,
  createApp,
  defineObject,
  inject,
  Layout,
  onInit,
  onUpdate,
  Scene,
  signal,
  tween,
} from '../index';

let mountedApp: App<{ play: undefined; other: undefined }> | undefined;

afterEach(() => mountedApp?.destroy());

async function enter<S extends Scene>(type: new () => S, assets?: Parameters<typeof createApp>[0]['assets']) {
  const app = await createApp<{ play: undefined; other: undefined }>({ mount: mountFixture().mount, assets });

  mountedApp = app;
  let scene!: S;

  app.scenes.register('play', () => (scene = new type()));
  app.scenes.register('other', Scene);

  const entering = app.scenes.goTo('play');

  nextFrame(app);

  await Promise.resolve();

  await Promise.resolve();

  nextFrame(app);

  return { app, scene, entering };
}

const meshOptions = () => ({ geometry: new CubeGeometry(), material: new FlatMaterial({ baseColor: 0xffffff }) });

test.each(['class', 'function'] as const)('binds %s 3D objects through updates and tweens', async (style) => {
  const position = signal({ x: 0, y: 0, z: -4 });
  const rotation = signal({ x: 0, y: 0, z: 0 });
  const scale = signal(2);
  const fov = signal(40);

  class Moving extends Container3DObject {
    override onInit(): void {
      tween(position, { to: { x: 8, y: 4, z: -8 }, durationMs: 32 }, this.scope);
    }

    override onUpdate(): void {
      rotation.value = { x: 0, y: position.value.x, z: 0 };
    }
  }

  const FunctionalMoving = defineObject(Container3DObject, (host) => {
    onInit(() => {
      tween(position, { to: { x: 8, y: 4, z: -8 }, durationMs: 32 }, host.scope);
    });
    onUpdate(() => {
      rotation.value = { x: 0, y: position.value.x, z: 0 };
    });

    return {};
  });

  class Play extends Scene {
    override onInit(): void {
      const view = this.add(View3D);
      const camera = view.add(Camera3DObject, { inputs: { fov, mode: 'orthographic', orthographicSize: 3 } });

      view.useCamera(camera);
      view.add(style === 'class' ? Moving : FunctionalMoving, { inputs: { position, rotation, scale } });
    }
  }

  const { app, scene, entering } = await enter(Play);

  await entering;

  const [view] = scene.children as readonly View3D[];
  const [camera, moving] = view.children as [Camera3DObject, Moving];

  expect(view.display.camera).toBe(camera.display);
  expect(camera.display.fov).toBe(40);
  expect(camera.display.mode).toBe('orthographic');
  expect(camera.display.orthographicSize).toBe(3);
  expect(moving.display.parent).toBe(view.display.root);
  expect(moving.display.scale).toMatchObject({ x: 2, y: 2, z: 2 });

  fov.value = 54;
  scale.value = 3;
  nextFrame(app, 32);

  expect(moving.display.position).toMatchObject({ x: 8, y: 4, z: -8 });
  expect(moving.display.rotation.y).toBe(8);
  expect(moving.display.scale).toMatchObject({ x: 3, y: 3, z: 3 });
  expect(camera.display.fov).toBe(54);
  expect(() => scene.add(Container3DObject)).toThrow(/same display tree/);
  expect(() => view.add(ContainerObject)).toThrow(/same display tree/);
  expect(scene.children).toEqual([view]);
  expect(view.children).toEqual([camera, moving]);
});

test('projects same-frame transforms, viewport changes, and layout into the HUD parent', async () => {
  const layoutX = signal(10);
  const projection = vi.fn();

  class Play extends Scene {
    private readonly layout = inject(Layout);
    private readonly position = signal({ x: 0, y: 0, z: -5 });

    readonly view = () => this.children[0] as View3D;

    readonly hud = () => this.children[1] as ContainerObject;

    override onInit(): void {
      const view = this.add(View3D, { inputs: { width: 400, height: 300 } });
      const beacon = view.add(Container3DObject, { inputs: { position: this.position } });
      const hud = this.add(ContainerObject);
      const label = hud.add(ContainerObject);
      const layout = this.layout.root(this);

      layout.add(hud, {
        width: 240,
        height: 120,
        offset: computed(() => ({ x: layoutX.value })),
        anchor: { x: 'end' },
      });
      view.anchor(label, () => {
        projection();

        return beacon.display.toGlobal({ x: 0, y: 0, z: 0 });
      });
    }

    override onUpdate(): void {
      this.position.value = { x: layoutX.value / 10, y: 0, z: -5 };
    }
  }

  const { app, scene, entering } = await enter(Play);

  await entering;

  const [label] = scene.hud().children as readonly ContainerObject[];
  const view = scene.view();

  let atRender = 0;

  pixiCalls.render.mockImplementation(() => {
    atRender = label.display.x;
  });
  const initial = label.display.x;

  layoutX.value = 25;
  resize(700, 480);
  nextFrame(app);

  const expectedX = 200 + ((2.5 / 5) * 150) / Math.tan(Math.PI / 6) - (700 - 240 + 25);

  expect(atRender).toBeCloseTo(expectedX);
  expect(atRender).not.toBeCloseTo(initial);

  view.display.camera.position.z = -10;
  nextFrame(app);
  expect(label.display.visible).toBe(false);

  label.destroy();
  const before = projection.mock.calls.length;

  nextFrame(app);
  expect(projection).toHaveBeenCalledTimes(before);
});

test('disposes camera, view, and all scene nodes while preserving shared mesh resources', async () => {
  const options = meshOptions();

  class Play extends Scene {
    override onInit(): void {
      const view = this.add(View3D);
      const camera = view.add(Camera3DObject);
      const defaultCamera = view.display.camera;

      view.useCamera(camera);
      camera.destroy();
      expect(view.display.camera).toBe(defaultCamera);

      const mesh = view.add(Mesh3DObject, { inputs: { options } });

      expect(mesh.mesh.parent).toBe(mesh.display);
    }
  }

  const { app, scene, entering } = await enter(Play);

  await entering;

  const [view] = scene.children as readonly View3D[];
  const [mesh] = view.children as readonly Mesh3DObject[];
  const { root, camera } = view.display;
  const destroyGeometry = vi.spyOn(options.geometry, 'destroy');
  const destroyMaterial = vi.spyOn(options.material, 'destroy');

  const transition = app.scenes.goTo('other');

  nextFrame(app);

  await transition;

  expect(view.scope.disposed).toBe(true);
  expect(mesh.scope.disposed).toBe(true);
  expect(view.display.destroyed).toBe(true);
  expect(root.destroyed).toBe(true);
  expect(camera.destroyed).toBe(true);
  expect(mesh.display.destroyed).toBe(true);
  expect(mesh.mesh.destroyed).toBe(true);
  expect(destroyGeometry).not.toHaveBeenCalled();
  expect(destroyMaterial).not.toHaveBeenCalled();
  options.geometry.destroy();
  options.material.destroy();
});

test('loads a glTF triangle through the registry and frees it when its scene exits', async () => {
  await Assets.init({ skipDetections: true });

  const vertices = Buffer.alloc(36);

  [0, 0, 0, 1, 0, 0, 0, 1, 0].forEach((value, i) => vertices.writeFloatLE(value, i * 4));

  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: 'Triangle', mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${vertices.toString('base64')}` }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
  };
  const url = `data:model/gltf+json;base64,${Buffer.from(JSON.stringify(gltf)).toString('base64')}`;
  const assets = { assets: { triangle: asset<GltfSource>({ src: url, parser: 'gltf' }) } };

  class Play extends Scene {
    readonly assets = inject<AssetRegistry<typeof assets>>(AssetRegistry);

    override async onPrepare(abort: AbortSignal): Promise<void> {
      const source = await this.assets.load('triangle', abort);

      this.add(View3D).add(Model3DObject, { inputs: { source } });
    }
  }

  const { app, scene, entering } = await enter(Play, assets);

  await vi.waitFor(() => {
    nextFrame(app);
    expect(scene.assets.isLoaded('triangle')).toBe(true);
  });

  nextFrame(app);

  await entering;

  const source = scene.assets.get('triangle');
  const [view] = scene.children as readonly View3D[];
  const [model] = view.children as readonly Model3DObject[];

  expect(model.model.source).toBe(source);
  expect(model.model.getChildByLabel('Triangle', true)).not.toBeNull();
  expect(source.destroyed).toBe(false);

  const transition = app.scenes.goTo('other');

  nextFrame(app);

  await transition;

  expect(model.model.destroyed).toBe(true);

  await vi.waitFor(() => expect(source.destroyed).toBe(true));
});

test('routes overlapping HUD, 3D mesh, and empty view taps by draw order', async () => {
  const events: string[] = [];
  const options = meshOptions();

  class Play extends Scene {
    override onInit(): void {
      const behind = this.add(ContainerObject);
      const view = this.add(View3D, { inputs: { width: 400, height: 300 } });
      const mesh = view.add(Mesh3DObject, { inputs: { options, position: { x: 0, y: 0, z: -5 } } });
      const hud = this.add(ContainerObject);

      behind.display.eventMode = 'static';
      behind.display.hitArea = new Rectangle(0, 0, 600, 400);
      hud.display.eventMode = 'static';
      hud.display.hitArea = new Rectangle(190, 140, 12, 20);
      mesh.mesh.eventMode = 'static';

      for (const [name, node] of [
        ['behind', behind.display],
        ['view', view.display],
        ['hud', hud.display],
      ] as const) {
        const tap = () => events.push(name);

        node.on('pointertap', tap);
        this.scope.onDestroy(() => node.off('pointertap', tap));
      }

      mesh.mesh.on('pointertap', (event) => {
        expect(event.hit3D?.node).toBe(mesh.mesh);
        events.push('mesh');
        event.stopPropagation();
      });
    }
  }

  const { app, scene, entering } = await enter(Play);

  await entering;

  const syncTransforms = (display: Container) => {
    display.getGlobalTransform(display.worldTransform);
    display.children.forEach(syncTransforms);
  };

  const view = scene.children[1] as View3D;

  updateView3DTransforms(view.display);
  syncTransforms(app.pixi.stage);

  const boundary = new EventBoundary(app.pixi.stage);
  const tap = (x: number, y: number) => {
    for (const type of ['pointerdown', 'pointerup']) {
      const event = new FederatedPointerEvent(boundary);

      Object.assign(event, { pointerId: 1, type, pointerType: 'mouse', button: 0, nativeEvent: new Event(type) });
      event.global.set(x, y);
      boundary.mapEvent(event);
    }
  };

  tap(200, 150);
  tap(215, 150);
  tap(25, 25);
  tap(450, 150);
  expect(events).toEqual(['hud', 'mesh', 'view', 'behind']);

  app.destroy();
  options.geometry.destroy();
  options.material.destroy();
});

test('draws a static View3D only when an input, selected camera, or anchor changes', async () => {
  const width = signal(400);
  const fov = signal(42);
  const z = signal(-5);
  let x = 0;

  class Play extends Scene {
    view!: View3D;
    camera!: Camera3DObject;
    label!: ContainerObject;

    override onInit() {
      this.view = this.add(View3D, { inputs: { width, height: 300 } });
      this.camera = this.view.add(Camera3DObject, { inputs: { fov } });
      this.label = this.add(ContainerObject);
    }
  }

  const { app, scene, entering } = await enter(Play);

  await entering;

  function redraw(change: () => void) {
    pixiCalls.render.mockClear();
    change();
    nextFrame(app);
    expect(pixiCalls.render).toHaveBeenCalledOnce();
    nextFrame(app);
    expect(pixiCalls.render).toHaveBeenCalledOnce();
  }

  redraw(() => {
    width.value = 320;
  });
  expect(scene.view.display.width).toBe(320);
  redraw(() => scene.view.useCamera(scene.camera));
  redraw(() => {
    fov.value = 65;
  });
  expect(scene.view.display.camera.fov).toBe(65);

  redraw(() => scene.view.anchor(scene.label, () => ({ x, y: 0, z: z.value })));

  const left = scene.label.display.x;

  redraw(() => {
    x = 1;
  });
  expect(scene.label.display.x).toBeGreaterThan(left);

  redraw(() => {
    z.value = 5;
  });
  expect(scene.label.display.visible).toBe(false);
});
