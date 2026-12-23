import { computed, type ReadonlySignal, signal } from '@preact/signals-core';
import type { PointData } from 'pixi.js';

import { createEventBus } from '../events/create-event-bus';
import type { Scope } from '../reactive/scope';

import { listen } from './listen';

/** A gesture and its position in logical viewport coordinates. */
export type Gesture = Readonly<PointData> &
  (
    | {
        /** A short release or a sustained press. */
        readonly type: 'tap' | 'longPress';
      }
    | {
        /** Dominant direction from press to release. */
        readonly type: 'swipeLeft' | 'swipeRight' | 'swipeUp' | 'swipeDown';
        /** Signed speed in logical units per millisecond, using an elapsed time clamped to 1–100 ms. */
        readonly velocity: number;
      }
    | {
        /** Whether the contacts are closer together or farther apart than at the start. */
        readonly type: 'pinch' | 'spread';
        /** Current distance divided by the initial two-contact distance. */
        readonly scale: number;
      }
  );

/**
 * Canvas gestures recognized from mouse, touch, or pen pointers.
 * Tap releases take less than 200 ms, long presses use a 500 ms threshold,
 * and swipes travel at least 50 logical units. The view owns the listeners and timers.
 */
export type TouchGestures = {
  /** Whether at least one tracked pointer is down. */
  readonly isTouching: ReadonlySignal<boolean>;
  /** Latest gesture in this view, cleared on cancellation or when input is blocked. */
  readonly lastGesture: ReadonlySignal<Gesture | null>;
  /** Subscribes using the explicit or active scope. Returns a function to remove the subscription early. */
  readonly onGesture: (handler: (gesture: Gesture) => void, scope?: Scope) => () => void;
};

type Contact = {
  start: PointData;
  current: PointData;
  time: number;
  consumed: boolean;
};

const tapTime = 200;
const holdTime = 500;
const swipeDistance = 50;

function distance(a: PointData, b: PointData): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function swipe(contact: Contact, elapsed: number): Gesture {
  const { current, start } = contact;
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  const speed = Math.hypot(dx, dy) / Math.max(1, Math.min(elapsed, 100));

  if (Math.abs(dx) > Math.abs(dy)) {
    return { ...current, type: dx > 0 ? 'swipeRight' : 'swipeLeft', velocity: Math.sign(dx) * speed };
  }

  return { ...current, type: dy > 0 ? 'swipeDown' : 'swipeUp', velocity: Math.sign(dy) * speed };
}

export function createTouchGestures({
  canvas,
  position,
  scope,
  enqueue,
  resets,
  isActive,
}: {
  canvas: HTMLCanvasElement;
  position: (event: PointerEvent, requireInside: boolean) => PointData | undefined;
  scope: Scope;
  enqueue: (publish: () => void) => void;
  resets: Set<() => void>;
  isActive: () => boolean;
}): TouchGestures {
  const isTouching = signal(false);
  const lastGesture = signal<Gesture | null>(null);
  const bus = createEventBus<{ gesture: Gesture }>(scope);
  const contacts = new Map<number, Contact>();
  const timers = new Map<number, ReturnType<typeof setTimeout>>();
  let initialDistance = 0;
  let previousScale = 1;

  function emit(gesture: Gesture): void {
    lastGesture.value = gesture;
    bus.emit('gesture', gesture);
  }

  function refreshPinch(): void {
    const [first, second] = contacts.values();

    initialDistance = contacts.size === 2 ? distance(first.current, second.current) : 0;
    previousScale = 1;
  }

  function down(id: number, point: PointData, time: number): void {
    const multi = contacts.size > 0;

    contacts.set(id, { start: point, current: point, time, consumed: multi });

    if (multi) {
      for (const contact of contacts.values()) {
        contact.consumed = true;
      }
    }

    refreshPinch();
    isTouching.value = true;
  }

  function longPress(id: number): void {
    const contact = contacts.get(id);

    if (!(contact && !contact.consumed && distance(contact.start, contact.current) < swipeDistance)) {
      return;
    }

    contact.consumed = true;
    emit({ ...contact.current, type: 'longPress' });
  }

  function move(id: number, point: PointData): void {
    const contact = contacts.get(id);

    if (!contact) {
      return;
    }

    contact.current = point;

    if (contacts.size !== 2) {
      return;
    }

    const [first, second] = contacts.values();
    const currentDistance = distance(first.current, second.current);

    if (initialDistance === 0) {
      initialDistance = currentDistance;

      return;
    }

    // Measure against the original pair, but throttle against the last published scale.
    const scale = currentDistance / initialDistance;

    if (!(Math.abs(scale - previousScale) > 0.1)) {
      return;
    }

    previousScale = scale;
    emit({
      type: scale > 1 ? 'spread' : 'pinch',
      x: (first.current.x + second.current.x) / 2,
      y: (first.current.y + second.current.y) / 2,
      scale,
    });
  }

  function up(id: number, point: PointData | undefined, time: number): void {
    const contact = contacts.get(id);

    if (!contact) {
      return;
    }

    contact.current = point ?? contact.current;
    contacts.delete(id);
    refreshPinch();
    isTouching.value = contacts.size > 0;

    if (contact.consumed) {
      return;
    }

    const elapsed = time - contact.time;

    if (distance(contact.start, contact.current) >= swipeDistance) {
      emit(swipe(contact, elapsed));
    } else if (elapsed < tapTime) {
      emit({ ...contact.current, type: 'tap' });
    } else if (elapsed >= holdTime) {
      emit({ ...contact.current, type: 'longPress' });
    }
  }

  function stopTimer(id: number): void {
    clearTimeout(timers.get(id));
    timers.delete(id);
  }

  function stopTimers(): void {
    for (const id of timers.keys()) {
      stopTimer(id);
    }
  }

  function clearState(): void {
    contacts.clear();
    refreshPinch();
    isTouching.value = false;
    lastGesture.value = null;
  }

  function reset(): void {
    stopTimers();
    clearState();
  }

  function captureDown(event: PointerEvent): void {
    if (!isActive() || event.button !== 0) {
      return;
    }

    const point = position(event, true);
    const { pointerId, timeStamp } = event;

    if (!point || timers.has(pointerId)) {
      return;
    }

    enqueue(() => down(pointerId, point, timeStamp));
    timers.set(
      pointerId,
      setTimeout(() => {
        enqueue(() => longPress(pointerId));
      }, holdTime),
    );
  }

  function captureMove(event: PointerEvent): void {
    const { pointerId } = event;

    if (!timers.has(pointerId)) {
      return;
    }

    const point = position(event, false);

    if (point) {
      enqueue(() => move(pointerId, point));
    }
  }

  function captureEnd(event: PointerEvent): void {
    const { pointerId, timeStamp } = event;

    if (!timers.has(pointerId)) {
      return;
    }

    stopTimer(pointerId);

    if (event.type === 'pointercancel') {
      enqueue(() => {
        contacts.delete(pointerId);
        refreshPinch();
        isTouching.value = contacts.size > 0;
        lastGesture.value = null;
      });

      return;
    }

    const point = position(event, false);

    enqueue(() => up(pointerId, point, timeStamp));
  }

  const document = canvas.ownerDocument;
  const view = document.defaultView;

  function captureReset(): void {
    stopTimers();
    enqueue(clearState);
  }

  if (!scope.disposed) {
    listen(scope, canvas, 'pointerdown', captureDown);
    listen(scope, view, 'pointermove', captureMove, true);
    listen(scope, view, 'pointerup', captureEnd, true);
    listen(scope, view, 'pointercancel', captureEnd, true);
    listen(scope, view, 'blur', captureReset);
    listen(scope, document, 'visibilitychange', () => {
      if (document.hidden) {
        captureReset();
      }
    });
    resets.add(reset);
    scope.onDestroy(() => {
      resets.delete(reset);
      reset();
    });
  }

  return {
    isTouching: computed(() => isTouching.value),
    lastGesture: computed(() => lastGesture.value),
    onGesture: (handler, owner) => bus.on('gesture', handler, owner),
  };
}
