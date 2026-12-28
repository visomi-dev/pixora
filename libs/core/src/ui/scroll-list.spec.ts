import { expect, test, vi } from 'vitest';

import { pixiCalls } from '../../test/app-fixture';
import { items, start } from '../../test/scroll-list-fixture';
import { defineObject, Input, onInit, type PointerDrag, ScrollList, signal } from '../index';

test('clips to the padded window and supports taps, press cancellation, and horizontal drags', async () => {
  const { list, rows, tap, pointer } = await start();
  const phases: PointerDrag['phase'][] = [];

  rows[0].observation.onDrag(({ phase }) => phases.push(phase));
  expect(list.maxPosition.value).toBe(225);
  expect(rows[0].boxSize.value.width).toBe(160);

  pointer('down', 50, 30);
  pointer('up', 52, 33);
  expect(tap).toHaveBeenCalledOnce();

  phases.length = 0;
  pointer('down', 50, 32);
  expect(rows[0].state.value).toBe('pressed');
  pointer('move', 50, 28);
  expect(list.position.value).toBe(0);
  expect(rows[0].state.value).toBe('pressed');
  pointer('move', 50, 20);
  expect(list.position.value).toBe(8);
  expect(rows[0].state.value).toBe('idle');
  pointer('up', 50, 20);
  expect(phases).toEqual(['start', 'move', 'cancel']);
  expect(tap).toHaveBeenCalledOnce();

  list.scrollTo(0);
  phases.length = 0;
  pointer('down', 50, 37);
  pointer('move', 59, 37);
  pointer('move', 59, 9);
  pointer('up', 59, 9);
  expect(list.position.value).toBe(0);
  expect(phases).toContain('end');
  expect(phases).not.toContain('cancel');

  // Padding still hits the list itself.
  pointer('down', 50, 8);
  pointer('move', 50, 0);
  expect(list.position.value).toBe(4);
  pointer('up', 50, 0);
  list.scrollTo(48);
  // Row 1 extends into the top padding, but must not receive a press there.
  pointer('down', 50, 7);
  pointer('up', 50, 7);
  expect(tap).toHaveBeenCalledOnce();
});

test('decays, finishes at the exact boundary, and draws nothing while idle', async () => {
  const { list, pointer, tick } = await start();

  pointer('down', 40, 100);
  pointer('move', 40, 76);
  pointer('move', 40, 45);
  pointer('up', 40, 45);
  const first = list.position.value;

  tick();
  const second = list.position.value;

  tick();
  const third = list.position.value;

  expect(second - first).toBeGreaterThan(third - second);
  expect(third - second).toBeGreaterThan(0);

  for (let frame = 0; frame < 100; frame++) {
    tick();
  }

  expect(list.position.value).toBe(list.maxPosition.value);
  pixiCalls.render.mockClear();
  tick();
  tick();
  expect(pixiCalls.render).not.toHaveBeenCalled();
});

test('coasts when flick events are close together but released in a slow frame', async () => {
  const { list, pointer, tick } = await start();

  pointer('down', 40, 80);
  pointer('move', 40, 62);
  // The ticker publishes with its previous lastTime, before updating it.
  pointer('move', 40, 50, { eventMs: 16, frameMs: 128 });
  const dragged = list.position.value;

  expect(dragged).toBe(26);
  pointer('up', 40, 50, { eventMs: 16, frameMs: 128 });
  tick();

  expect(list.position.value).toBeGreaterThan(dragged);
});

test.each([16, 128])('releases no inertia after a hold with a %i ms release frame', async (frameMs) => {
  const { list, pointer, tick } = await start();

  pointer('down', 40, 80);
  pointer('move', 40, 62);
  pointer('move', 40, 50, { frameMs });
  pointer('up', 40, 50, { eventMs: 128, frameMs });
  tick();

  expect(list.position.value).toBe(26);
});

test.each([0, null, NaN])('ends a drag safely with unusable event intervals (%s)', async (eventMs) => {
  const { list, pointer, tick } = await start();

  pointer('down', 40, 80, { eventMs });
  pointer('move', 40, 62, { eventMs });
  pointer('move', 40, 50, { eventMs });
  pointer('up', 40, 50, { eventMs });
  tick();

  expect(list.position.value).toBe(26);
});

test('stops coasting on a new press and releases no inertia after cancel', async () => {
  const { list, tap, app, pointer, tick, view } = await start();
  const flick = () => {
    pointer('down', 40, 80);
    pointer('move', 40, 62);
    pointer('move', 40, 50);
  };

  flick();
  pointer('up', 40, 50);
  pointer('down', 40, 50);
  const stopped = list.position.value;

  pointer('up', 40, 50);
  tick();
  expect(stopped).toBeGreaterThan(26);
  expect(list.position.value).toBe(stopped);
  expect(tap).not.toHaveBeenCalled();

  list.scrollTo(0);
  flick();
  pointer('down', 40, 60, { id: 3 });
  pointer('move', 40, 20, { id: 3 });
  expect(list.position.value).toBe(26);
  view.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 2 }));
  pointer('up', 40, 50);
  tick();
  expect(list.position.value).toBe(26);
  app.destroy();
});

test('gives a nested list priority and chains wheel movement to its outer list', async () => {
  let inner!: ScrollList;
  const tap = vi.fn();
  const { list, pointer, tick, wheel } = await start({}, (outer) => {
    outer.content.children.forEach((row) => row.destroy());
    inner = outer.content.add(ScrollList, { inputs: { accessibleName: 'Inner' } });
    outer.layout.add(inner, { width: '100%', height: 100 });
    items(inner, 5, tap);
    items(outer, 3);
  });

  pointer('down', 5, 95);
  pointer('move', 5, 73);
  pointer('up', 5, 73);
  expect(list.position.value).toBeGreaterThan(18);
  pointer('down', 40, 30);
  const stopped = list.position.value;

  pointer('up', 40, 30);
  expect(list.position.value).toBe(stopped);
  expect(tap).not.toHaveBeenCalled();
  list.scrollTo(0);
  tick();

  pointer('down', 40, 70);
  pointer('move', 40, 46);
  expect(inner.position.value).toBe(20);
  expect(list.position.value).toBe(0);
  pointer('up', 40, 46, { eventMs: 126, frameMs: 126 });

  expect(wheel(20)).toBe(true);
  tick();
  expect([inner.position.value, list.position.value]).toEqual([40, 0]);
  inner.scrollTo(inner.maxPosition.value);
  expect(wheel(20)).toBe(true);
  tick();
  expect([inner.position.value, list.position.value]).toEqual([inner.maxPosition.value, 20]);

  inner.content.children.slice(1).forEach((row) => row.destroy());
  list.scrollTo(0);
  tick();
  pointer('down', 40, 70);
  pointer('move', 40, 46);
  expect(inner.position.value).toBe(0);
  expect(list.position.value).toBe(20);
});

test('reveals a nested button through both scroll windows', async () => {
  let inner!: ScrollList;
  const { list, layer, tick } = await start({}, (outer) => {
    outer.content.children.forEach((row) => row.destroy());
    inner = outer.content.add(ScrollList, { inputs: { accessibleName: 'Inner', padding: 5 } });
    outer.layout.add(inner, { width: '100%', height: 160 });
    items(inner, 5);
    items(outer, 3);
  });
  const lastInner = layer.children[6];

  lastInner.focus();
  tick();

  expect(inner.position.value).toBe(100);
  expect(list.position.value).toBe(55);
  expect(lastInner.style).toMatchObject({ height: '50px' });
});

test('keeps the current position on growth and stops inertia on content shrink or window growth', async () => {
  const { list, rows, height, pointer, tick } = await start();
  const flick = () => {
    pointer('down', 40, 95);
    pointer('move', 40, 58);
    pointer('up', 40, 58);
  };

  list.scrollTo(40);
  items(list, 1);
  tick();
  expect(list.position.value).toBe(40);

  flick();
  rows[5].destroy();
  tick();
  const shrunk = list.position.value;

  tick();
  expect(list.position.value).toBe(shrunk);
  list.scrollTo(0);
  flick();
  height.value = 135;
  tick();
  const resized = list.position.value;

  tick();
  expect(list.position.value).toBe(resized);
});

test('converts wheel modes and fit, CSS, and object scales, and prevents default only when consumed', async () => {
  const { list, canvasRect, wheel, tick, height } = await start({ viewport: { mode: 'fit', width: 160, height: 120 } });

  list.display.scale.set(0.5);
  canvasRect.width = 640;
  canvasRect.height = 480;

  expect(wheel(32, { ctrlKey: true })).toBe(false);
  expect(wheel(32, { deltaX: 40 })).toBe(false);
  expect(wheel(32, { x: 220 })).toBe(false);
  expect(wheel(-32)).toBe(false);
  expect(wheel(32)).toBe(true);
  expect(list.position.value).toBe(0);
  tick();
  expect(list.position.value).toBe(16);

  expect(wheel(2, { mode: 1 })).toBe(true);
  expect(wheel(1, { mode: 2 })).toBe(true);
  tick();
  expect(list.position.value).toBe(132);

  expect(wheel(500)).toBe(true);
  expect(wheel(1)).toBe(false);
  tick();
  expect(list.position.value).toBe(225);
  expect(wheel(1)).toBe(false);
  expect(wheel(-10)).toBe(true);

  list.scrollTo(0);
  expect(wheel(300)).toBe(true);
  height.value = 320;
  expect(wheel(20)).toBe(false);
  tick();
  expect(list.position.value).toBe(25);
});

test('routes keys from the region and buttons, preserves shared held keys, and reveals focus', async () => {
  const { app, list, region, layer, last, key, tick, tap, document, shown } = await start({ shareButtonKeys: true });
  const first = layer.children[1];
  const keyboard = app.injector.get<Input>(Input).keyboard;
  const held = keyboard.isHeld('KeyW');
  const canvas = app.pixi.canvas;

  expect(region.setAttribute.mock.calls).toEqual([
    ['role', 'group'],
    ['aria-label', 'Rows'],
  ]);
  expect(region.hidden).toBe(false);
  expect(last.hidden).toBe(false);
  expect(last.style).toMatchObject({ top: '109px', height: '1px' });
  canvas.focus();
  key(canvas, 'KeyW');

  region.focus();
  expect(key(region, 'ArrowUp')).toBe(false);
  expect(key(region, 'ArrowDown')).toBe(true);
  tick();
  expect(list.position.value).toBe(40);
  expect(keyboard.isHeld('ArrowDown').value).toBe(false);
  expect(held.value).toBe(true);
  expect(region.style).toMatchObject({ outline: '2px solid white', pointerEvents: 'none' });

  expect(key(region, 'PageDown')).toBe(true);
  tick();
  expect(list.position.value).toBe(130);
  expect(key(region, ' ', { shiftKey: true })).toBe(true);
  tick();
  expect(list.position.value).toBe(40);
  expect(key(region, 'End')).toBe(true);
  tick();
  expect(list.position.value).toBe(225);
  expect(key(region, 'ArrowDown')).toBe(false);
  expect(key(region, 'Home')).toBe(true);
  tick();

  last.focus();
  tick();
  expect(document.activeElement).toBe(last);
  expect(last.style).toMatchObject({ top: '60px', height: '50px' });
  expect(list.position.value).toBe(225);
  expect(key(last, 'ArrowUp', { ctrlKey: true })).toBe(false);
  expect(key(last, ' ', {})).toBe(false);
  expect(key(last, 'Enter')).toBe(false);
  last.dispatchEvent(new Event('click'));
  expect(tap).toHaveBeenCalledOnce();
  expect(key(last, 'ArrowUp')).toBe(true);
  tick();
  expect(list.position.value).toBe(185);
  first.focus();
  tick();
  expect(list.position.value).toBe(0);
  expect(held.value).toBe(true);
  key(first, 'KeyW', undefined, 'keyup');
  tick();
  expect(held.value).toBe(false);

  shown.value = false;
  tick();
  expect(region.hidden).toBe(true);
  expect(last.hidden).toBe(true);
  expect(document.activeElement).toBe(canvas);
});

test('drops queued input at a modal, pauses inertia, and restores the region when uncovered', async () => {
  const { app, list, region, last, wheel, key, pointer, tick, document } = await start();

  region.focus();
  expect(wheel(25)).toBe(true);
  const opening = app.scenes.push('modal', undefined, { modal: true });

  tick();

  await opening;

  expect(list.position.value).toBe(0);
  expect(region.hidden).toBe(true);
  expect(last.hidden).toBe(true);
  expect(document.activeElement).toBe(app.pixi.canvas);
  expect(wheel(25)).toBe(false);
  expect(key(region, 'ArrowDown')).toBe(false);
  const closing = app.scenes.pop();

  tick();

  await closing;

  expect(region.hidden).toBe(false);
  pointer('down', 40, 80);
  pointer('move', 40, 50);
  pointer('up', 40, 50);
  const coast = list.position.value;
  const pause = app.scenes.push('modal', undefined, { modal: true });

  tick();

  await pause;

  tick();
  expect(list.position.value).toBe(coast);
  const resume = app.scenes.pop();

  tick();

  await resume;

  expect(list.position.value).toBeGreaterThan(coast);
});

test('clamps shrink and outer allocation changes, and reveals ordinary, tall and nested descendants', async () => {
  const allocatedHeight = signal(120);
  const allocatedWidth = signal(160);
  const { list, rows, tick, region, last } = await start({}, (object, scene, layout) => {
    layout.root(scene).add(object, { width: allocatedWidth, height: allocatedHeight });
  });

  expect(rows[0].boxSize.value.width).toBe(140);
  expect(() => list.scrollTo(NaN)).toThrow(/finite position/);
  expect(() => list.scrollTo(Infinity)).toThrow(/finite position/);
  expect(() => list.scrollIntoView(list)).toThrow(/descendant/);
  list.scrollTo(-25);
  expect(list.position.value).toBe(0);
  list.scrollIntoView(rows[2]);
  expect(list.position.value).toBe(60);
  list.scrollIntoView(rows[2]);
  expect(list.position.value).toBe(60);
  list.scrollIntoView(rows[0]);
  expect(list.position.value).toBe(0);

  const tall = list.content.add(ScrollList, { inputs: { accessibleName: 'Tall' } });

  list.layout.add(tall, { height: 175, width: '100%' });
  const nested = items(tall, 3);

  tick();
  list.scrollIntoView(tall);
  expect(list.position.value).toBe(330);
  list.scrollIntoView(nested[2]);
  expect(list.position.value).toBe(380);
  tall.destroy();

  allocatedWidth.value = 130;
  allocatedHeight.value = 145;
  tick();
  expect(rows[0].boxSize.value.width).toBe(110);
  expect(list.position.value).toBe(200);
  rows[5].destroy();
  tick();
  expect(list.position.value).toBe(145);
  allocatedHeight.value = 600;
  tick();
  expect(list.position.value).toBe(0);
  expect(region.hidden).toBe(true);
  expect(last.remove).toHaveBeenCalledOnce();

  allocatedHeight.value = 100;
  list.display.x = -500;
  tick();
  expect(region.hidden).toBe(true);
});

test('supports subclass and functional initialization and cleans up during drags and inertia', async () => {
  class RowList extends ScrollList {
    override onInit(): void {
      super.onInit();
      items(this, 4);
    }
  }

  const FunctionalList = defineObject(ScrollList, (host) => {
    onInit(() => {
      items(host, 3);
    });

    return {};
  });

  let subclass!: RowList;
  let functional!: ScrollList;
  const { app, list, rows, layer, region, pointer, wheel, tick } = await start({}, (_list, scene) => {
    subclass = scene.add(RowList, { inputs: { accessibleName: 'Class', width: 150, height: 80, x: 190 } });
    functional = scene.add(FunctionalList, {
      inputs: { accessibleName: 'Function', width: 150, height: 80, x: 190, y: 100 },
    });
  });

  expect(subclass.maxPosition.value).toBe(120);
  expect(functional.maxPosition.value).toBe(70);
  pointer('down', 40, 35);
  rows[0].destroy();
  pointer('move', 40, 17);
  expect(list.position.value).toBe(14);
  list.destroy();
  pointer('up', 40, 17);
  expect(region.remove).toHaveBeenCalledOnce();
  expect(wheel(40)).toBe(false);

  pointer('down', 220, 165);
  pointer('move', 220, 139);
  pointer('up', 220, 139);
  const position = functional.position.value;
  const closing = app.scenes.goTo('modal');

  tick();

  await closing;

  expect(functional.position.value).toBeLessThanOrEqual(position);
  expect(functional.scope.disposed).toBe(true);
  app.destroy();
  expect(layer.remove).toHaveBeenCalledOnce();
});
