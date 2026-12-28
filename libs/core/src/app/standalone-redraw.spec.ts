import { afterEach, describe, expect, test } from 'vitest';

import { mountFixture, nextFrame, pixiCalls, pixiPointer } from '../../test/app-fixture';
import {
  type App,
  Button,
  createApp,
  defineScene,
  EventBoundary,
  Label,
  onInit,
  Panel,
  Scene,
  signal,
  SpriteObject,
  TextObject,
  Texture,
} from '../index';

type Scenes = { play: undefined };

let app: App<Scenes>;

afterEach(() => app?.destroy());

async function openStandalone(form: 'function' | 'class', compose: (host: Scene) => void) {
  class Standalone extends Scene {
    override onInit() {
      compose(this);
    }
  }

  const functional = defineScene((host) => {
    onInit(() => compose(host));
  });

  const created = await createApp<Scenes>({ mount: mountFixture().mount });

  app = created;
  app.scenes.register('play', form === 'class' ? Standalone : functional);
  const transition = app.scenes.goTo('play');

  nextFrame(app);

  await transition;

  pixiCalls.render.mockClear();
  nextFrame(app);
  expect(pixiCalls.render).not.toHaveBeenCalled();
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

const panelInputs = ['fill', 'width', 'stroke', 'radius'] as const;

function panelChanges() {
  const fill = signal(0x203044);
  const width = signal(160);
  const stroke = signal({ color: 0xffffff, width: 1 });
  const radius = signal(8);

  return {
    inputs: { fill, width, stroke, radius },
    changes: {
      fill: () => (fill.value = 0x415263),
      width: () => (width.value = 180),
      stroke: () => (stroke.value = { color: 0xffffff, width: 3 }),
      radius: () => (radius.value = 12),
    },
  };
}

describe.each(['function', 'class'] as const)('%s scene', (form) => {
  test.each(panelInputs)('draws a standalone Panel after changing %s', async (name) => {
    const { inputs, changes } = panelChanges();

    await openStandalone(form, (host) => host.add(Panel, { inputs: { ...inputs, height: 44 } }));

    drawsOnce(changes[name]);
  });

  test.each([...panelInputs, 'label', 'disabled', 'textStyle'] as const)(
    'draws a standalone Button after changing %s',
    async (name) => {
      const { inputs, changes } = panelChanges();
      const label = signal('Play');
      const disabled = signal(false);
      const textStyle = signal({ fontSize: 16 });
      const update = {
        ...changes,
        label: () => (label.value = 'Start'),
        disabled: () => (disabled.value = true),
        textStyle: () => (textStyle.value = { fontSize: 24 }),
      };

      await openStandalone(form, (host) => {
        host.add(Button, { inputs: { ...inputs, label, disabled, textStyle, onTap: () => undefined } });
      });

      drawsOnce(update[name]);
    },
  );

  const pointerSteps = ['pointermove', 'pointerdown', 'pointerup'];

  test.each([
    { action: 'hover', previous: 'idle', state: 'hovered', step: 0 },
    { action: 'press', previous: 'hovered', state: 'pressed', step: 1 },
    { action: 'release', previous: 'pressed', state: 'hovered', step: 2 },
  ])('draws a standalone Button on $action', async ({ previous, state, step }) => {
    let button!: Button;

    await openStandalone(form, (host) => {
      button = host.add(Button, { inputs: { label: 'Play', onTap: () => undefined } });
    });

    const boundary = new EventBoundary(app.pixi.stage);
    const move = (event: string) => pixiPointer(boundary, event, 1, 80, 20);

    for (const event of pointerSteps.slice(0, step)) {
      move(event);
      nextFrame(app);
    }

    expect(button.state.value).toBe(previous);
    drawsOnce(() => move(pointerSteps[step]));
    expect(button.state.value).toBe(state);
  });
});

test.each([
  { name: 'Label', objectType: Label },
  { name: 'TextObject', objectType: TextObject },
])('draws standalone $name text and style bindings', async ({ objectType }) => {
  const text = signal('Before');
  const style = signal({ fontSize: 16 });
  let object!: TextObject;

  await openStandalone('function', (host) => {
    object = host.add(objectType, { inputs: { text, style } });
  });

  drawsOnce(() => (text.value = 'After'));
  expect(object.display.text).toBe('After');
  drawsOnce(() => (style.value = { fontSize: 24 }));
  expect(object.display.style.fontSize).toBe(24);
});

test('draws standalone SpriteObject texture and anchor bindings', async () => {
  const texture = signal(Texture.EMPTY);
  const anchor = signal(0);
  let object!: SpriteObject;

  await openStandalone('function', (host) => {
    object = host.add(SpriteObject, { inputs: { texture, anchor } });
  });

  drawsOnce(() => (texture.value = Texture.WHITE));
  expect(object.display.texture).toBe(Texture.WHITE);
  drawsOnce(() => (anchor.value = 0.5));
  expect(object.display.anchor).toMatchObject({ x: 0.5, y: 0.5 });
});
