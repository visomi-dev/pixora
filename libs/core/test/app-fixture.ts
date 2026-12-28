import {
  type ApplicationOptions,
  type Container,
  type EventBoundary,
  FederatedPointerEvent,
  type Ticker,
} from 'pixi.js';
import type * as Pixi from 'pixi.js';
import 'pixi.js/events';
import { afterEach, beforeEach, type Mock, vi } from 'vitest';

const pixiCalls: {
  init: Mock<(options: Partial<ApplicationOptions>) => void>;
  render: Mock<(stage: Container) => void>;
  resize: Mock<(width: number, height: number, resolution: number) => void>;
  destroy: Mock<() => void>;
} = vi.hoisted(() => ({
  init: vi.fn<(options: Partial<ApplicationOptions>) => void>(),
  render: vi.fn<(stage: Container) => void>(),
  resize: vi.fn<(width: number, height: number, resolution: number) => void>(),
  destroy: vi.fn(),
}));

export { pixiCalls };

vi.mock('pixi.js', async (importOriginal) => {
  const pixi = await importOriginal<typeof Pixi>();

  class TestApplication {
    readonly stage = new pixi.Container();
    readonly ticker = new pixi.Ticker();
    readonly rendererEvents = new pixi.Container();

    renderer?: {
      canvas: HTMLCanvasElement;
      screen: { width: number; height: number };
      resize: (width: number, height: number, resolution: number) => void;
      on: Pixi.Container['on'];
      off: Pixi.Container['off'];
      events: Pick<Pixi.EventSystem, 'mapPositionToPoint'>;
    };

    get canvas() {
      return this.renderer?.canvas;
    }

    get screen() {
      return this.renderer?.screen;
    }

    async init(options: Partial<ApplicationOptions>) {
      pixiCalls.init(options);
      this.renderer = {
        canvas: options.canvas as HTMLCanvasElement,
        screen: { width: options.width!, height: options.height! },
        resize: (width, height, resolution) => {
          this.renderer!.screen = { width, height };
          pixiCalls.resize(width, height, resolution);
          this.rendererEvents.emit('resize', width, height, resolution);
        },
        on: this.rendererEvents.on.bind(this.rendererEvents),
        off: this.rendererEvents.off.bind(this.rendererEvents),
        events: {
          mapPositionToPoint(point, x, y) {
            Object.assign(point, { x, y });
          },
        },
      };
      this.ticker.add(this.render, this, pixi.UPDATE_PRIORITY.LOW);
    }

    start() {
      this.ticker.start();

      // nextFrame advances the ticker manually from an exact starting time.
      this.ticker.lastTime = 0;
    }

    render() {
      pixiCalls.render(this.stage);
    }

    destroy() {
      this.ticker.destroy();
      this.rendererEvents.destroy();
      this.stage.destroy({ children: true });
      this.canvas?.remove();
      pixiCalls.destroy();
    }
  }

  return { ...pixi, Application: TestApplication };
});

type NotifyResize = (width: number, height: number) => void;

export let resize: NotifyResize;
export const resizeObservations = new WeakMap<object, { box: ResizeObserverBoxOptions; notify: NotifyResize }>();
export const disconnect: Mock<() => void> = vi.fn();

class TestResizeObserver {
  private readonly targets = new Set<Element>();

  constructor(private readonly callback: ResizeObserverCallback) {}

  observe(target: Element, { box = 'content-box' }: ResizeObserverOptions = {}) {
    const notify: NotifyResize = (width, height) => {
      this.callback([{ target, contentRect: { width, height } } as ResizeObserverEntry], this);
    };

    this.targets.add(target);
    resizeObservations.set(target, { box, notify });

    if (box === 'content-box') {
      resize = notify;
    }
  }

  unobserve(target: Element) {
    this.targets.delete(target);
    resizeObservations.delete(target);
  }

  disconnect() {
    for (const target of this.targets) {
      this.unobserve(target);
    }
    disconnect();
  }
}

export function mountFixture(width = 640, height = 480, devicePixelRatio = 1) {
  const probes = new Set<object>();
  const zeroInsets = { paddingLeft: '0px', paddingRight: '0px', paddingTop: '0px', paddingBottom: '0px' };
  const insets = { ...zeroInsets };
  const canvasRect = { left: 0, top: 0, width, height };
  const view = Object.assign(new EventTarget(), {
    devicePixelRatio,
    innerWidth: width,
    innerHeight: height,
    getComputedStyle: (element: object) => (probes.has(element) ? insets : zeroInsets),
  });
  const documentTarget = Object.assign(new EventTarget(), {
    hidden: false,
    defaultView: view,
    activeElement: null as EventTarget | null,
  });
  const canvases: (EventTarget & { after: Mock<(element: TestElement) => void>; remove: Mock<() => boolean> })[] = [];
  const mounted = new Set<object>();
  const document = Object.assign(documentTarget, {
    documentElement: {
      appendChild(element: TestElement) {
        probes.add(element);
        element.remove.mockImplementation(() => {
          probes.delete(element);
        });

        return element;
      },
    },
    createElement(tag: string) {
      if (tag !== 'canvas') {
        const element = new TestElement();

        element.focus = () => {
          if (!element.hidden && !element.disabled) {
            focus(element);
          }
        };

        return element;
      }

      const canvas = Object.assign(new EventTarget(), {
        hidden: false,
        style: {},
        tabIndex: -1,
        ownerDocument: documentTarget,
        focus: () => focus(canvas),
        after: vi.fn<(element: TestElement) => void>(),
        getBoundingClientRect: () => canvasRect,
        remove: vi.fn(() => mounted.delete(canvas)),
      });

      canvases.push(canvas);

      return canvas;
    },
  });
  const mount = Object.assign(new EventTarget(), {
    clientWidth: width,
    clientHeight: height,
    appendChild: vi.fn((canvas: object) => mounted.add(canvas)),
    ownerDocument: document,
  });

  function focus(element: EventTarget): void {
    const previous = document.activeElement;

    if (element === previous) {
      return;
    }

    document.activeElement = element;

    if (previous) {
      const blur = Object.defineProperty(Object.assign(new Event('blur'), { relatedTarget: element }), 'target', {
        value: previous,
      });

      // The Node event targets do not implement DOM capture.
      mount.dispatchEvent(blur);
      previous.dispatchEvent(blur);
    }

    element.dispatchEvent(new Event('focus'));
  }

  return {
    mount: mount as unknown as HTMLElement,
    appendChild: mount.appendChild,
    view,
    document,
    mounted,
    canvases,
    canvasRect,
    insets,
    probes,
  };
}

function frame(ticker: Ticker, dt = 16): void {
  ticker.update(ticker.lastTime + dt);
}

export function nextFrame(app: { pixi: { ticker: Ticker } }, dt?: number): void {
  frame(app.pixi.ticker, dt);
}

export function rootOf(app: { pixi: { stage: Container } }): Container {
  return app.pixi.stage.children[0];
}

export function syncTransforms(display: Container): void {
  // The node renderer double skips the transform pass Pixi hit testing depends on.
  display.getGlobalTransform(display.worldTransform);

  for (const child of display.children) {
    syncTransforms(child);
  }
}

export function pixiPointer(
  boundary: EventBoundary,
  type: string,
  pointerId: number,
  ...[x, y, timeStamp]: [x: number, y: number, timeStamp?: number]
): void {
  const event = new FederatedPointerEvent(boundary);

  if (timeStamp !== undefined) {
    const nativeEvent = Object.defineProperty(new Event(type), 'timeStamp', { value: timeStamp });

    Object.assign(event, { nativeEvent });
  }

  syncTransforms(boundary.rootTarget);
  Object.assign(event, { pointerId, type, pointerType: pointerId === 1 ? 'mouse' : 'touch', button: 0 });
  event.global.set(x, y);
  boundary.mapEvent(event);
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('ResizeObserver', TestResizeObserver);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

class TestElement extends EventTarget {
  readonly children: TestElement[] = [];
  readonly style = {};

  hidden = false;
  disabled = false;
  nextElementSibling: TestElement | null = null;
  remove = vi.fn<() => void>();
  setAttribute = vi.fn<(name: string, value: string) => void>();

  focus: () => void = () => undefined;

  getBoundingClientRect() {
    return { left: 0, top: 0, width: 640, height: 480 };
  }

  get firstElementChild() {
    return this.children[0] ?? null;
  }

  get offsetWidth() {
    return this.getBoundingClientRect().width;
  }

  get offsetHeight() {
    return this.getBoundingClientRect().height;
  }

  contains(element: TestElement) {
    return this.children.includes(element);
  }

  insertBefore(element: TestElement, next: TestElement | null) {
    const index = this.children.indexOf(element);

    if (index >= 0) {
      this.children.splice(index, 1);
    }

    this.children.splice(next ? this.children.indexOf(next) : this.children.length, 0, element);
    this.children.forEach((child, position) => {
      child.nextElementSibling = this.children[position + 1] ?? null;
    });
  }
}

export function stubTextCanvas(glyphWidth?: (fontSize: number) => number) {
  vi.stubGlobal('CanvasRenderingContext2D', class TestCanvasContext {});

  // Let Pixi run its real word-wrap algorithm with deterministic glyph widths in Node.
  vi.stubGlobal(
    'OffscreenCanvas',
    class TestCanvas {
      getContext() {
        return {
          font: '',
          measureText(text: string) {
            const size = glyphWidth ? Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10) : 10;

            return {
              width: text.length * (glyphWidth?.(size) ?? 5),
              actualBoundingBoxAscent: size * 0.8,
              actualBoundingBoxDescent: size * 0.2,
            };
          },
        };
      }
    },
  );
}
