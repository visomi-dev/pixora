import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiCalls, stubTextCanvas } from '../../test/app-fixture';
import {
  type App,
  Button,
  CanvasTextMetrics,
  createApp,
  defineScene,
  inject,
  Label,
  Layout,
  type LayoutItem,
  onInit,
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

let app: App<{ play: undefined }> | undefined;
let glyphScale = 0.5;

beforeEach(() => {
  glyphScale = 0.5;
  stubTextCanvas((fontSize) => fontSize * glyphScale);
});

afterEach(() => {
  app?.destroy();
  app = undefined;
});

const onTap = () => undefined;
const captionOf = (button: Button): Text =>
  button.display.children.find((child): child is Text => child instanceof Text)!;

describe.each(Object.entries(forms))('%s scenes', (_form, scene) => {
  async function open(mount: HTMLElement, compose: Compose) {
    const game = await createApp<{ play: undefined }>({ mount });

    app = game;
    game.scenes.register('play', scene(compose));
    const transition = game.scenes.goTo('play');

    nextFrame(game);

    await transition;

    return game;
  }

  test('keeps default text and standalone labels at the style size', async () => {
    const style = new TextStyle({ fontSize: 20, wordWrap: true, wordWrapWidth: 12 });
    let wrapped!: Label;
    let standalone!: Label;
    let button!: Button;

    await open(mountFixture().mount, (host, layout) => {
      wrapped = host.add(Label, { inputs: { text: 'three words here', style } });
      standalone = host.add(Label, { inputs: { text: 'Standalone', style, minFontSize: 8 } });
      button = host.add(Button, {
        inputs: { label: 'three words here', width: 50, height: 16, textStyle: style, onTap },
      });
      layout.root(host).add(wrapped, { width: 50, height: 16 });
    });

    expect(wrapped.display.style).toMatchObject({ fontSize: 20, wordWrap: true, wordWrapWidth: 50 });
    expect(standalone.display.style).toBe(style);
    expect(captionOf(button).style).toBe(style);
    expect(captionOf(button).position).toMatchObject({ x: 25, y: 8 });
  });

  test('fits a long word to Label width, stops at the minimum, and grows back before drawing', async () => {
    const text = signal('ABCDEFGHIJ');
    const width = signal(77);
    const minimum = signal<number | undefined>(8);
    const style = new TextStyle({ fontSize: 20 });
    let label!: Label;
    let slot!: LayoutItem;

    const game = await open(mountFixture().mount, (host, layout) => {
      label = host.add(Label, { inputs: { text, style, minFontSize: minimum } });
      slot = layout.root(host).add(label, { width });
    });

    expect(label.display.style).toMatchObject({ fontSize: 15, wordWrap: true, wordWrapWidth: 77 });
    expect(slot.rect?.height).toBe(15);
    width.value = 30;
    nextFrame(game);
    expect(label.display.style.fontSize).toBe(8);
    expect(label.display.width).toBe(40);

    text.value = 'Go';
    pixiCalls.render.mockImplementationOnce(() => expect(label.display.style.fontSize).toBe(20));
    nextFrame(game);
    expect(label.display.style.fontSize).toBe(20);

    text.value = 'ABCDEFGHIJ';
    nextFrame(game);
    expect(label.display.style.fontSize).toBe(8);
    minimum.value = 22;
    nextFrame(game);
    expect(label.display.style.fontSize).toBe(20);
    minimum.value = 8;
    width.value = 120;
    nextFrame(game);
    expect(label.display.style.fontSize).toBe(20);

    width.value = 30;
    minimum.value = undefined;
    nextFrame(game);
    expect(label.display.style.fontSize).toBe(20);
    slot.detach();
    expect(label.display.style).toBe(style);
  });

  test('fits wrapped Label height and leaves intrinsic axes unconstrained', async () => {
    const style = new TextStyle({ fontSize: 20, lineHeight: 24, letterSpacing: 2, stroke: { width: 2 }, padding: 4 });
    let label!: Label;
    let slot!: LayoutItem;

    const game = await open(mountFixture().mount, (host, layout) => {
      label = host.add(Label, { inputs: { text: 'a a a', style, minFontSize: 8 } });
      slot = layout.root(host).add(label, { width: 31, height: 30 });
    });

    expect(label.display.style).toMatchObject({
      fontSize: 12.5,
      lineHeight: 15,
      letterSpacing: 1.25,
      stroke: { width: 2 },
      padding: 4,
      wordWrapWidth: 31,
    });
    expect(label.display.height).toBe(30);

    slot.update({ width: 'intrinsic', height: 18 });
    nextFrame(game);
    expect(label.display.style).toMatchObject({ fontSize: 15, wordWrap: false });
    expect(slot.rect?.width).toBeGreaterThan(31);

    slot.update({ width: 31, height: 'intrinsic' });
    nextFrame(game);
    expect(label.display.style.fontSize).toBe(20);
    expect(slot.rect?.height).toBeGreaterThan(30);

    slot.update({ width: 'intrinsic' });
    nextFrame(game);
    expect(label.display.style).toBe(style);
    expect(slot.rect?.width).toBeGreaterThan(31);
  });

  test('fits a one-line Button in its allocated box, including the current icon and gap', async () => {
    const image = new Texture({ source: new TextureSource({ width: 12, height: 12 }), dynamic: true });
    const icon = signal<Texture | undefined>(undefined);
    const label = signal('ABCDE\nFGHI');
    const height = signal(44);
    const width = signal(96);
    const minimum = signal<number | undefined>(8);
    let button!: Button;

    const game = await open(mountFixture().mount, (host, layout) => {
      button = host.add(Button, {
        inputs: {
          label,
          minFontSize: minimum,
          textStyle: { fontSize: 20, wordWrap: true, wordWrapWidth: 10 },
          icon,
          onTap,
        },
      });
      layout.root(host).add(button, { width, height });
    });
    const caption = captionOf(button);

    expect(caption.text).toBe('ABCDE FGHI');
    expect(caption.style).toMatchObject({ fontSize: 17.5, wordWrap: false });
    icon.value = image;
    nextFrame(game);
    const picture = button.display.children.find((child): child is Sprite => child instanceof Sprite)!;

    expect(caption.style.fontSize).toBe(11);
    expect(picture.x - picture.width / 2).toBeCloseTo(4.5);
    expect(caption.x - caption.width / 2 - picture.x - picture.width / 2).toBeCloseTo(8);

    image.source.resize(6, 12);
    nextFrame(game);
    expect(caption.style.fontSize).toBe(13.5);

    height.value = 17;
    nextFrame(game);
    expect(caption.style.fontSize).toBe(9);
    height.value = 12;
    nextFrame(game);
    expect(caption.style.fontSize).toBe(8);

    height.value = 44;
    width.value = 160;
    label.value = 'Go';
    nextFrame(game);
    expect(caption.style.fontSize).toBe(20);
    icon.value = undefined;
    nextFrame(game);
    expect(caption.x).toBe(80);

    minimum.value = 20;
    width.value = 14;
    nextFrame(game);
    expect(caption.style.fontSize).toBe(20);

    minimum.value = undefined;
    nextFrame(game);
    expect(caption.style).toMatchObject({ fontSize: 20, wordWrap: true, wordWrapWidth: 10 });
    game.destroy();
    image.destroy(true);
  });

  test('refits shared styles and fonts once, with no idle draws or measurement', async () => {
    const fixture = mountFixture();
    const fonts = Object.assign(new EventTarget(), { check: () => true });
    const shared = new TextStyle({ fontSize: 20 });
    const style = signal(shared);
    let label!: Label;
    let button!: Button;
    let root!: ReturnType<Layout['root']>;

    Object.assign(fixture.document, { fonts });
    const game = await open(fixture.mount, (host, layout) => {
      root = layout.root(host);
      label = host.add(Label, { inputs: { text: 'ABCDEFGHIJ', style, minFontSize: 8 } });
      button = host.add(Button, {
        inputs: { label: 'ABCDEFGHIJ', textStyle: shared, width: 68, minFontSize: 8, onTap },
      });
      root.add(label, { width: 80 });
    });
    const caption = captionOf(button);

    expect(label.display.style.fontSize).toBe(16);
    expect(caption.style.fontSize).toBe(12);
    expect(shared).toMatchObject({ fontSize: 20, wordWrap: false });

    function refitsOnce(change: () => void, labelSize: number, buttonSize: number) {
      pixiCalls.render.mockClear();
      change();
      pixiCalls.render.mockImplementationOnce(() => {
        expect(label.display.style.fontSize).toBe(labelSize);
        expect(caption.style.fontSize).toBe(buttonSize);
      });
      nextFrame(game);
      nextFrame(game);
      expect(pixiCalls.render).toHaveBeenCalledOnce();
    }

    refitsOnce(() => (shared.fontSize = 11), 11, 11);
    refitsOnce(() => (shared.fontSize = 20), 16, 12);
    refitsOnce(() => (style.value = new TextStyle({ fontSize: 15 })), 15, 12);
    refitsOnce(
      () => {
        glyphScale = 0.625;
        fonts.dispatchEvent(new Event('loadingdone'));
      },
      12.5,
      9.5,
    );

    const measure = vi.spyOn(CanvasTextMetrics, 'measureText');

    root.invalidate();
    nextFrame(game);
    expect(measure).not.toHaveBeenCalled();

    pixiCalls.render.mockClear();
    nextFrame(game);
    nextFrame(game);
    expect(pixiCalls.render).not.toHaveBeenCalled();
    expect(measure).not.toHaveBeenCalled();
  });

  test('rejects invalid minimums for both controls', async () => {
    await open(mountFixture().mount, (host) => {
      for (const minFontSize of [0, -1, Infinity, -Infinity, NaN]) {
        expect(() => host.add(Label, { inputs: { minFontSize } })).toThrow(/Invalid Pixora minFontSize/);
        expect(() => host.add(Button, { inputs: { label: 'Go', minFontSize, onTap } })).toThrow(
          /Invalid Pixora minFontSize/,
        );
      }

      expect(host.children).toEqual([]);
    });
  });
});
