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
import { ButtonAccessibility, createButtonAccessibility } from '../ui/button-accessibility';

import { requestRenderOnHtmlTextReady } from './html-text-render';
import { initPixiApplication, type AppRendererOptions } from './pixi-application';
import { createRenderRequest, RenderRequest } from './render-request';
import { reportFrameError, runFrameStep } from './report-frame-error';
import { FontVersion, TextResolution } from './text-resolution';
import { type AnchorUpdate, UpdateAnchors } from './update-anchors';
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
  /** Defaults to 'on-demand'. Use 'always' to draw on every visible tick. */
  render?: 'on-demand' | 'always';
  /**
   * Shares keyboard input between the canvas and this app's focused Button overlays. Defaults to false.
   * Enter (including NumpadEnter), Space, and Tab keep their native behavior on buttons.
   * Held keys persist across focus moves within the app's canvas, buttons, and scroll regions.
   * Requires Pixora `1.0.0-beta.1` or later.
   */
  shareButtonKeys?: boolean;
};

/** An initialized Pixora app mounted in the browser. */
export type App<Scenes extends object = Record<string, unknown>> = {
  /** Registers scenes and schedules scene transitions. */
  readonly scenes: SceneManager<Scenes>;
  /** The logical viewport, safe area, and fit scale. */
  readonly viewport: Viewport;
  /** Resolves the app's services outside a scene. */
  readonly injector: Injector;
  /** The underlying PixiJS Application for renderer and display interop. */
  readonly pixi: Application;
  /**
   * Requests a draw on the next frame. Multiple requests share one draw.
   * Calls before the draw phase can draw in the current frame.
   * Call after changing PixiJS displays or textures directly outside an update or tween.
   * Requests after destruction have no effect.
   *
   * @example
   * ```ts
   * import { createApp } from 'pixora';
   *
   * const app = await createApp({ mount: document.body });
   * app.pixi.stage.alpha = 0.5;
   * app.requestRender();
   * ```
   */
  requestRender: () => void;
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
 * updates active objects, and flushes display bindings and layout. By default it draws
 * when needed, including during active updates and tweens. The ticker keeps running between draws.
 * Call `destroy()` on the returned app to release the canvas and its resources.
 *
 * @param options - The mount and optional settings for rendering, viewport, assets, services, and keyboard input.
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
      const accessibilityLayer = pixi.renderer.accessibility?.div;

      try {
        pixi.destroy({ removeView: true }, { children: true });
      } finally {
        accessibilityLayer?.remove();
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
  { mount, providers, assets, render: renderMode = 'on-demand', shareButtonKeys = false }: AppOptions,
  pixi: Application,
  scope: Scope,
  design?: ViewportSize,
): App<Scenes> {
  const services = new Scope();

  scope.onDestroy(() => services.dispose());

  const root = pixi.stage.addChild(new Container());
  const { viewport, textResolution, apply, fitBounds } = createViewport(mount, pixi, root, scope, design);

  mount.appendChild(pixi.canvas);
  apply();

  const draw = createRenderRequest();
  const requestRender = draw.request;
  let inFrame = false;
  let wasHidden = pixi.canvas.hidden;
  const queue = new FrameWriteQueue(requestRender);
  const updateAnchors = new Set<AnchorUpdate>();
  const layout = createLayoutRuntime({
    stage: pixi.stage,
    viewport,
    document: mount.ownerDocument,
    scope: services,
    resolution: () => readResolution(mount),
    requestRender,
  });
  const isClosing = () => draw.closing;
  const toViewport = (point: PointData) => root.toLocal(point);
  const inputRuntime = createInputRuntime(
    {
      canvas: pixi.canvas,
      screen: () => pixi.screen,
      document: mount.ownerDocument,
      sharedButtons: shareButtonKeys
        ? { mount, isFocusable: (target): boolean => buttons.isFocusable(target) }
        : undefined,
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
    requestRender,
  });
  const buttons = createButtonAccessibility(pixi, scope, scenes.buttonScenes, fitBounds, shareButtonKeys);
  const injector = createInjector([
    ...(providers ?? []),
    { provide: AssetRegistry, useFactory: () => createAssets(services) },
    { provide: EventBus, useFactory: () => createEventBus(services) },
    { provide: Input, useValue: appInput.input },
    { provide: DestroyRef, useValue: services },
    { provide: Viewport, useValue: viewport },
    { provide: TextResolution, useValue: textResolution ?? null },
    { provide: FontVersion, useValue: layout.fontVersion },
    { provide: Layout, useValue: layout.layout },
    { provide: AppTicker, useValue: pixi.ticker },
    { provide: UpdateAnchors, useValue: updateAnchors },
    { provide: RenderRequest, useValue: requestRender },
    { provide: SceneManager, useValue: scenes.manager },
    { provide: ObjectWriteQueue, useValue: queue },
    { provide: ButtonAccessibility, useValue: buttons.register },
  ]);
  const { ticker, canvas, renderer } = pixi;

  if (renderMode === 'on-demand') {
    requestRenderOnHtmlTextReady(renderer, scope, requestRender);
  }

  const document = mount.ownerDocument;
  // Pixi replaces the public WebGPU device when restoration completes.
  const readDevice = () => ('gpu' in renderer ? renderer.gpu.device : undefined);
  let device = readDevice();
  const onVisibilityChange = () => {
    if (!document.hidden) {
      requestRender();
    }
  };

  renderer.on('resize', requestRender);
  canvas.addEventListener('webglcontextrestored', requestRender);
  document.addEventListener('visibilitychange', onVisibilityChange);
  scope.onDestroy(() => {
    renderer.off('resize', requestRender);
    canvas.removeEventListener('webglcontextrestored', requestRender);
    document.removeEventListener('visibilitychange', onVisibilityChange);
  });
  services.onDestroy(inputRuntime.clear);
  scope.onDestroy(scenes.destroy);

  function render(): void {
    draw.pending = false;

    try {
      pixi.render();
    } catch (error) {
      requestRender();
      reportFrameError(error);
    }
  }

  function drawFrame(): void {
    const hidden = canvas.hidden;
    const nextDevice = readDevice();

    if ((wasHidden && !hidden) || device !== nextDevice) {
      requestRender();
    }

    wasHidden = hidden;
    device = nextDevice;

    if (draw.closing) {
      return;
    }

    for (const update of hidden ? [] : updateAnchors) {
      try {
        update(pixi.stage);
      } catch (error) {
        reportFrameError(error);
      }

      if (draw.closing) {
        return;
      }
    }

    runFrameStep(buttons.sync);

    if (!draw.closing && !hidden && (renderMode === 'always' || draw.pending)) {
      render();
    }
  }

  function frame(): void {
    if (draw.closing || inFrame) {
      return;
    }

    inFrame = true;

    try {
      let viewportChanged = false;

      runFrameStep(() => {
        viewportChanged = apply();

        if (viewportChanged) {
          requestRender();
        }
      });

      if (draw.closing) {
        return;
      }

      runFrameStep(scenes.advance);

      runFrameStep(inputRuntime.flush);
      runFrameStep(() => scenes.update(ticker.deltaMS));

      if (draw.closing) {
        return;
      }

      runFrameStep(() => queue.flush());

      if (!draw.closing) {
        runFrameStep(() => layout.flush(viewportChanged));
      }

      drawFrame();
    } finally {
      inFrame = false;

      if (draw.closing) {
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
  pixi.start();

  return {
    pixi,
    viewport,
    scenes: scenes.manager,
    injector,
    requestRender,
    destroy() {
      if (draw.closing) {
        return;
      }

      draw.closing = true;

      if (!inFrame) {
        scope.dispose();
      }
    },
  };
}
