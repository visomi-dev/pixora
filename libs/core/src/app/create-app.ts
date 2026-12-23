import { Container, Point, type Application, type PointData, type Ticker } from 'pixi.js';

import { type AssetManifest, AssetRegistry, createAssetViews } from '../assets/asset-registry';
import { DestroyRef } from '../di/destroy-ref';
import { createInjector, InjectionToken, type Injector, type Provider } from '../di/injector';
import { createEventBus, EventBus } from '../events/create-event-bus';
import { createInputRuntime, createInputView, Input } from '../input/input-runtime';
import { createLayoutRuntime, Layout } from '../layout/layout-runtime';
import { ObjectWriteQueue } from '../objects/construction';
import { FrameWriteQueue } from '../reactive/frame-write-queue';
import { Scope } from '../reactive/scope';
import { createSceneManager, SceneManager } from '../scenes/scene-manager';

import { BeforeRender, type BeforeRenderCallback } from './before-render';
import { initPixiApplication, type AppRendererOptions } from './pixi-application';
import { runFrameStep } from './report-frame-error';
import { TextResolution } from './text-resolution';
import {
  createViewport,
  getDesignSize,
  readMount,
  readResolution,
  rendererSize,
  Viewport,
  type ViewportOptions,
  type ViewportSize,
} from './viewport';

/** Options for mounting a Pixora app. */
export type AppOptions = {
  /** Element whose content area defines the available canvas size. Size this element in CSS. */
  mount: HTMLElement;
  /** Providers for the app injector. Individual scenes can override app providers. */
  providers?: readonly Provider[];
  /** Defines the asset keys and bundles available to this app and its scenes. */
  assets?: AssetManifest;
  /** Defaults to resize mode. */
  viewport?: ViewportOptions;
  /** Options that affect renderer selection and appearance. */
  renderer?: AppRendererOptions;
};

/** An initialized Pixora app mounted in the browser. */
export type App<Scenes extends object = Record<string, unknown>> = {
  /** Registers scenes and schedules scene transitions. */
  readonly scenes: SceneManager<Scenes>;
  /** The logical viewport and its fit scale. */
  readonly viewport: Viewport;
  /** Resolves the app's services outside a scene. */
  readonly injector: Injector;
  /** The underlying PixiJS Application for renderer and display interop. */
  readonly pixi: Application;
  /**
   * Stops the ticker and disposes scenes, services, the renderer, and the canvas.
   * Calls during a frame defer teardown to the end of that frame. Safe to call again.
   */
  destroy: () => void;
};

/** Injects the private PixiJS ticker owned by the app. */
export const AppTicker = new InjectionToken<Ticker>('Pixora app ticker');

/**
 * Initializes PixiJS, mounts an owned canvas, and starts the app's ticker.
 * Each frame applies viewport changes, advances one scene transition, publishes input,
 * updates active objects, flushes display bindings and layout, then renders.
 * Call `destroy()` on the returned app to release the canvas and its resources.
 *
 * @param options - The mount and optional renderer, viewport, asset, and service configuration.
 * @throws Rejects if initialization fails, including an invalid mount, fit size, or asset manifest.
 * If cleanup also fails, rejects with an `AggregateError` containing both failures.
 *
 * @example
 * ```ts
 * import { createApp, Scene } from 'pixora';
 *
 * const app = await createApp<{ title: undefined }>({ mount: document.body });
 * app.scenes.register('title', Scene);
 * await app.scenes.goTo('title');
 * // When leaving the game:
 * app.destroy();
 * ```
 */
export async function createApp<Scenes extends object = Record<string, unknown>>(
  options: AppOptions,
): Promise<App<Scenes>> {
  const scope = new Scope();

  try {
    const { mount } = options;

    if (!mount?.ownerDocument) {
      throw new Error('Pixora requires an HTML mount element.');
    }

    const design = getDesignSize(options.viewport);
    const initial = readMount(mount);
    const resolution = readResolution(mount);
    const pixi = await initPixiApplication(mount, rendererSize(initial, resolution), options.renderer);

    scope.onDestroy(() => {
      const { canvas } = pixi;

      try {
        pixi.destroy({ removeView: true }, { children: true });
      } finally {
        canvas.remove();
      }
    });

    return mountApp<Scenes>(options, pixi, scope, design);
  } catch (error) {
    try {
      scope.dispose();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Pixora app initialization and cleanup failed.', {
        cause: cleanupError,
      });
    }

    const message = error instanceof Error ? ` ${error.message}` : '';

    throw new Error(`Pixora app initialization failed.${message}`, { cause: error });
  }
}

function mountApp<Scenes extends object>(
  { mount, providers, assets }: AppOptions,
  pixi: Application,
  scope: Scope,
  design?: ViewportSize,
): App<Scenes> {
  const services = new Scope();

  scope.onDestroy(() => services.dispose());

  const root = pixi.stage.addChild(new Container());
  const { viewport, textResolution, apply } = createViewport(mount, pixi, root, scope, design);
  const queue = new FrameWriteQueue();
  const beforeRender = new Set<BeforeRenderCallback>();
  const layout = createLayoutRuntime(pixi.stage, viewport, mount.ownerDocument, services, () => readResolution(mount));
  let closing = false;
  let inFrame = false;
  const isClosing = () => closing;
  const toViewport = (point: PointData) => root.toLocal(point);
  const inputRuntime = createInputRuntime(
    {
      canvas: pixi.canvas,
      document: mount.ownerDocument,
      toViewport,
      position(event, requireInside): Point | undefined {
        if (pixi.canvas.hidden) {
          return;
        }

        const global = new Point();

        pixi.renderer.events.mapPositionToPoint(global, event.clientX, event.clientY);

        const local = toViewport(global);
        const { width, height } = viewport.size.peek();

        return !requireInside || (local.x >= 0 && local.y >= 0 && local.x < width && local.y < height)
          ? local
          : undefined;
      },
    },
    isClosing,
  );
  const createAssets = createAssetViews(assets ?? {});
  const appInput = createInputView(inputRuntime, services, true);
  const scenes = createSceneManager<Scenes>(root, () => injector, isClosing, {
    input: inputRuntime,
    setAppInputActive: appInput.setActive,
    createAssets,
  });
  const injector = createInjector([
    ...(providers ?? []),
    { provide: AssetRegistry, useFactory: () => createAssets(services) },
    { provide: EventBus, useFactory: () => createEventBus(services) },
    { provide: Input, useValue: appInput.input },
    { provide: DestroyRef, useValue: services },
    { provide: Viewport, useValue: viewport },
    { provide: TextResolution, useValue: textResolution ?? null },
    { provide: Layout, useValue: layout.layout },
    { provide: AppTicker, useValue: pixi.ticker },
    { provide: BeforeRender, useValue: beforeRender },
    { provide: SceneManager, useValue: scenes.manager },
    { provide: ObjectWriteQueue, useValue: queue },
  ]);
  const { ticker } = pixi;

  services.onDestroy(inputRuntime.clear);
  scope.onDestroy(scenes.destroy);

  function render(): void {
    for (const callback of beforeRender) {
      if (closing) {
        return;
      }

      runFrameStep(() => callback(pixi.stage));
    }

    if (!closing) {
      runFrameStep(() => pixi.render());
    }
  }

  function frame(): void {
    if (closing || inFrame) {
      return;
    }

    inFrame = true;

    try {
      let viewportChanged = false;

      runFrameStep(() => {
        viewportChanged = apply();
      });

      if (closing) {
        return;
      }

      runFrameStep(scenes.advance);

      runFrameStep(inputRuntime.flush);
      runFrameStep(() => scenes.update(ticker.deltaMS));

      if (closing) {
        return;
      }

      runFrameStep(() => queue.flush());

      if (!closing) {
        runFrameStep(() => layout.flush(viewportChanged));
      }

      if (!closing && !pixi.canvas.hidden) {
        render();
      }
    } finally {
      inFrame = false;

      if (closing) {
        runFrameStep(() => scope.dispose());
      }
    }
  }

  ticker.remove(pixi.render, pixi);
  scope.onDestroy(() => {
    ticker.stop();
    ticker.remove(frame);
  });
  ticker.add(frame);
  mount.appendChild(pixi.canvas);
  pixi.start();

  return {
    pixi,
    viewport,
    scenes: scenes.manager,
    injector,
    destroy() {
      if (closing) {
        return;
      }

      closing = true;

      if (!inFrame) {
        scope.dispose();
      }
    },
  };
}
