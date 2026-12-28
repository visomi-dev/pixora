import { type Application, Bounds, type Container, Matrix } from 'pixi.js';

import { runFrameStep } from '../app/report-frame-error';
import { InjectionToken } from '../di/injector';
import { listen } from '../input/listen';
import { effect } from '../reactive/effect';
import type { Scope } from '../reactive/scope';

import type { Button } from './button';

export const ButtonAccessibility = new InjectionToken<(button: Button) => void>('Pixora button accessibility');

function isVisible(display: Container): boolean {
  return !display.destroyed && display.visible && display.renderable && display.alpha > 0;
}

function* visibleTree(display: Container): Iterable<Container> {
  if (!isVisible(display)) {
    return;
  }

  yield display;
  for (const child of display.children) {
    yield* visibleTree(child);
  }
}

function hasPixiAccessibility(display: Container): boolean {
  if (!display.visible || !display.accessibleChildren) {
    return false;
  }

  return (display.accessible ?? false) || display.children.some(hasPixiAccessibility);
}

function isAttached(scene: Container, stage: Container): boolean {
  for (let parent = scene.parent; parent && isVisible(parent); parent = parent.parent) {
    if (parent === stage) {
      return true;
    }
  }

  return false;
}

export function createButtonAccessibility(
  pixi: Application,
  owner: Scope,
  getScenes: () => readonly Container[],
  fitBounds?: () => Bounds,
  shareButtonKeys = false,
) {
  const { canvas, stage } = pixi;
  const document = canvas.ownerDocument;
  const buttons = new Map<Container, { element: HTMLButtonElement; boxSize: Button['boxSize'] }>();
  const keyboardButtons = shareButtonKeys ? new WeakMap<EventTarget, HTMLButtonElement>() : undefined;
  const matrix = new Matrix();
  const bounds = new Bounds();
  let layer: HTMLDivElement | undefined;

  owner.onDestroy(() => {
    layer?.remove();
    layer = undefined;
  });

  function focusCanvas(): void {
    if (!owner.disposed && !canvas.hidden) {
      canvas.focus({ preventScroll: true });
    }
  }

  function preserveFocusBeforeChange(element: HTMLButtonElement): void {
    if (shareButtonKeys && element === document.activeElement) {
      focusCanvas();
    }
  }

  function* sceneButtons() {
    for (const scene of getScenes()) {
      if (!isAttached(scene, stage)) {
        continue;
      }

      for (const display of visibleTree(scene)) {
        const entry = buttons.get(display);

        if (entry) {
          yield { display, ...entry };
        }
      }
    }
  }

  function arrange(overlay: HTMLDivElement): HTMLButtonElement[] {
    if (canvas.hidden || canvas.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) {
      return [];
    }

    const rect = canvas.getBoundingClientRect();
    const origin = overlay.getBoundingClientRect();
    const layerScaleX = overlay.offsetWidth / origin.width;
    const layerScaleY = overlay.offsetHeight / origin.height;
    const scaleX = (rect.width / pixi.screen.width) * layerScaleX;
    const scaleY = (rect.height / pixi.screen.height) * layerScaleY;

    if (!Number.isFinite(scaleX * scaleY) || scaleX <= 0 || scaleY <= 0) {
      return [];
    }

    const x = (rect.left - origin.left) * layerScaleX;
    const y = (rect.top - origin.top) * layerScaleY;
    const clip = fitBounds?.() ?? new Bounds(0, 0, pixi.screen.width, pixi.screen.height);
    const visible: HTMLButtonElement[] = [];
    let next = overlay.firstElementChild;

    for (const { display, element, boxSize } of sceneButtons()) {
      const { width, height } = boxSize.peek();

      if (width <= 0 || height <= 0) {
        continue;
      }

      bounds.clear().addFrame(0, 0, width, height, display.getGlobalTransform(matrix));
      bounds.fitBounds(clip.minX, clip.maxX, clip.minY, clip.maxY);

      if (bounds.width <= 0 || bounds.height <= 0) {
        continue;
      }

      element.style.left = `${x + bounds.minX * scaleX}px`;
      element.style.top = `${y + bounds.minY * scaleY}px`;
      element.style.width = `${bounds.width * scaleX}px`;
      element.style.height = `${bounds.height * scaleY}px`;
      visible.push(element);

      if (element !== next) {
        // Moving the focused node can blur it. Keep the transfer within the app.
        preserveFocusBeforeChange(element);
        overlay.insertBefore(element, next);
      }

      next = element.nextElementSibling;
    }

    return visible;
  }

  function sync(): void {
    const hook = pixi.renderer.accessibility?.hookDiv;

    if (hook) {
      // Keep Pixi's mobile entry point for displays that explicitly use its system.
      hook.hidden = !hasPixiAccessibility(stage);
    }

    if (!layer || !buttons.size) {
      return;
    }

    const focused = document.activeElement;
    const ownedFocus = focused !== null && layer.contains(focused);

    const order = arrange(layer);
    const visible = new Set(order);

    for (const { element } of buttons.values()) {
      const hidden = !visible.has(element);

      if (element.hidden !== hidden) {
        if (hidden) {
          preserveFocusBeforeChange(element);
        }

        element.hidden = hidden;
      }
    }

    if (!ownedFocus) {
      return;
    }

    const retained = order.find((element) => element === focused && !element.disabled);

    if (!retained) {
      if (!shareButtonKeys || document.activeElement !== canvas) {
        focusCanvas();
      }
    } else if (retained !== document.activeElement) {
      // Moving a focused DOM node to its new scene order can blur it.
      retained.focus({ preventScroll: true });
    }
  }

  function register(button: Button): void {
    if (!layer) {
      layer = document.createElement('div');
      Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '1' });
      canvas.after(layer);
      canvas.tabIndex = 0;
    }

    const { scope, display } = button;
    const element = document.createElement('button');

    buttons.set(display, { element, boxSize: button.boxSize });
    keyboardButtons?.set(element, element);
    element.type = 'button';
    element.hidden = true;
    Object.assign(element.style, {
      position: 'absolute',
      pointerEvents: 'none',
      appearance: 'none',
      forcedColorAdjust: 'none',
      background: 'transparent',
      border: '0',
      margin: '0',
      padding: '0',
    });
    scope.onDestroy(() => {
      if (document.activeElement === element) {
        focusCanvas();
      }

      buttons.delete(display);
      keyboardButtons?.delete(element);
      element.remove();
    });

    scope.run(() => {
      effect(() => {
        element.setAttribute('aria-label', button.accessibleName.value ?? button.label.value);
        const disabled = button.disabled.value;

        if (disabled && document.activeElement === element) {
          focusCanvas();
        }

        element.disabled = disabled;
      });
    });

    listen(scope, element, 'focus', () => {
      element.style.outline = '2px solid white';
      element.style.boxShadow = '0 0 0 4px #111';
    });
    listen(scope, element, 'blur', () => {
      element.style.outline = '';
      element.style.boxShadow = '';
    });
    listen(scope, element, 'keydown', (event: KeyboardEvent) => {
      if (event.key === 'Enter' && event.repeat) {
        event.preventDefault();
      }
    });
    listen(scope, element, 'click', () => {
      sync();

      if (element.hidden || button.disabled.peek() || scope.disposed) {
        return;
      }

      runFrameStep(() => button.onTap.peek()());
    });
  }

  function isFocusable(target: EventTarget | null): boolean {
    const element = target && keyboardButtons?.get(target);

    return Boolean(element && !element.hidden && !element.disabled);
  }

  return { register, sync, isFocusable };
}
