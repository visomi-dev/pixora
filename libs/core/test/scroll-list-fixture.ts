import { afterEach, type Mock, vi } from 'vitest';

import {
  type App,
  type AppOptions,
  Button,
  createApp,
  defineScene,
  EventBoundary,
  FederatedWheelEvent,
  inject,
  injectPointer,
  Layout,
  onInit,
  Scene,
  ScrollList,
  signal,
} from '../src/index';

import { mountFixture, nextFrame, pixiPointer, stubTextCanvas, syncTransforms } from './app-fixture';

class ObservedButton extends Button {
  readonly observation = injectPointer();
}

export const items = (list: ScrollList, count: number, tap: () => void = vi.fn()) =>
  Array.from({ length: count }, (_, index) => {
    const item = list.content.add(ObservedButton, { inputs: { label: `Row ${index + 1}`, onTap: tap } });

    list.layout.add(item, { width: '100%', height: 50 });

    return item;
  });

const apps: Pick<App, 'destroy'>[] = [];

afterEach(() => {
  apps.splice(0).forEach((app) => app.destroy());
});

export async function start(
  appOptions: Pick<AppOptions, 'shareButtonKeys' | 'viewport'> = {},
  compose?: (list: ScrollList, scene: Scene, layout: Layout) => void,
) {
  stubTextCanvas();
  const fixture = mountFixture(320, 240);
  const app = await createApp<{ play: undefined; modal: undefined }>({ mount: fixture.mount, ...appOptions });

  apps.push(app);
  const tap: Mock<() => void> = vi.fn();
  let list!: ScrollList;
  let rows!: ObservedButton[];
  const shown = signal(true);
  const height = signal(120);
  const play = defineScene((scene) => {
    const layout = inject(Layout);

    onInit(() => {
      list = scene.add(ScrollList, {
        inputs: { width: 180, height, padding: 10, gap: 5, accessibleName: 'Rows', visible: shown },
      });
      rows = items(list, 6, tap);
      compose?.(list, scene, layout);
    });
  });

  app.scenes.register('play', play);
  app.scenes.register('modal', Scene);
  const opening = app.scenes.goTo('play');

  nextFrame(app);

  await opening;

  const layer = fixture.canvases[0].after.mock.calls[0][0];
  const [region] = layer.children;
  const last = layer.children[6];
  const boundary = new EventBoundary(app.pixi.stage);
  const tick = (dt?: number) => nextFrame(app, dt);
  let eventTime = 0;
  const pointer = (
    type: 'down' | 'move' | 'up',
    x: number,
    y: number,
    { id = 2, frameMs = 16, eventMs = 16 }: { id?: number; frameMs?: number; eventMs?: number | null } = {},
  ) => {
    eventTime += eventMs ?? 0;
    pixiPointer(boundary, `pointer${type}`, id, x, y, eventMs === null ? undefined : eventTime);
    tick(frameMs);
  };
  const wheel = (
    deltaY: number,
    options: { mode?: number; x?: number; y?: number; deltaX?: number; ctrlKey?: boolean } = {},
  ) => {
    const event = new FederatedWheelEvent(boundary);
    const nativeEvent = new Event('wheel', { cancelable: true });

    Object.assign(event, {
      type: 'wheel',
      nativeEvent,
      deltaX: options.deltaX ?? 0,
      deltaY,
      deltaMode: options.mode ?? 0,
      ctrlKey: options.ctrlKey ?? false,
    });
    syncTransforms(app.pixi.stage);
    event.global.set(options.x ?? 30, options.y ?? 35);
    boundary.mapEvent(event);
    app.pixi.canvas.dispatchEvent(nativeEvent);

    return nativeEvent.defaultPrevented;
  };
  const key = (target: EventTarget, name: string, init?: KeyboardEventInit, type = 'keydown') => {
    const event = Object.assign(new Event(type, { cancelable: true }), {
      key: name,
      code: name === ' ' ? 'Space' : name,
      ...init,
    });

    target.dispatchEvent(event);
    Object.defineProperty(event, 'target', { value: target });
    fixture.mount.dispatchEvent(event);

    return event.defaultPrevented;
  };

  return { ...fixture, app, list, rows, shown, height, tap, layer, region, last, tick, pointer, wheel, key };
}
