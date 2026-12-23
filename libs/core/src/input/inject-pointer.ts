import { computed, type ReadonlySignal, signal } from '@preact/signals-core';
import type { EventMode, FederatedPointerEvent, PointData } from 'pixi.js';

import { inject } from '../di/injector';
import { createEventBus } from '../events/create-event-bus';
import { getConstruction } from '../objects/construction';
import type { Scope } from '../reactive/scope';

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
  /** Starts on press. Move and release can occur outside the object. Whole-view resets clear silently. */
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
  /** Subscribes to primary-button drags. A drag's end event precedes any tap from that press. */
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

const tapTolerance = 4;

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
  const bus = createEventBus<{ tap: PointerSample; drag: PointerDrag }>(scope);
  const hovering = new Set<number>();
  const presses = new Map<number, Press>();
  const hovered = signal(false);
  const pressed = signal(false);
  const previousMode = target.eventMode;

  function sample(event: FederatedPointerEvent): PointerSample {
    const { x, y } = target.toLocal(event.global);
    const viewport = view.toViewport(event.global);

    return { x, y, pointerId: event.pointerId, viewport: Object.freeze({ x: viewport.x, y: viewport.y }) };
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
      if (presses.has(point.pointerId)) {
        return;
      }

      presses.set(point.pointerId, { start: point.viewport, last: point, moved: false });
      pressed.value = true;
      bus.emit('drag', { ...point, phase: 'start' });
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
      bus.emit('drag', { ...point, phase: 'move' });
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
      bus.emit('drag', { ...point, phase: 'end' });

      if (inside && !press.moved && distance(point.viewport, press.start) <= tapTolerance) {
        bus.emit('tap', point);
      }
    });
  }

  function reset(pointerId?: number): void {
    if (pointerId === undefined) {
      hovering.clear();
      presses.clear();
      hovered.value = false;
      pressed.value = false;

      return;
    }

    const press = presses.get(pointerId);

    hovering.delete(pointerId);
    presses.delete(pointerId);
    hovered.value = hovering.size > 0;
    pressed.value = presses.size > 0;

    if (press) {
      bus.emit('drag', { ...press.last, phase: 'cancel' });
    }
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
    onDrag: (handler, owner) => bus.on('drag', handler, owner),
  };
}
