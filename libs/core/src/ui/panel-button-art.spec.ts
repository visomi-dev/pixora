import { afterEach, describe, expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiCalls, pixiPointer, stubTextCanvas } from '../../test/app-fixture';
import {
  type App,
  Button,
  CanvasTextMetrics,
  createApp,
  defineScene,
  EventBoundary,
  Graphics,
  inject,
  Layout,
  NineSliceSprite,
  onInit,
  Panel,
  type PanelArt,
  Scene,
  signal,
  Sprite,
  Text,
  TextStyle,
  Texture,
  TextureSource,
} from '../index';

type Compose = (host: Scene, layout: Layout) => void;

const forms = {
  function: (compose: Compose) =>
    defineScene((host) => {
      const layout = inject(Layout);

      onInit(() => compose(host, layout));
    }),
  class: (compose: Compose) =>
    class extends Scene {
      private readonly layout = inject(Layout);

      override onInit() {
        compose(this, this.layout);
      }
    },
};

let game: App<{ play: undefined }> | undefined;

afterEach(() => {
  game?.destroy();
  game = undefined;
});

function texture(width = 32, height = 32, resolution = 1) {
  return new Texture({ source: new TextureSource({ width, height, resolution }), dynamic: true });
}

describe.each(Object.entries(forms))('%s scenes', (_form, scene) => {
  async function open(mount: HTMLElement, compose: Compose) {
    const app = await createApp<{ play: undefined }>({ mount });

    game = app;
    app.scenes.register('play', scene(compose));
    const transition = app.scenes.goTo('play');

    nextFrame(app);

    await transition;

    return app;
  }

  test('keeps default backgrounds and caption placement', async () => {
    let panel!: Panel;
    let button!: Button;

    await open(mountFixture().mount, (host) => {
      panel = host.add(Panel, { inputs: { width: 80, height: 50 } });
      button = host.add(Button, { inputs: { label: 'Play', onTap: vi.fn<() => void>() } });
    });

    expect(panel.display.children).toEqual([expect.any(Graphics)]);
    expect((panel.display.children[0] as Graphics).context.instructions).toMatchObject([
      { action: 'fill', data: { style: { color: 0x203044 } } },
    ]);
    expect(panel.display.getLocalBounds()).toMatchObject({ width: 80, height: 50 });
    expect(button.display.children).toEqual([expect.any(Graphics), expect.any(Text)]);
    expect(button.display.children[1]).toMatchObject({ text: 'Play', x: 80, y: 22 });
  });

  test('resizes nine-slice art, reuses it on swaps, and restores the filled panel on removal', async () => {
    const first = texture(32, 24, 2);
    const second = texture();
    const art = signal<PanelArt | undefined>({
      texture: first,
      slice: { top: 10, right: 12, bottom: 14, left: 16 },
      scale: 0.75,
    });
    const width = signal(120);
    const height = signal(65);
    let panel!: Panel;

    const app = await open(mountFixture().mount, (host, layout) => {
      panel = host.add(Panel, { inputs: { art, stroke: { width: 4, color: 0xffffff } } });
      layout.root(host).add(panel, { width, height });
    });
    const picture = panel.display.children.find((child): child is NineSliceSprite => child instanceof NineSliceSprite)!;

    expect(picture.texture).toBe(first);
    expect(picture).toMatchObject({ eventMode: 'none', topHeight: 5, rightWidth: 6, bottomHeight: 7, leftWidth: 8 });
    expect(picture.scale).toMatchObject({ x: 1.5, y: 1.5 });
    expect((panel.display.children[0] as Graphics).context.instructions).toEqual([]);
    expect(panel.display.getLocalBounds()).toMatchObject({ x: 0, y: 0, width: 120, height: 65 });

    width.value = 6;
    height.value = 3;
    nextFrame(app);
    expect(panel.display.getLocalBounds()).toMatchObject({ x: 0, y: 0, width: 6, height: 3 });

    height.value = 0;
    nextFrame(app);
    expect(picture.visible).toBe(false);
    expect(panel.display.getLocalBounds()).toMatchObject({ width: 0, height: 0 });

    height.value = 24;
    art.value = { texture: second, slice: 0 };
    nextFrame(app);
    expect(panel.display.children).toContain(picture);
    expect(picture).toMatchObject({ texture: second, visible: true, leftWidth: 0 });
    expect(picture.scale.x).toBe(1);
    expect(first.listenerCount('update')).toBe(0);

    pixiCalls.render.mockClear();
    art.value = undefined;
    nextFrame(app);
    nextFrame(app);
    expect(pixiCalls.render).toHaveBeenCalledOnce();
    expect(picture.visible).toBe(false);
    expect(panel.display.getLocalBounds()).toMatchObject({ width: 10, height: 28 });

    art.value = { texture: second, slice: 3 };
    panel.destroy();
    expect(picture.destroyed).toBe(true);
    expect(second.listenerCount('update')).toBe(0);
    for (const asset of [first, second]) {
      expect(asset.destroyed).toBe(false);
      expect(asset.source.destroyed).toBe(false);
      asset.destroy(true);
    }
  });

  test('rejects invalid art on creation, including in an inactive button state', async () => {
    const image = texture();

    await open(mountFixture().mount, (host) => {
      for (const slice of [-1, NaN, Infinity, { top: 1, right: 1, bottom: -1, left: 1 }]) {
        expect(() => host.add(Panel, { inputs: { art: { texture: image, slice } } })).toThrow(
          /Invalid Pixora panel art slice/,
        );
      }

      for (const scale of [0, -1, NaN, Infinity]) {
        expect(() => host.add(Panel, { inputs: { art: { texture: image, slice: 3, scale } } })).toThrow(
          /Invalid Pixora panel art scale/,
        );
      }

      expect(() =>
        host.add(Button, {
          inputs: { label: 'Go', onTap: vi.fn<() => void>(), pressedArt: { texture: image, slice: -1 } },
        }),
      ).toThrow(/Invalid Pixora button pressedArt slice/);
      expect(host.children).toEqual([]);
    });

    image.destroy(true);
  });

  test('applies button state art with base art and fill fallbacks', async () => {
    const [idle, hover, press, off] = Array.from({ length: 4 }, () => ({ texture: texture(), slice: 7 }));
    const art = signal<PanelArt | undefined>(undefined);
    const hoverArt = signal<PanelArt | undefined>(undefined);
    const disabled = signal(false);
    let button!: Button;

    const app = await open(mountFixture().mount, (host) => {
      button = host.add(Button, {
        inputs: {
          label: 'Go',
          onTap: vi.fn<() => void>(),
          art,
          hoverArt,
          pressedArt: press,
          disabledArt: off,
          disabled,
        },
      });
    });
    const boundary = new EventBoundary(app.pixi.stage);
    const pointer = (type: string, x = 80) => {
      pixiPointer(boundary, type, 1, x, 20);
      nextFrame(app);
    };

    expect(button.display.children).toEqual([expect.any(Graphics), expect.any(Text)]);
    pixiCalls.render.mockClear();
    pointer('pointermove');
    expect(pixiCalls.render).toHaveBeenCalledOnce();
    expect((button.display.children[0] as Graphics).context.instructions).toMatchObject([
      { action: 'fill', data: { style: { color: 0x324d69 } } },
    ]);
    pointer('pointermove', 200);
    art.value = idle;
    hoverArt.value = hover;
    nextFrame(app);
    const picture = button.display.children.find(
      (child): child is NineSliceSprite => child instanceof NineSliceSprite,
    )!;

    expect(picture.texture).toBe(idle.texture);
    pixiCalls.render.mockClear();
    pointer('pointermove');
    expect(button.state.value).toBe('hovered');
    expect(picture.texture).toBe(hover.texture);
    nextFrame(app);
    nextFrame(app);
    expect(pixiCalls.render).toHaveBeenCalledOnce();
    hoverArt.value = undefined;
    expect(picture.texture).toBe(idle.texture);
    pointer('pointerdown');
    expect(button.state.value).toBe('pressed');
    expect(picture.texture).toBe(press.texture);
    disabled.value = true;
    expect(picture.texture).toBe(off.texture);
    pointer('pointerup');

    art.value = undefined;
    disabled.value = false;
    expect(picture.visible).toBe(false);
    expect((button.display.children[0] as Graphics).context.instructions).toMatchObject([
      { action: 'fill', data: { style: { color: 0x324d69 } } },
    ]);
    pointer('pointerdown');
    expect(picture.texture).toBe(press.texture);
    expect(picture.visible).toBe(true);

    app.destroy();
    for (const asset of [idle, hover, press, off]) {
      expect(asset.texture.destroyed).toBe(false);
      asset.texture.destroy(true);
    }
  });

  test('centers icons with and without text and watches caption changes', async () => {
    stubTextCanvas();
    const fixture = mountFixture();
    const fonts = new EventTarget();

    Object.assign(fixture.document, { fonts });
    const landscape = texture(30, 15);
    const portrait = texture(12, 36);
    const icon = signal<Texture | undefined>(landscape);
    const iconSize = signal(24);
    const label = signal('Go');
    const style = new TextStyle({ fontSize: 16 });
    const textStyle = signal(style);
    const width = signal(140);
    let button!: Button;

    const app = await open(fixture.mount, (host, layout) => {
      button = host.add(Button, {
        inputs: { icon, iconSize, label, textStyle, accessibleName: 'Play', onTap: vi.fn<() => void>() },
      });
      layout.root(host).add(button, { width, height: 40 });
    });
    const picture = button.display.children.find((child): child is Sprite => child instanceof Sprite)!;
    const caption = button.display.children.find((child): child is Text => child instanceof Text)!;
    const measure = CanvasTextMetrics.measureText.bind(CanvasTextMetrics);
    let extra = 0;

    vi.spyOn(CanvasTextMetrics, 'measureText').mockImplementation((...args) => {
      const metrics = measure(...args);

      return { ...metrics, width: metrics.width + extra + args[1].fontSize };
    });

    function checkPair() {
      const left = picture.x - picture.width / 2;
      const right = caption.x + caption.width / 2;

      expect((left + right) / 2).toBeCloseTo(width.value / 2);
      expect(caption.x - caption.width / 2 - picture.x - picture.width / 2).toBeCloseTo(8);
      expect([picture.y, caption.y]).toEqual([20, 20]);
    }

    function changesInOneDraw(change: () => void) {
      pixiCalls.render.mockClear();
      change();
      nextFrame(app);
      nextFrame(app);
      expect(pixiCalls.render).toHaveBeenCalledOnce();
      checkPair();
    }

    expect(picture).toMatchObject({ width: 24, height: 12, eventMode: 'none' });
    checkPair();
    changesInOneDraw(() => (label.value = 'Start'));
    changesInOneDraw(() => (textStyle.value = new TextStyle({ fontSize: 18 })));
    changesInOneDraw(() => (textStyle.value.fontSize = 22));
    changesInOneDraw(() => (icon.value = portrait));
    changesInOneDraw(() => (iconSize.value = 18));
    expect(picture).toMatchObject({ width: 6, height: 18 });
    changesInOneDraw(() => (width.value = 180));
    const prior = picture.x;

    changesInOneDraw(() => {
      extra = 20;
      fonts.dispatchEvent(new Event('loadingdone'));
    });
    expect(picture.x).toBe(prior - 10);

    label.value = '';
    expect(picture).toMatchObject({ x: 90, y: 20 });
    expect(caption.visible).toBe(false);
    const [[layer]] = vi.mocked(app.pixi.canvas.after).mock.calls;

    expect((layer as HTMLElement).children[0].setAttribute).toHaveBeenLastCalledWith('aria-label', 'Play');
    icon.value = undefined;
    expect(picture.visible).toBe(false);
    expect(caption).toMatchObject({ x: 90, y: 20 });
    icon.value = portrait;

    app.destroy();
    expect(picture.destroyed).toBe(true);
    expect(portrait.listenerCount('update')).toBe(0);
    expect(portrait.destroyed).toBe(false);
    expect(portrait.source.destroyed).toBe(false);
    landscape.destroy(true);
    portrait.destroy(true);
  });
});
