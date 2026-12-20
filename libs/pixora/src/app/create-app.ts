import { Container, type Application, type Ticker } from 'pixi.js';

import { DestroyRef } from '../di/destroy-ref.js';
import { createInjector, InjectionToken, type Injector, type Provider } from '../di/injector.js';
import { ObjectWriteQueue } from '../objects/construction.js';
import { FrameWriteQueue } from '../reactive/frame-write-queue.js';
import { Scope } from '../reactive/scope.js';
import { createSceneManager, SceneManager } from '../scenes/scene-manager.js';

import { initPixiApplication, type AppRendererOptions } from './pixi-application.js';
import { runFrameStep } from './report-frame-error.js';
import {
  createViewport,
  getDesignSize,
  readMount,
  readResolution,
  rendererSize,
  Viewport,
  type ViewportOptions,
  type ViewportSize,
} from './viewport.js';

/** Options for mounting a Pixora app. */
export type AppOptions = {
  /** Element whose content area defines the available canvas size. Size this element in CSS. */
  mount: HTMLElement;
  /** Services shared by this app's scene entries. */
  providers?: readonly Provider[];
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
  /** Stops the ticker and disposes scenes, services, the renderer, and the canvas. Safe to call again. */
  destroy: () => void;
};

/** Injects the private PixiJS ticker owned by the app. */
export const AppTicker = new InjectionToken<Ticker>('Pixora app ticker');

/** Initializes the renderer, mounts the canvas, and starts the frame loop. */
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
  { mount, providers }: AppOptions,
  pixi: Application,
  scope: Scope,
  design?: ViewportSize,
): App<Scenes> {
  const services = new Scope();

  scope.onDestroy(() => services.dispose());

  const root = pixi.stage.addChild(new Container());
  const { viewport, apply } = createViewport(mount, pixi, root, scope, design);
  const queue = new FrameWriteQueue();
  let closing = false;
  let inFrame = false;
  const isClosing = () => closing;
  const scenes = createSceneManager<Scenes>(root, () => injector, isClosing);
  const injector = createInjector([
    ...(providers ?? []),
    { provide: DestroyRef, useValue: services },
    { provide: Viewport, useValue: viewport },
    { provide: AppTicker, useValue: pixi.ticker },
    { provide: SceneManager, useValue: scenes.manager },
    { provide: ObjectWriteQueue, useValue: queue },
  ]);
  const { ticker } = pixi;

  scope.onDestroy(scenes.destroy);

  function frame(): void {
    if (closing || inFrame) {
      return;
    }

    inFrame = true;

    try {
      runFrameStep(apply);

      if (closing) {
        return;
      }

      runFrameStep(scenes.advance);

      // Input will run here, before game objects and tweens update.
      runFrameStep(() => scenes.update(ticker.deltaMS));

      if (closing) {
        return;
      }

      runFrameStep(() => queue.flush());

      // Layout will run here, after the binding writes and before rendering.
      if (!closing && !pixi.canvas.hidden) {
        runFrameStep(() => pixi.render());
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
