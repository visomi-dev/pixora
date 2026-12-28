import {
  EventBoundary,
  FederatedPointerEvent,
  Point,
  Rectangle,
  Texture,
  TextureSource,
  type Container,
} from 'pixi.js';
import { afterEach, expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiCalls, resize, stubTextCanvas } from '../../test/app-fixture';
import {
  type App,
  Button,
  ContainerObject,
  createApp,
  GraphicsObject,
  inject,
  Label,
  Layout,
  type LayoutItem,
  type LayoutRoot,
  Panel,
  Scene,
  signal,
  SpriteObject,
  tween,
} from '../index';

let app: App<{ play: undefined; empty: undefined }> | undefined;

afterEach(() => {
  app?.destroy();
  app = undefined;
});

async function open(mount: HTMLElement, compose: (scene: Scene, layout: Layout) => void) {
  class Play extends Scene {
    private readonly layout = inject(Layout);

    override onInit() {
      compose(this, this.layout);
    }
  }

  const game = await createApp<{ play: undefined; empty: undefined }>({ mount });

  app = game;
  game.scenes.register('play', Play);
  game.scenes.register('empty', Scene);
  const transition = game.scenes.goTo('play');

  nextFrame(game);

  await transition;

  return game;
}

test('aligns a centered sprite and a pivoted label in the same slot without modifying either origin', async () => {
  stubTextCanvas();
  const texture = new Texture({ source: new TextureSource({ width: 20, height: 10 }) });
  let sprite!: SpriteObject;
  let label!: Label;
  let spriteSlot!: LayoutItem;
  let labelSlot!: LayoutItem;

  await open(mountFixture().mount, (scene, layout) => {
    const root = layout.root(scene, { bounds: { x: 7, y: 10, width: 240, height: 180 } });

    sprite = scene.add(SpriteObject, { inputs: { texture, anchor: 0.5 } });
    label = scene.add(Label, { inputs: { text: 'TEXT', style: { fill: 0xff9933, fontSize: 10 } } });
    label.display.pivot.set(6, 3);
    spriteSlot = root.add(sprite);
    labelSlot = root.add(label);
    expect(spriteSlot.rect).toBeUndefined();
  });

  expect(spriteSlot.rect).toEqual({ x: 0, y: 0, width: 20, height: 10 });
  expect(labelSlot.rect).toEqual(spriteSlot.rect);
  expect(sprite.display.getBounds().rectangle).toEqual(new Rectangle(7, 10, 20, 10));
  expect(label.display.getBounds().rectangle).toEqual(new Rectangle(7, 10, 20, 10));
  expect(sprite.display.anchor).toMatchObject({ x: 0.5, y: 0.5 });
  expect(label.display.pivot).toMatchObject({ x: 6, y: 3 });
  expect(label.display.style).toMatchObject({ fill: 0xff9933, fontSize: 10 });
  app?.destroy();
  texture.destroy(true);
});

test('keeps a gameplay tween and y binding independent of a reactive slot and viewport resize', async () => {
  const x = signal(0);
  const y = signal(5);
  const offset = signal({ x: -10, y: 4 });
  let player!: GraphicsObject;
  let slot!: LayoutItem;

  const game = await open(mountFixture(300, 200).mount, (scene, layout) => {
    player = scene.add(GraphicsObject, { inputs: { x, y, draw: (g) => g.rect(0, 0, 20, 10).fill(0xffffff) } });
    slot = layout.root(scene).add(player, { anchor: { x: 'end', y: 'end' }, offset });
  });

  tween(x, { to: 100, durationMs: 100 }, player.scope);
  nextFrame(game, 20);
  expect(slot.rect).toEqual({ x: 270, y: 194, width: 20, height: 10 });
  expect(player.display.toGlobal(new Point())).toEqual(new Point(290, 199));
  resize(400, 250);
  y.value = -5;
  offset.value = { x: -15, y: -10 };
  nextFrame(game, 20);
  expect(player.display.position).toMatchObject({ x: 40, y: -5 });
  expect(player.display.toGlobal(new Point())).toEqual(new Point(405, 225));
});

test('resolves parent-local percentages and keeps nested slots under a translated, scaled root', async () => {
  const displaySize = signal(240);
  let parent!: LayoutItem;
  let child!: LayoutItem;
  let graphic!: GraphicsObject;

  const game = await open(mountFixture(800, 550).mount, (scene, layout) => {
    const host = scene.add(ContainerObject, { inputs: { x: 11, y: 15, scale: 2 } });
    const root = layout.root(host);
    const toolbar = host.add(ContainerObject);

    parent = root.add(toolbar, {
      width: displaySize,
      height: 100,
      padding: 20,
      anchor: { x: 'end' },
      offset: { x: -30, y: 3 },
    });

    graphic = toolbar.add(GraphicsObject, { inputs: { draw: (g) => g.rect(0, 0, 100, 60).fill(0xffffff) } });
    child = parent.add(graphic, { width: '50%', height: '100%', anchor: { x: 'end' } });
  });

  expect(parent.rect).toEqual({ x: 530, y: 3, width: 240, height: 100 });
  expect(child.rect).toEqual({ x: 100, y: 0, width: 100, height: 60 });
  expect(graphic.display.getBounds().rectangle).toEqual(new Rectangle(1311, 61, 200, 120));
  expect(graphic.display.scale).toMatchObject({ x: 1, y: 1 });
  resize(900, 550);
  nextFrame(game);
  expect(child.rect?.width).toBe(100);
  expect(graphic.display.getBounds().x).toBe(1511);
});

test('places stack items with main-axis justification, cross-axis overrides, gaps, and per-item offsets', async () => {
  let items!: LayoutItem[];
  let objects!: GraphicsObject[];

  await open(mountFixture().mount, (scene, layout) => {
    const root = layout.root(scene, {
      bounds: { x: 10, y: 15, width: 100, height: 60 },
      direction: 'row',
      padding: 5,
      gap: 6,
      align: 'end',
      justify: 'center',
    });

    objects = [10, 20, 30].map((height) =>
      scene.add(GraphicsObject, {
        inputs: { draw: (g) => g.rect(0, 0, 10, height).fill(0xffffff) },
      }),
    );
    items = objects.map((object) => root.add(object));
    items[0].update({ offset: { x: 2, y: -3 } });
    items[1].update({ anchor: { y: 'center' } });
  });

  expect(items.map((item) => item.rect)).toEqual([
    { x: 26, y: 37, width: 10, height: 10 },
    { x: 40, y: 15, width: 10, height: 20 },
    { x: 56, y: 20, width: 10, height: 30 },
  ]);
  expect(objects.map((object) => object.display.getBounds().rectangle)).toEqual([
    new Rectangle(41, 57, 10, 10),
    new Rectangle(55, 35, 10, 20),
    new Rectangle(71, 40, 10, 30),
  ]);
});

test.each([1, 1.5, 2])(
  'snaps adjacent edges without drift at %sx, including translated and scaled hosts',
  async (dpr) => {
    const fixture = mountFixture(640, 480, dpr);
    const snap = signal(true);
    let root!: ReturnType<Layout['root']>;
    let first!: LayoutItem;
    let second!: LayoutItem;
    let children!: ContainerObject[];

    const game = await open(fixture.mount, (scene, layout) => {
      const host = scene.add(ContainerObject, { inputs: { x: 0.27, y: -0.4, scale: 1.25 } });

      root = layout.root(host, { bounds: { x: 0.2, y: 0.4, width: 13, height: 8 }, direction: 'row', snap });
      children = [host.add(ContainerObject), host.add(ContainerObject)];
      first = root.add(children[0], { width: 5.1, height: 3.2 });
      second = root.add(children[1], { width: 5.1, height: 3.2 });
    });
    const positions = () => children.map((child) => child.display.toGlobal(new Point()));
    const before = positions();

    expect(before[0].x * dpr).toBeCloseTo(Math.round((0.27 + 0.2 * 1.25) * dpr));
    expect(before[0].y * dpr).toBeCloseTo(0);
    expect(before[0].x + first.rect!.width * 1.25).toBeCloseTo(before[1].x);
    expect((before[1].x + second.rect!.width * 1.25) * dpr).toBeCloseTo(Math.round((0.27 + 10.4 * 1.25) * dpr));

    for (let frame = 0; frame < 5; frame++) {
      root.invalidate();
      nextFrame(game);
      expect(positions()).toEqual(before);
    }

    snap.value = false;
    nextFrame(game);
    expect(first.rect?.width).toBeCloseTo(5.1);
    expect(positions()[0].x).toBeCloseTo(0.52);
  },
);

test('coalesces writes after bindings, applies before render, and defers invalidations raised during measure', async () => {
  const texture = signal(Texture.EMPTY);
  const size = signal(10);
  const loaded = new Texture({ source: new TextureSource({ width: 32, height: 20 }) });
  let slot!: LayoutItem;
  let follower!: LayoutItem;
  const measure = vi.fn();
  let notifyDuringLayout = false;

  const game = await open(mountFixture().mount, (scene, layout) => {
    const root = layout.root(scene, { direction: 'row', gap: 2 });
    const sprite = scene.add(SpriteObject, { inputs: { texture } });
    const custom = scene.add(ContainerObject);
    const bounds = custom.display.getLocalBounds.bind(custom.display);

    slot = root.add(sprite);
    follower = root.add(custom, { width: size });
    vi.spyOn(custom.display, 'getLocalBounds').mockImplementation(() => {
      measure(sprite.display.texture);

      if (notifyDuringLayout) {
        notifyDuringLayout = false;
        size.value = 80;
        follower.invalidate();
      }

      return bounds();
    });
  });

  measure.mockClear();
  nextFrame(game);
  expect(measure).not.toHaveBeenCalled();

  size.value = 30;
  texture.value = loaded;
  size.value = 60;
  slot.invalidate();
  follower.invalidate();
  notifyDuringLayout = true;

  pixiCalls.render.mockImplementationOnce(() => {
    expect(slot.rect?.width).toBe(32);
    expect(follower.rect).toEqual({ x: 34, y: 0, width: 60, height: 0 });
  });
  nextFrame(game);
  expect(measure).toHaveBeenCalledExactlyOnceWith(loaded);
  expect(follower.rect?.width).toBe(60);

  nextFrame(game);
  expect(measure).toHaveBeenCalledTimes(2);
  expect(follower.rect?.width).toBe(80);
  game.destroy();
  loaded.destroy(true);
});

test('moves siblings on the next pass after deferred textures and fonts, then reflows text at its allocated width', async () => {
  stubTextCanvas();
  const fixture = mountFixture();
  const fonts = Object.assign(new EventTarget(), { check: vi.fn(() => false) });

  Object.assign(fixture.document, { fonts });

  const texture = signal(Texture.EMPTY);
  const text = signal('one two three');
  const width = signal<number | 'intrinsic'>('intrinsic');
  const loaded = new Texture({ source: new TextureSource({ width: 24, height: 10 }) });
  let sprite!: LayoutItem;
  let textSlot!: LayoutItem;
  let tail!: LayoutItem;
  let label!: Label;

  const game = await open(fixture.mount, (scene, layout) => {
    const root = layout.root(scene, { direction: 'column', gap: 4 });

    sprite = root.add(scene.add(SpriteObject, { inputs: { texture } }));
    label = scene.add(Label, { inputs: { text, style: { fontFamily: 'Synthetic', fontSize: 10 } } });
    textSlot = root.add(label, { width });
    tail = root.add(scene.add(ContainerObject), { height: 5 });
  });

  expect(sprite.rect?.height).toBe(0);
  expect(textSlot.rect?.height).toBe(0);
  expect(tail.rect?.y).toBe(8);

  await Promise.resolve().then(() => {
    texture.value = loaded;
  });

  expect(tail.rect?.y).toBe(8);
  nextFrame(game);
  expect(tail.rect?.y).toBe(18);
  loaded.source.resize(24, 14);
  nextFrame(game);
  expect(tail.rect?.y).toBe(22);

  fonts.check.mockReturnValue(true);
  fonts.dispatchEvent(new Event('loadingdone'));
  expect(tail.rect?.y).toBe(22);
  nextFrame(game);
  expect(textSlot.rect?.width).toBe(65);
  expect(tail.rect?.y).toBe(32);

  width.value = 25;
  nextFrame(game);
  expect(label.display.style.wordWrapWidth).toBe(25);
  expect(tail.rect?.y).toBe(52);

  text.value = 'one';
  nextFrame(game);
  expect(tail.rect?.y).toBe(32);

  textSlot.detach();
  expect(label.display.style.wordWrap).toBe(false);
  expect(textSlot.rect).toBeUndefined();
  game.destroy();
  loaded.destroy(true);
});

test('reports a percentage in an intrinsic parent axis and recovers after updating the options', async () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  let outer!: LayoutItem;
  let inner!: LayoutItem;

  const game = await open(mountFixture().mount, (scene, layout) => {
    const parent = scene.add(ContainerObject);

    outer = layout.root(scene).add(parent, { height: 60 });
    inner = outer.add(parent.add(ContainerObject), { width: '50%', height: '50%' });
    expect(() => outer.update({ justify: 'space-between' as never })).toThrow(/Unsupported.*alignment/);
  });

  expect(error).toHaveBeenCalledExactlyOnceWith(
    'Pixora frame error',
    expect.objectContaining({
      message: 'Pixora layout cannot resolve percentage width against an intrinsic parent.',
    }),
  );
  expect(outer.rect).toBeUndefined();
  outer.update({ width: 200 });
  nextFrame(game);

  expect(inner.rect).toEqual({ x: 0, y: 0, width: 100, height: 30 });
});

test('updates a panel and its padding, detaches slots, and disposes a scene with its roots', async () => {
  const padding = signal(10);
  const width = signal(123);
  let panel!: Panel;
  let root!: ReturnType<Layout['root']>;
  let panelSlot!: LayoutItem;
  let item!: LayoutItem;
  let first!: ContainerObject;
  let scene!: Scene;

  const game = await open(mountFixture().mount, (owner, layout) => {
    scene = owner;
    root = layout.root(scene);
    panel = scene.add(Panel, { inputs: { padding, fill: 0xff5522, radius: 6, stroke: { width: 2, color: 0xffffff } } });
    panelSlot = root.add(panel, { width, height: 100 });
    first = panel.add(ContainerObject);
    item = panelSlot.add(first, { width: '50%', height: 1 });
  });

  expect(panel.boxSize.value.width).toBe(123);
  expect(panel.display.getLocalBounds().width).toBe(125);
  expect(item.rect?.width).toBe(51.5);
  expect(first.display.toGlobal(new Point())).toEqual(new Point(10, 10));
  padding.value = 20;
  width.value = 240;
  nextFrame(game);
  expect(item.rect?.width).toBe(100);
  expect(first.display.toGlobal(new Point())).toEqual(new Point(20, 20));

  item.detach();
  expect(first.display.parent).toBe(panel.display);
  const second = panel.add(ContainerObject);
  const secondSlot = panelSlot.add(second);

  second.destroy();
  expect(secondSlot.rect).toBeUndefined();
  panelSlot.detach();
  expect(panel.display.parent).toBe(scene.display);
  const change = game.scenes.goTo('empty');

  nextFrame(game);

  await change;

  root.invalidate();
  expect(root.rect).toBeUndefined();
  expect(panel.display.destroyed).toBe(true);
});

test('renders button inputs and publishes pointer states while respecting disabled', async () => {
  const caption = signal('Go');
  const disabled = signal(false);
  const onTap = vi.fn();
  let button!: Button;

  const game = await open(mountFixture().mount, (scene, layout) => {
    button = scene.add(Button, { inputs: { label: caption, disabled, onTap } });
    layout.root(scene).add(button, { width: 100, height: 30, offset: { x: 30, y: 20 } });
  });
  const boundary = new EventBoundary(game.pixi.stage);

  function pointer(type: string) {
    const event = new FederatedPointerEvent(boundary);

    function sync(container: Container) {
      container.getGlobalTransform(container.worldTransform);
      container.children.forEach(sync);
    }

    sync(game.pixi.stage);
    Object.assign(event, { pointerId: 1, type, pointerType: 'mouse', button: 0 });
    event.global.set(90, 40);
    boundary.mapEvent(event);
    nextFrame(game);
  }

  expect(button.boxSize.value).toMatchObject({ width: 100, height: 30 });
  expect(button.state.value).toBe('idle');
  pointer('pointermove');
  expect(button.state.value).toBe('hovered');
  pointer('pointerdown');
  expect(button.state.value).toBe('pressed');
  pointer('pointerup');
  expect(button.state.value).toBe('hovered');
  expect(onTap).toHaveBeenCalledTimes(1);

  caption.value = 'Wait';
  disabled.value = true;
  expect(button.display.children[1]).toMatchObject({ text: 'Wait' });
  expect(button.state.value).toBe('disabled');
  pointer('pointerdown');
  disabled.value = false;
  pointer('pointerup');
  expect(onTap).toHaveBeenCalledTimes(1);
});

test('relayouts safe-area roots when same-size rotation swaps the insets', async () => {
  const { mount, view, insets } = mountFixture(800, 400);
  const orientation = new EventTarget();

  Object.assign(view, { screen: { orientation } });
  insets.paddingLeft = '40px';

  let hud!: LayoutRoot;
  let background!: LayoutRoot;
  let marker!: ContainerObject;

  const game = await open(mount, (scene, layout) => {
    background = layout.root(scene);
    const host = scene.add(ContainerObject, { inputs: { x: 10, scale: 2 } });

    hud = layout.root(host, { bounds: 'safe-area' });
    marker = host.add(ContainerObject);
    hud.add(marker, { width: 20, height: 20 });
  });

  const size = game.viewport.size.value;
  const full = background.rect;

  expect(hud.rect).toEqual({ x: 40, y: 0, width: 760, height: 400 });
  expect(marker.display.toGlobal(new Point()).x).toBe(90);

  insets.paddingLeft = '0px';
  insets.paddingRight = '40px';
  orientation.dispatchEvent(new Event('change'));
  expect(game.viewport.safeArea.value.x).toBe(40);
  nextFrame(game);
  expect(game.viewport.size.value).toBe(size);
  expect(game.viewport.safeArea.value).toEqual({ x: 0, y: 0, width: 760, height: 400 });
  expect(hud.rect).toEqual(game.viewport.safeArea.value);
  expect(marker.display.toGlobal(new Point()).x).toBe(10);
  expect(background.rect).toBe(full);
  expect(pixiCalls.resize).toHaveBeenCalledOnce();
  expect(pixiCalls.render).toHaveBeenCalledTimes(2);

  const safeArea = game.viewport.safeArea.value;
  const rect = hud.rect;

  view.dispatchEvent(new Event('resize'));
  nextFrame(game);
  expect(game.viewport.safeArea.value).toBe(safeArea);
  expect(hud.rect).toBe(rect);
  expect(pixiCalls.render).toHaveBeenCalledTimes(2);
});

test('switches between viewport and safe-area bounds with update and a signal', async () => {
  const { mount, view, insets } = mountFixture(400, 800);
  const bounds = signal<'viewport' | 'safe-area'>('safe-area');

  insets.paddingTop = '50px';

  let root!: LayoutRoot;

  const game = await open(mount, (scene, layout) => {
    root = layout.root(scene);
  });

  const full = root.rect;

  expect(full).toEqual({ x: 0, y: 0, width: 400, height: 800 });
  root.update({ bounds: 'safe-area' });
  nextFrame(game);
  expect(root.rect).toEqual({ x: 0, y: 50, width: 400, height: 750 });

  root.update({ bounds });
  nextFrame(game);
  expect(root.rect).toEqual(game.viewport.safeArea.value);
  bounds.value = 'viewport';
  nextFrame(game);
  expect(root.rect).toEqual(full);

  const viewportRect = root.rect;
  const draws = pixiCalls.render.mock.calls.length;

  insets.paddingTop = '30px';
  view.dispatchEvent(new Event('orientationchange'));
  nextFrame(game);
  expect(game.viewport.safeArea.value.y).toBe(30);
  expect(root.rect).toBe(viewportRect);
  expect(pixiCalls.render).toHaveBeenCalledTimes(draws);

  bounds.value = 'safe-area';
  nextFrame(game);
  expect(root.rect).toEqual({ x: 0, y: 30, width: 400, height: 770 });
});

test('retains viewport bounds while empty and places a late child in the latest viewport', async () => {
  let root!: ReturnType<Layout['root']>;
  let host!: Scene;

  const game = await open(mountFixture(300, 200).mount, (scene, layout) => {
    host = scene;
    root = layout.root(scene);
  });

  expect(root.rect).toEqual({ x: 0, y: 0, width: 300, height: 200 });
  resize(420, 320);
  nextFrame(game);
  expect(root.rect).toEqual({ x: 0, y: 0, width: 420, height: 320 });

  const late = host.add(GraphicsObject, { inputs: { draw: (g) => g.rect(0, 0, 10, 10).fill(0xffffff) } });
  const slot = root.add(late, { anchor: { x: 'end', y: 'end' }, width: '50%', height: '25%' });

  nextFrame(game);
  expect(slot.rect).toEqual({ x: 210, y: 240, width: 210, height: 80 });
  expect(late.display.toGlobal(new Point())).toEqual(new Point(210, 240));
});
