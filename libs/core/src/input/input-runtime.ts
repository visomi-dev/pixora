import { batch } from '@preact/signals-core';
import type { PointData } from 'pixi.js';

import { runFrameStep } from '../app/report-frame-error';
import { InjectionToken } from '../di/injector';
import type { Scope } from '../reactive/scope';

import { createDeviceMotion, type DeviceMotion } from './device-motion';
import { createKeyboard, type Keyboard, type SharedButtons } from './keyboard';
import { listen } from './listen';
import { createTouchGestures, type TouchGestures } from './touch-gestures';

/** Lazily provides input for the app or the current scene. Keyboard and gestures publish before
 * scene updates and reset when a modal blocks their view. Motion remains active until stopped or disposed.
 */
export type Input = {
  /**
   * Keyboard state and transitions for the focused canvas.
   * Set `shareButtonKeys` to also receive keys from focused buttons. Requires Pixora `1.0.0-beta.1` or later.
   */
  readonly keyboard: Keyboard;
  /** Gestures in logical viewport coordinates. */
  readonly gestures: TouchGestures;
  /** Optional motion sensors. Call start() to begin collecting readings. */
  readonly motion: DeviceMotion;
};

/**
 * Resolves the input view owned by the current scene or app injector. The owner releases its listeners.
 *
 * @example
 * ```ts
 * import { defineScene, inject, Input, onUpdate } from 'pixora';
 *
 * const Screen = defineScene(() => {
 *   const left = inject(Input).keyboard.isHeld('ArrowLeft');
 *   onUpdate(() => {
 *     if (left.value) {
 *       console.log('move left');
 *     }
 *   });
 * });
 * ```
 */
export const Input = new InjectionToken<Input>('Pixora input');

type Platform = {
  canvas: HTMLCanvasElement;
  document: Document;
  sharedButtons?: SharedButtons;
  toViewport: (global: PointData) => PointData;
  screen: () => { width: number; height: number };
  position: (event: PointerEvent, requireInside: boolean) => PointData | undefined;
};

export function createInputRuntime(platform: Platform, isClosing: () => boolean) {
  let pending: (() => void)[] = [];

  function enqueue(publish: () => void): boolean {
    if (isClosing()) {
      return false;
    }

    pending.push(publish);

    return true;
  }

  function flush(): void {
    const frame = pending;

    pending = [];

    for (const publish of frame) {
      if (isClosing()) {
        break;
      }

      runFrameStep(() => batch(publish));
    }
  }

  return {
    enqueue,
    flush,
    platform,
    clear: () => {
      pending = [];
    },
  };
}

type InputRuntime = ReturnType<typeof createInputRuntime>;

export function createInputView(runtime: InputRuntime, scope: Scope, initiallyActive = false) {
  const { canvas, document, sharedButtons, position, toViewport } = runtime.platform;
  const view = document.defaultView;
  const resets = new Set<() => void>();
  const pointerResets = new Map<(pointerId?: number) => void, Scope>();
  const claims = new Map<number, Scope>();
  const candidates = new Map<number, Map<Scope, () => boolean>>();
  let pointerListeners: Scope | undefined;
  let keyboard: Keyboard | undefined;
  let gestures: TouchGestures | undefined;
  let motion: DeviceMotion | undefined;
  let active = initiallyActive;
  let generation = 0;

  function enqueue(publish: () => void): boolean {
    if (!active || scope.disposed) {
      return false;
    }

    // A modal can change input routing between capture and the input phase.
    const captured = generation;

    return runtime.enqueue(() => {
      if (!scope.disposed && captured === generation) {
        publish();
      }
    });
  }

  function setActive(enabled: boolean): void {
    if (active === enabled) {
      return;
    }

    active = enabled;
    generation++;

    if (!enabled) {
      batch(() => {
        for (const reset of resets) {
          runFrameStep(reset);
        }

        resetPointers();
      });
    }
  }

  function resetPointers(pointerId?: number): void {
    if (pointerId === undefined) {
      claims.clear();
      candidates.clear();
    } else {
      claims.delete(pointerId);
      candidates.delete(pointerId);
    }

    for (const reset of pointerResets.keys()) {
      runFrameStep(() => reset(pointerId));
    }
  }

  function resetPointersLater(): void {
    enqueue(() => resetPointers());
  }

  function onPointerReset(owner: Scope, reset: (pointerId?: number) => void): void {
    if (!pointerListeners) {
      pointerListeners = scope.createChild();
      const cancel = ({ pointerId }: PointerEvent) => enqueue(() => resetPointers(pointerId));

      listen(pointerListeners, view, 'pointercancel', cancel, true);
      listen(pointerListeners, canvas, 'lostpointercapture', cancel);
      listen(pointerListeners, view, 'blur', resetPointersLater);
      listen(pointerListeners, document, 'visibilitychange', () => {
        if (document.hidden) {
          resetPointersLater();
        }
      });
    }

    pointerResets.set(reset, owner);
    owner.onDestroy(() => {
      pointerResets.delete(reset);

      for (const [pointerId, claimant] of claims) {
        if (claimant === owner) {
          claims.delete(pointerId);
        }
      }

      if (pointerResets.size > 0) {
        return;
      }

      pointerListeners?.dispose();
      pointerListeners = undefined;
    });
  }

  function offerPointer(pointerId: number, owner: Scope, eligible: () => boolean): void {
    const offers = candidates.get(pointerId) ?? new Map<Scope, () => boolean>();

    offers.set(owner, eligible);
    candidates.set(pointerId, offers);
  }

  function withdrawPointer(pointerId: number, owner: Scope): void {
    const offers = candidates.get(pointerId);

    if (offers?.delete(owner) && !offers.size) {
      candidates.delete(pointerId);
    }
  }

  function claimPointer(pointerId: number, owner: Scope): boolean {
    const claimant = claims.get(pointerId);

    if (claimant) {
      return claimant === owner;
    }

    // Pointerdown bubbles from the innermost target. Keep that priority even
    // when Pixi broadcasts a global move to the outer list first.
    for (const [candidate, eligible] of candidates.get(pointerId) ?? []) {
      if (candidate === owner) {
        break;
      }

      if (!candidate.disposed && eligible()) {
        return false;
      }
    }

    claims.set(pointerId, owner);

    for (const [reset, target] of pointerResets) {
      if (target !== owner) {
        runFrameStep(() => reset(pointerId));
      }
    }

    return true;
  }

  function canPress(pointerId: number, owner: Scope): boolean {
    const claimant = claims.get(pointerId);

    return !claimant || claimant === owner;
  }

  function releasePointer(pointerId: number, owner: Scope): void {
    if (claims.get(pointerId) === owner) {
      claims.delete(pointerId);
    }
  }

  const input: Input = {
    get keyboard() {
      return (keyboard ??= createKeyboard({
        canvas,
        document,
        sharedButtons,
        scope,
        enqueue,
        resets,
        isActive: () => active,
      }));
    },
    get gestures() {
      return (gestures ??= createTouchGestures({ canvas, position, scope, enqueue, resets, isActive: () => active }));
    },
    get motion() {
      return (motion ??= createDeviceMotion(view, scope, runtime.enqueue));
    },
  };

  return {
    input,
    canvas,
    screen: runtime.platform.screen,
    get generation() {
      return generation;
    },
    enqueue,
    onPointerReset,
    setActive,
    toViewport,
    offerPointer,
    withdrawPointer,
    claimPointer,
    canPress,
    releasePointer,
  };
}

export const InputView = new InjectionToken<ReturnType<typeof createInputView>>('Pixora input view');
