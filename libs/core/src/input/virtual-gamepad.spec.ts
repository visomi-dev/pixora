import { EventBoundary, Text } from 'pixi.js';
import { expect, test, vi } from 'vitest';

import { mountFixture, nextFrame, pixiPointer, stubTextCanvas } from '../../test/app-fixture';
import {
  ContainerObject,
  createApp,
  type GamepadButtonConfig,
  inject,
  Layout,
  type LayoutItem,
  Scene,
  signal,
  VirtualButton,
  VirtualGamepad,
  VirtualJoystick,
} from '../index';

test('standalone controls use independent square layout boxes and reset when input is lost', async () => {
  stubTextCanvas();
  const { mount, view } = mountFixture(640, 480, 2);
  const app = await createApp<{ play: undefined }>({ mount, viewport: { mode: 'fit', width: 640, height: 480 } });
  const boundary = new EventBoundary(app.pixi.stage);
  const size = signal(80);
  let stick: VirtualJoystick;
  let fire: VirtualButton;
  let stickSlot: LayoutItem;
  let fireSlot: LayoutItem;

  class Play extends Scene {
    private readonly layout = inject(Layout);

    override onInit() {
      stick = this.add(VirtualJoystick, { inputs: { x: 10, y: 20, size } });
      const right = this.add(ContainerObject);

      fire = right.add(VirtualButton, { inputs: { label: 'FIRE', color: '#b14e55' } });
      stickSlot = this.layout.root(this).add(stick, { offset: { x: 30, y: 40 } });
      fireSlot = this.layout.root(right, { padding: 20 }).add(fire, { anchor: { x: 'end', y: 'end' } });
    }
  }

  app.scenes.register('play', Play);
  const entered = app.scenes.goTo('play');

  nextFrame(app);

  await entered;

  const label = fire!.display.children.find((child) => child instanceof Text)!;

  expect(stickSlot!.rect).toEqual({ x: 30, y: 40, width: 80, height: 80 });
  expect(fireSlot!.rect).toMatchObject({ width: 50, height: 50 });
  expect(label).toMatchObject({ x: 25, y: 25, text: 'FIRE', resolution: 2, anchor: { x: 0.5, y: 0.5 } });
  pixiPointer(boundary, 'pointerdown', 2, 80, 100);
  pixiPointer(boundary, 'pointermove', 2, 80, 150);
  pixiPointer(boundary, 'pointerdown', 3, 595, 435);
  pixiPointer(boundary, 'pointerdown', 4, 595, 435);
  nextFrame(app);
  expect(stick!.direction.value).toEqual({ x: 0, y: 1, angle: Math.PI / 2, magnitude: 1 });
  expect(fire!.pressed.value).toBe(true);
  pixiPointer(boundary, 'pointerup', 3, 595, 435);
  nextFrame(app);
  expect(fire!.pressed.value).toBe(true);

  view.dispatchEvent(new Event('blur'));
  nextFrame(app);
  expect(stick!.direction.value).toEqual({ x: 0, y: 0, angle: 0, magnitude: 0 });
  expect(fire!.pressed.value).toBe(false);
  size.value = 60;
  nextFrame(app);
  expect(stickSlot!.rect).toEqual({ x: 30, y: 40, width: 60, height: 60 });
  fire!.destroy();
  expect(label.destroyed).toBe(true);
  expect(fireSlot!.rect).toBeUndefined();
  app.destroy();
});

test('virtual gamepad reconfigures named buttons and releases removed controls', async () => {
  stubTextCanvas();
  const { mount } = mountFixture();
  const app = await createApp<{ play: undefined }>({ mount });
  const boundary = new EventBoundary(app.pixi.stage);
  const buttons = signal<readonly GamepadButtonConfig[]>([{ name: 'fire' }]);
  let gamepad: VirtualGamepad;

  class Play extends Scene {
    override onInit() {
      gamepad = this.add(VirtualGamepad, { inputs: { buttons } });
    }
  }

  app.scenes.register('play', Play);
  const entered = app.scenes.goTo('play');

  nextFrame(app);

  await entered;

  expect(gamepad!.children).toHaveLength(2);
  const fire = gamepad!.children[1] as VirtualButton;
  const off = vi.spyOn(fire.display, 'off');

  pixiPointer(boundary, 'pointerdown', 2, 117, 25);
  nextFrame(app);
  expect(gamepad!.buttonsPressed.value.has('fire')).toBe(true);
  expect(() => (buttons.value = [{ name: 'fire' }, { name: 'fire' }])).toThrow(
    'Duplicate VirtualGamepad button name: "fire".',
  );
  expect(gamepad!.children[1]).toBe(fire);
  expect(gamepad!.buttonsPressed.value.has('fire')).toBe(true);
  buttons.value = [{ name: 'fire' }, { name: 'dash', label: 'Dash', color: 0x4c6da1 }];
  nextFrame(app);
  expect(gamepad!.buttonsPressed.value.has('fire')).toBe(true);
  pixiPointer(boundary, 'pointerdown', 3, 174.5, 25);
  nextFrame(app);
  expect([...gamepad!.buttonsPressed.value]).toEqual(['fire', 'dash']);

  buttons.value = [{ name: 'dash', label: 'Boost', color: 0x3f876b }];
  nextFrame(app);
  expect([...gamepad!.buttonsPressed.value]).toEqual(['dash']);
  expect(fire.pressed.value).toBe(false);
  expect(off).toHaveBeenCalledWith('pointerdown', expect.any(Function));
  expect(fire.display.destroyed).toBe(true);
  const dash = gamepad!.children[1] as VirtualButton;

  expect(dash.x.value).toBe(92);
  expect(dash.color.value).toBe(0x3f876b);
  expect(dash.display.children.find((child) => child instanceof Text)?.text).toBe('Boost');
  buttons.value = [];
  expect(gamepad!.buttonsPressed.value.size).toBe(0);
  expect(gamepad!.children).toEqual([expect.any(VirtualJoystick)]);
  nextFrame(app);
  pixiPointer(boundary, 'pointerdown', 4, 40, 40);
  pixiPointer(boundary, 'pointermove', 4, 80, 40);
  nextFrame(app);
  expect(gamepad!.direction.value.x).toBe(1);
  app.destroy();
});
