import { batch, computed, type ReadonlySignal, signal } from '@preact/signals-core';
import type { EventMode, FederatedPointerEvent, PointData } from 'pixi.js';

import { inject } from '../di/injector';
import { createEventBus } from '../events/create-event-bus';
import { getConstruction } from '../objects/construction';
import { getActiveScope, Scope } from '../reactive/scope';

import { type createInputView, InputView } from './input-runtime';

/** A pointer and its object-local x and y, sampled when Pixi delivers the event. */
export type PointerSample = Readonly<PointData> & {
  /** Identifies the pointer for the duration of the interaction. */
  readonly pointerId: number;
  /** Position in logical viewport units at capture time, independent of the object's transform. */
  readonly viewport: Readonly<PointData>;
};

/** A captured pointer interaction from press through release or cancellation. */
export type PointerDrag = PointerSample & {
  /**
   * Each start is followed by one end on release or cancel on interruption.
   * Move and end can occur outside the object.
   */
  readonly phase: 'start' | 'move' | 'end' | 'cancel';
};

/** Scoped interaction with the current object's display, published before scene updates. */
export type PointerInteraction = {
  /** Whether a mouse or pen is over the object. */
  readonly hovered: ReadonlySignal<boolean>;
  /** Whether any pointer that pressed the object is still down. */
  readonly pressed: ReadonlySignal<boolean>;
  /** Subscribes to releases over the object that stay within four logical viewport units of the press. */
  readonly onTap: (handler: (sample: PointerSample) => void, scope?: Scope) => () => void;
  /**
   * Subscribes to primary-button drags. An end precedes any tap from that press.
   * Cancellation uses the last sample and can occur on input loss or object disposal.
   */
  readonly onDrag: (handler: (sample: PointerDrag) => void, scope?: Scope) => () => void;
};

type PointerListener = (event: FederatedPointerEvent) => void;
type PointerTarget = {
  eventMode: EventMode;
  on: (event: string, listener: PointerListener) => unknown;
  off: (event: string, listener: PointerListener) => unknown;
  toLocal: (point: PointData) => PointData;
};

type Press = {
  start: Readonly<PointData>;
  last: PointerSample;
  moved: boolean;
};

export const tapTolerance = 4;

// Each capture has a unique viewport point that survives the shallow copies used for drag phases.
const sampleTimes = new WeakMap<Readonly<PointData>, number>();

export function pointerSampleTime(sample: PointerSample): number | undefined {
  return sampleTimes.get(sample.viewport);
}

function distance(a: Readonly<PointData>, b: Readonly<PointData>): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Declares pointer interaction in an object's constructor or field.
 * Uses the display's Pixi-compatible events, hit area, cursor, and local transform.
 * The object owns the listeners and any subscriptions without an explicit or active scope.
 * Pixora restores the previous event mode on disposal.
 *
 * @throws If called outside object construction or if the display or scene input view is unavailable.
 *
 * @example
 * ```ts
 * import { defineObject, GraphicsObject, injectPointer, onInit } from 'pixora';
 *
 * const Tile = defineObject(GraphicsObject, () => {
 *   const pointer = injectPointer();
 *   onInit(() => {
 *     pointer.onTap(({ x, y }) => console.log(x, y));
 *   });
 *   return { pointer };
 * });
 * ```
 */
export function injectPointer(): PointerInteraction {
  const { object, scope } = getConstruction();
  const target = object?.instance.display;
  const view = inject(InputView);

  if (!target || !('eventMode' in target) || !('on' in target) || !('off' in target) || !('toLocal' in target)) {
    throw new Error('injectPointer() needs an owned display with Pixi-compatible pointer events and transforms.');
  }

  return bindPointer(target as PointerTarget, scope, view);
}

function bindPointer(
  target: PointerTarget,
  scope: Scope,
  view: ReturnType<typeof createInputView>,
): PointerInteraction {
  const subscriptions = new Scope();
  const bus = createEventBus<{ tap: PointerSample; drag: PointerDrag }>(subscriptions);
  const hovering = new Set<number>();
  const presses = new Map<number, Press>();
  const hovered = signal(false);
  const pressed = signal(false);
  const previousMode = target.eventMode;
  let publishingDrag = false;
  let resetPending = false;

  function publishDrag(drag?: PointerDrag): void {
    publishingDrag = true;

    try {
      if (drag) {
        bus.emit('drag', drag);
      }

      if (resetPending) {
        batch(() => {
          hovering.clear();
          hovered.value = false;
          pressed.value = false;

          for (const [pointerId, press] of presses) {
            presses.delete(pointerId);
            bus.emit('drag', { ...press.last, phase: 'cancel' });
          }
        });
      }
    } finally {
      resetPending = false;
      publishingDrag = false;

      if (scope.disposed) {
        subscriptions.dispose();
      }
    }
  }

  function sample(event: FederatedPointerEvent): PointerSample {
    const { x, y } = target.toLocal(event.global);
    const { x: viewportX, y: viewportY } = view.toViewport(event.global);
    const viewport = Object.freeze({ x: viewportX, y: viewportY });
    const native = event.nativeEvent;
    const time = native && 'timeStamp' in native ? native.timeStamp : undefined;

    if (typeof time === 'number' && Number.isFinite(time) && time >= 0) {
      sampleTimes.set(viewport, time);
    }

    return { x, y, pointerId: event.pointerId, viewport };
  }

  function enqueue(publish: () => void): void {
    view.enqueue(() => {
      if (!scope.disposed) {
        publish();
      }
    });
  }

  function hover(event: FederatedPointerEvent, over: boolean): void {
    if (event.pointerType === 'touch') {
      return;
    }

    const { pointerId } = event;

    enqueue(() => {
      if (over) {
        hovering.add(pointerId);
      } else {
        hovering.delete(pointerId);
      }

      hovered.value = hovering.size > 0;
    });
  }

  function down(event: FederatedPointerEvent): void {
    if (event.button !== 0) {
      return;
    }

    const point = sample(event);

    enqueue(() => {
      if (presses.has(point.pointerId) || !view.canPress(point.pointerId, scope)) {
        return;
      }

      presses.set(point.pointerId, { start: point.viewport, last: point, moved: false });
      pressed.value = true;
      publishDrag({ ...point, phase: 'start' });
    });
  }

  function move(event: FederatedPointerEvent): void {
    const point = sample(event);

    enqueue(() => {
      const press = presses.get(point.pointerId);

      if (!press) {
        return;
      }

      press.last = point;
      press.moved ||= distance(point.viewport, press.start) > tapTolerance;
      publishDrag({ ...point, phase: 'move' });
    });
  }

  function up(event: FederatedPointerEvent, inside: boolean): void {
    if (event.button !== 0) {
      return;
    }

    const point = sample(event);

    enqueue(() => {
      const press = presses.get(point.pointerId);

      if (!press) {
        return;
      }

      presses.delete(point.pointerId);
      pressed.value = presses.size > 0;
      publishDrag({ ...point, phase: 'end' });
      view.releasePointer(point.pointerId, scope);

      if (inside && !press.moved && distance(point.viewport, press.start) <= tapTolerance) {
        bus.emit('tap', point);
      }
    });
  }

  function reset(pointerId?: number): void {
    if (pointerId === undefined) {
      resetPending = true;

      // A handler can destroy the object. Finish the current delivery before cancelling
      // the remaining presses and closing the subscriptions.
      if (!publishingDrag) {
        publishDrag();
      }

      return;
    }

    const press = presses.get(pointerId);

    hovering.delete(pointerId);
    presses.delete(pointerId);
    hovered.value = hovering.size > 0;
    pressed.value = presses.size > 0;

    if (!press) {
      return;
    }

    view.releasePointer(pointerId, scope);
    publishDrag({ ...press.last, phase: 'cancel' });
  }

  function onDrag(handler: (sample: PointerDrag) => void, owner = getActiveScope() ?? scope): () => void {
    if (scope.disposed) {
      return () => undefined;
    }

    return bus.on('drag', handler, {
      onDestroy: (unsubscribe) =>
        owner.onDestroy(() => {
          if (scope.disposed) {
            reset();
          } else {
            unsubscribe();
          }
        }),
    });
  }

  const listeners: Record<string, PointerListener> = {
    pointerenter: (event) => hover(event, true),
    pointerleave: (event) => hover(event, false),
    pointerdown: down,
    globalpointermove: move,
    pointerup: (event) => up(event, true),
    pointerupoutside: (event) => up(event, false),
    pointercancel: (event) => {
      const { pointerId } = event;

      enqueue(() => reset(pointerId));
    },
  };

  target.eventMode = previousMode === 'dynamic' ? 'dynamic' : 'static';

  for (const [event, listener] of Object.entries(listeners)) {
    target.on(event, listener);
    scope.onDestroy(() => target.off(event, listener));
  }

  view.onPointerReset(scope, reset);
  scope.onDestroy(() => {
    target.eventMode = previousMode;
    reset();
  });

  return {
    hovered: computed(() => hovered.value),
    pressed: computed(() => pressed.value),
    onTap: (handler, owner) => bus.on('tap', handler, owner),
    onDrag,
  };
}
