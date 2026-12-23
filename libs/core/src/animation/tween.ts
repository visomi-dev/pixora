import type { Signal } from '@preact/signals-core';

import { reportFrameError } from '../app/report-frame-error';
import { getActiveScope, type Scope } from '../reactive/scope';

/** Maps elapsed time from zero to one to finite interpolation progress. Custom easing may overshoot. */
export type TweenEasing = 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out' | ((t: number) => number);

type TweenValue<T> = T extends number ? T : T & { [Key in keyof T]: number };

/** One step of a signal tween. Times are finite, non-negative milliseconds. */
export type TweenStep<T> = {
  /** End value. Plain objects must have the same numeric keys as the current signal value. */
  to: TweenValue<T>;
  /** Time spent interpolating, in milliseconds. Zero publishes the end value when the delay elapses. */
  durationMs: number;
  /** Time before sampling the start value, in milliseconds. Defaults to zero. */
  delayMs?: number;
  /** Defaults to linear. The exact end value is published regardless of the easing function. */
  easing?: TweenEasing;
  /** Runs after this step has published its end value. Async callbacks run independently of the sequence. */
  onComplete?: () => void | Promise<void>;
};

/** Controls one tween or sequence. */
export type Tween = {
  /** Resolves after the last step or on cancellation, including replacement, disposal, and update errors. */
  readonly finished: Promise<'completed' | 'cancelled'>;
  /** Stops at the current value, skips pending steps, and settles finished. Safe to call again. */
  readonly cancel: () => void;
};

type RunningTween = Pick<Tween, 'cancel'> & { advance: (dt: number) => void };
type Outcome = Awaited<Tween['finished']>;
type Value = number | Record<string, number>;

const ownedTweens = new WeakMap<Scope, Set<RunningTween>>();
const bySignal = new WeakMap<object, RunningTween>();
const noTweens: readonly RunningTween[] = [];

export function enableTweens(scope: Scope): void {
  ownedTweens.set(scope, new Set());
}

export function snapshotTweens(scope: Scope): readonly RunningTween[] {
  const tweens = ownedTweens.get(scope);

  return tweens?.size ? [...tweens] : noTweens;
}

function snapshotValue(value: unknown): Value {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }

  if (value && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))) {
    const entries = Object.entries(value);

    if (
      entries.length > 0 &&
      entries.length === Reflect.ownKeys(value).length &&
      entries.every(([, part]) => typeof part === 'number' && Number.isFinite(part))
    ) {
      return { ...value };
    }
  }

  throw new Error('A Pixora tween needs a finite number or a plain object of finite numeric fields.');
}

function interpolate(from: Value, to: Value): (t: number) => Value {
  if (typeof from === 'number' && typeof to === 'number') {
    return (t) => (1 - t) * from + t * to;
  }

  if (typeof from === 'object' && typeof to === 'object') {
    const keys = Object.keys(from);

    if (keys.length === Object.keys(to).length && keys.every((key) => Object.hasOwn(to, key))) {
      return (t) => Object.fromEntries(keys.map((key) => [key, (1 - t) * from[key] + t * to[key]]));
    }
  }

  throw new Error('Pixora tween start and end values must have the same shape.');
}

function applyEasing(easing: TweenEasing | undefined, t: number): number {
  switch (easing) {
    case 'ease-in':
      return t * t;
    case 'ease-out':
      return 1 - (1 - t) ** 2;
    case 'ease-in-out':
      return t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    default:
      return typeof easing === 'function' ? easing(t) : t;
  }
}

function prepareStep<T>(step: TweenStep<T>) {
  const delayMs = step.delayMs ?? 0;
  const { durationMs } = step;

  if (!Number.isFinite(delayMs + durationMs) || delayMs < 0 || durationMs < 0) {
    throw new Error('Pixora tween durations and delays must be finite and non-negative.');
  }

  return { ...step, delayMs, to: snapshotValue(step.to) };
}

function completeStep(callback?: () => void | Promise<void>): void {
  try {
    if (callback) {
      void Promise.resolve(callback()).catch(reportFrameError);
    }
  } catch (error) {
    reportFrameError(error);
  }
}

/**
 * Animates a writable signal in the active game object's scope, or in an explicit object scope.
 * Pass the object's scope from lifecycle methods. Steps sample the current value after each delay.
 * An active tween advances before its owner's onUpdate and pauses when its scene pauses.
 * Starting a tween on the same signal cancels the previous sequence.
 *
 * @param target - A signal holding a finite number or a plain object with finite numeric fields.
 * @param step - One step or an ordered sequence. An empty sequence completes immediately.
 * @param scope - The owning game object scope. Defaults to the active scope.
 * @throws If the scope is unsuitable, a time is invalid, or an end value is invalid.
 * Invalid start values, mismatched shapes, and easing failures cancel during update.
 *
 * @example
 * ```ts
 * import { defineObject, onInit, signal, tween } from 'pixora';
 *
 * const FadeIn = defineObject((host) => {
 *   const alpha = signal(0);
 *   onInit(() => {
 *     tween(alpha, { to: 1, durationMs: 250, easing: 'ease-out' }, host.scope);
 *   });
 *   return { alpha };
 * });
 * ```
 */
export function tween<T extends number | object>(
  target: Signal<T>,
  step: TweenStep<NoInfer<T>> | readonly TweenStep<NoInfer<T>>[],
  scope: Scope | undefined = getActiveScope(),
): Tween {
  const owner = scope && ownedTweens.get(scope);

  if (!scope || !owner || scope.disposed) {
    throw new Error('Pixora tween() requires a live game object scope. Pass this.scope in lifecycle methods.');
  }

  const steps = ('to' in step ? [step] : step).map(prepareStep);
  let resolve!: (result: Outcome) => void;
  const finished = new Promise<Outcome>((done) => {
    resolve = done;
  });
  let index = 0;
  let elapsed = 0;
  let blend: ((t: number) => Value) | undefined;
  let settled = false;
  let unregister: (() => void) | undefined;

  function settle(result: Outcome): void {
    if (settled) {
      return;
    }

    settled = true;
    unregister?.();
    unregister = undefined;
    owner!.delete(running);

    if (bySignal.get(target) === running) {
      bySignal.delete(target);
    }

    resolve(result);
  }

  function advance(dt: number): void {
    let remaining = dt;

    while (!settled && steps[index]) {
      const current = steps[index];
      const limit = current.delayMs + current.durationMs;
      const used = Math.min(remaining, limit - elapsed);

      elapsed += used;
      remaining -= used;

      if (elapsed < current.delayMs) {
        return;
      }

      blend ??= interpolate(snapshotValue(target.peek()), current.to);

      const ended = elapsed >= limit;
      const progress = ended ? 1 : applyEasing(current.easing, (elapsed - current.delayMs) / current.durationMs);

      if (!Number.isFinite(progress)) {
        throw new Error('Pixora tween easing must return a finite number.');
      }

      if (settled) {
        return;
      }

      // Shape is checked above. Publish a separate object even at the exact endpoint.
      target.value = (ended ? snapshotValue(current.to) : blend(progress)) as T;

      if (settled || !ended) {
        return;
      }

      index++;
      elapsed = 0;
      blend = undefined;

      if (index === steps.length) {
        settle('completed');
      }

      completeStep(current.onComplete);
    }
  }

  const cancel = () => settle('cancelled');
  const running: RunningTween = {
    cancel,
    advance(dt) {
      try {
        advance(Math.max(0, dt));
      } catch (error) {
        cancel();
        reportFrameError(error);
      }
    },
  };

  bySignal.get(target)?.cancel();

  if (steps.length === 0) {
    settle('completed');
  } else {
    bySignal.set(target, running);
    owner.add(running);
    unregister = scope.onDestroy(cancel);
  }

  return { finished, cancel };
}
