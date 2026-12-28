import { computed, type ReadonlySignal, signal } from '@preact/signals-core';

import { createEventBus, type EventBus } from '../events/create-event-bus';
import type { Scope } from '../reactive/scope';

import { listen } from './listen';

type KeyEvents = { down: string; up: string };

/** Frame-published keyboard state keyed by KeyboardEvent.code. Subscriptions use the explicit or active scope. */
export type Keyboard = {
  /** Returns the same read-only signal for each code. Updates see the final held state of the frame. */
  readonly isHeld: (code: string) => ReadonlySignal<boolean>;
  /** Subscribes to a key becoming held, excluding repeats. Returns an unsubscribe function. */
  readonly onDown: (handler: (code: string) => void, scope?: Scope) => () => void;
  /** Subscribes to a key being released. Resets clear held state without emitting a release. */
  readonly onUp: (handler: (code: string) => void, scope?: Scope) => () => void;
};

const scrollKeys = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Space']);

// Records scroll keys offered to a scroll region before the shared keyboard listener.
export const scrollRegionKeys = new WeakMap<KeyboardEvent, boolean>();

const buttonKeys = new Set(['Enter', 'NumpadEnter', ' ', 'Space', 'Spacebar', 'Tab']);

export type SharedButtons = {
  mount: HTMLElement;
  isFocusable: (target: EventTarget | null) => boolean;
};

export function createKeyboard({
  canvas,
  document,
  sharedButtons,
  scope,
  enqueue,
  resets,
  isActive,
}: {
  canvas: HTMLCanvasElement;
  document: Document;
  sharedButtons?: SharedButtons;
  scope: Scope;
  enqueue: (publish: () => void) => void;
  resets: Set<() => void>;
  isActive: () => boolean;
}): Keyboard {
  const held = signal<ReadonlySet<string>>(new Set());
  const signals = new Map<string, ReadonlySignal<boolean>>();
  const bus: EventBus<KeyEvents> = createEventBus(scope);

  function isHeld(code: string): ReadonlySignal<boolean> {
    const existing = signals.get(code);

    if (existing) {
      return existing;
    }

    const state = computed(() => held.value.has(code));

    signals.set(code, state);

    return state;
  }

  function publish(code: string, down: boolean): void {
    if (held.peek().has(code) === down) {
      return;
    }

    const next = new Set(held.peek());

    if (down) {
      next.add(code);
    } else {
      next.delete(code);
    }

    held.value = next;
    bus.emit(down ? 'down' : 'up', code);
  }

  function capture(event: KeyboardEvent, down: boolean): void {
    if (!isActive() || canvas.isContentEditable || event.isComposing || document.hidden) {
      return;
    }

    const { code } = event;

    if (
      down &&
      !scrollRegionKeys.has(event) &&
      scrollKeys.has(code) &&
      !event.altKey &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.shiftKey
    ) {
      event.preventDefault();
    }

    if (code && !event.repeat) {
      enqueue(() => publish(code, down));
    }
  }

  function captureCanvas(event: KeyboardEvent, down: boolean): void {
    if (event.target === canvas) {
      capture(event, down);
    }
  }

  function captureButton(event: KeyboardEvent, down: boolean): void {
    const reserved = buttonKeys.has(event.code) || buttonKeys.has(event.key);

    // A key pressed on the canvas can still be released on a button.
    const handled = scrollRegionKeys.get(event);

    if (down && (reserved || handled)) {
      return;
    }

    if (sharedButtons?.isFocusable(event.target)) {
      capture(event, down);
    }
  }

  function reset(): void {
    if (held.peek().size > 0) {
      held.value = new Set();
    }
  }

  function resetLater(): void {
    enqueue(reset);
  }

  function leave({ relatedTarget }: FocusEvent): void {
    if (sharedButtons && (relatedTarget === canvas || sharedButtons.isFocusable(relatedTarget))) {
      return;
    }

    resetLater();
  }

  if (!scope.disposed) {
    canvas.tabIndex = 0;
    listen(scope, canvas, 'keydown', (event: KeyboardEvent) => captureCanvas(event, true));
    listen(scope, canvas, 'keyup', (event: KeyboardEvent) => captureCanvas(event, false));
    listen(scope, canvas, 'blur', leave);

    if (sharedButtons) {
      listen(scope, sharedButtons.mount, 'keydown', (event: KeyboardEvent) => captureButton(event, true));
      listen(scope, sharedButtons.mount, 'keyup', (event: KeyboardEvent) => captureButton(event, false));
      listen(
        scope,
        sharedButtons.mount,
        'blur',
        (event: FocusEvent) => {
          if (sharedButtons.isFocusable(event.target)) {
            leave(event);
          }
        },
        true,
      );
    }

    listen(scope, document.defaultView, 'blur', resetLater);
    listen(scope, document, 'visibilitychange', () => {
      if (document.hidden) {
        resetLater();
      }
    });
    resets.add(reset);
    scope.onDestroy(() => {
      resets.delete(reset);
      reset();
    });
  }

  return {
    isHeld,
    onDown: (handler, owner) => bus.on('down', handler, owner),
    onUp: (handler, owner) => bus.on('up', handler, owner),
  };
}
