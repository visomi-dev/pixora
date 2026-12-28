/**
 * Pixora's 2D game framework and PixiJS exports.
 *
 * @packageDocumentation
 * @mergeModuleWith <project>
 */
import { version as packageVersion } from '../package.json';

export {
  /** Defers reactive notifications until the outer batch finishes. Reads within the batch see pending writes. */
  batch,
  /**
   * Creates a read-only Preact signal that derives its value from the signals read by its callback.
   * The result is calculated on demand and reused until its dependencies change.
   *
   * @example
   * ```ts
   * import { computed, signal } from 'pixora';
   *
   * const score = signal(10);
   * const displayScore = computed(() => `Score: ${score.value}`);
   * console.log(displayScore.value);
   * ```
   */
  computed,
  /**
   * Creates a writable Preact signal. A write invalidates tracked readers when the value changes.
   * Without an initial value the signal starts at undefined.
   *
   * @example
   * ```ts
   * import { signal } from 'pixora';
   *
   * const score = signal(0);
   * score.value += 10;
   * ```
   */
  signal,
  /** Runs the callback without tracking its signal reads in the surrounding computation. */
  untracked,
  /**
   * Read value to track the signal or use peek() for an untracked read.
   * subscribe() calls back immediately and on updates. Register its disposer with the owning scope.
   */
  type ReadonlySignal,
  /**
   * Assign to value to notify subscribers or read with peek() to avoid tracking.
   * subscribe() calls back immediately and on updates. Register its disposer with the owning scope.
   */
  type Signal,
} from '@preact/signals-core';

export { effect } from './reactive/effect';
export { Scope } from './reactive/scope';

/** The version of the installed Pixora package. */
export const version: string = packageVersion;

export { DestroyRef } from './di/destroy-ref';
export { createInjector, inject, InjectionToken, Injector, runInInjectionContext } from './di/injector';
export type { Provider, Type } from './di/injector';
export { defineObject, type FunctionalObject } from './objects/define-object';
export { onDestroy, onEnter, onExit, onInit, onPause, onPrepare, onResume, onUpdate } from './objects/lifecycle';
export { GameObject, type GameObjectDisplay } from './objects/game-object';
export { input, type InputSignal } from './objects/input';
export { ContainerObject, GraphicsObject, SpriteObject, TextObject } from './objects/pixi-objects';

export { AppTicker, createApp, type App, type AppOptions } from './app/create-app';
export type { AppRendererOptions } from './app/pixi-application';
export { RenderRequest } from './app/render-request';
export { Viewport, type ViewportOptions, type ViewportSize } from './app/viewport';
export { defineScene } from './scenes/define-scene';
export { SceneManager } from './scenes/scene-manager';
export { Scene } from './scenes/scene';

export { createEventBus, EventBus } from './events/create-event-bus';
export { Input } from './input/input-runtime';
export type { DeviceMotion, MotionPermission } from './input/device-motion';
export type { Keyboard } from './input/keyboard';
export type { Gesture, TouchGestures } from './input/touch-gestures';
export { injectPointer, type PointerDrag, type PointerInteraction, type PointerSample } from './input/inject-pointer';
export {
  VirtualButton,
  VirtualGamepad,
  VirtualJoystick,
  type GamepadButton,
  type GamepadButtonConfig,
  type JoystickDirection,
} from './input/virtual-gamepad';

export { tween, type Tween, type TweenEasing, type TweenStep } from './animation/tween';
export { asset, AssetRegistry, type AssetManifest } from './assets/asset-registry';

export { Layout } from './layout/layout-runtime';
export type {
  LayoutAlignment,
  LayoutItem,
  LayoutItemOptions,
  LayoutPadding,
  LayoutRect,
  LayoutRoot,
  LayoutRootOptions,
  LayoutSize,
} from './layout/layout-types';
export { Button, type ButtonState } from './ui/button';
export { Label } from './ui/label';
export { Panel, type PanelArt } from './ui/panel';
export { ScrollList } from './ui/scroll-list';

// PixiJS's own exports are re-exported unchanged. Pixora's exports are listed above.
export * from 'pixi.js';
