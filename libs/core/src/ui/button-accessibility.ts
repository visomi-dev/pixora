import type { ReadonlySignal } from '@preact/signals-core';
import { type Application, Bounds, type Container, Matrix, type PointData, type Rectangle } from 'pixi.js';

import { runFrameStep } from '../app/report-frame-error';
import { InjectionToken } from '../di/injector';
import { scrollRegionKeys } from '../input/keyboard';
import { listen } from '../input/listen';
import { effect } from '../reactive/effect';
import type { Scope } from '../reactive/scope';

import type { Button } from './button';

type ScrollRegion = {
  scope: Scope;
  display: Container;
  boxSize: Button['boxSize'];
  windowDisplay: Container;
  window: Rectangle;
  accessibleName: ReadonlySignal<string>;
  maxPosition: ReadonlySignal<number>;
  key: (event: KeyboardEvent, onRegion: boolean) => boolean;
  reveal: (display: Container, size: { width: number; height: number }, shift?: PointData) => PointData;
};

type Control = Button | ScrollRegion;
type Element = HTMLButtonElement | HTMLDivElement;
type Entry = { control: Control; element: Element };

export const ButtonAccessibility = new InjectionToken<(control: Control) => void>('Pixora UI accessibility');

function isRegion(control: Control): control is ScrollRegion {
  return 'windowDisplay' in control;
}

function isDisabled(element: Element): boolean {
  return 'disabled' in element && element.disabled;
}

function keepAtEdge(min: number, max: number, start: number, end: number, pixel: number) {
  const size = Math.min(pixel, end - start);

  if (max <= start) {
    return [start, start + size] as const;
  }

  if (min >= end) {
    return [end - size, end] as const;
  }

  return [Math.max(min, start), Math.min(max, end)] as const;
}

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
  const entries = new Map<Container, Entry>();
  const regions = new Map<Container, ScrollRegion>();
  const sharedControls = shareButtonKeys ? new WeakMap<EventTarget, Element>() : undefined;
  const matrix = new Matrix();
  const bounds = new Bounds();
  const windowBounds = new Bounds();
  const clip = new Bounds();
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

  function preserveFocusBeforeChange(element: Element): void {
    if (shareButtonKeys && element === document.activeElement) {
      focusCanvas();
    }
  }

  function* containingRegions(display: Container) {
    for (let parent = display.parent; parent; parent = parent.parent) {
      const region = regions.get(parent);

      if (region) {
        yield region;
      }
    }
  }

  function* sceneControls() {
    for (const scene of getScenes()) {
      if (!isAttached(scene, stage)) {
        continue;
      }

      for (const display of visibleTree(scene)) {
        const entry = entries.get(display);

        if (entry) {
          yield entry;
        }
      }
    }
  }

  function measure(control: Control, viewport: Bounds, scaleX: number, scaleY: number): boolean {
    const { display } = control;
    const { width, height } = control.boxSize.peek();
    const region = isRegion(control);

    if (width <= 0 || height <= 0 || (region && control.maxPosition.peek() <= 0)) {
      return false;
    }

    clip.set(viewport.minX, viewport.minY, viewport.maxX, viewport.maxY);
    let inList = false;

    for (const ancestor of containingRegions(display)) {
      const { left, right, top, bottom } = ancestor.window;

      windowBounds.clear().addFrame(left, top, right, bottom, ancestor.windowDisplay.getGlobalTransform(matrix));
      clip.fitBounds(windowBounds.minX, windowBounds.maxX, windowBounds.minY, windowBounds.maxY);
      inList = true;
    }

    if (clip.width <= 0 || clip.height <= 0) {
      return false;
    }

    bounds.clear().addFrame(0, 0, width, height, display.getGlobalTransform(matrix));

    if (inList && !region) {
      // Off-window buttons stay in tab order with a one-pixel target at the nearest edge.
      const [left, right] = keepAtEdge(bounds.minX, bounds.maxX, clip.minX, clip.maxX, 1 / scaleX);
      const [top, bottom] = keepAtEdge(bounds.minY, bounds.maxY, clip.minY, clip.maxY, 1 / scaleY);

      bounds.set(left, top, right, bottom);
    } else {
      bounds.fitBounds(clip.minX, clip.maxX, clip.minY, clip.maxY);
    }

    return bounds.width > 0 && bounds.height > 0;
  }

  function arrange(overlay: HTMLDivElement): Element[] {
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
    const viewport = fitBounds?.() ?? new Bounds(0, 0, pixi.screen.width, pixi.screen.height);
    const visible: Element[] = [];
    let next = overlay.firstElementChild;

    for (const { control, element } of sceneControls()) {
      if (!measure(control, viewport, scaleX, scaleY)) {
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

    if (!layer || !entries.size) {
      return;
    }

    const focused = document.activeElement;
    const ownedFocus = focused !== null && layer.contains(focused);

    const order = arrange(layer);
    const visible = new Set(order);

    for (const { element } of entries.values()) {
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

    const retained = order.find((element) => element === focused && !isDisabled(element));

    if (!retained) {
      if (!shareButtonKeys || document.activeElement !== canvas) {
        focusCanvas();
      }
    } else if (retained !== document.activeElement) {
      // Moving a focused DOM node to its new scene order can blur it.
      retained.focus({ preventScroll: true });
    }
  }

  function register(control: Control): void {
    if (!layer) {
      layer = document.createElement('div');
      Object.assign(layer.style, { position: 'fixed', inset: '0', pointerEvents: 'none', zIndex: '1' });
      canvas.after(layer);
      canvas.tabIndex = 0;
    }

    const { scope, display } = control;
    const region = isRegion(control) ? control : undefined;
    const element = region ? document.createElement('div') : document.createElement('button');

    entries.set(display, { element, control });
    sharedControls?.set(element, element);

    if (region) {
      regions.set(region.windowDisplay, region);
      element.setAttribute('role', 'group');
      element.tabIndex = 0;
    }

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

      if (region) {
        regions.delete(region.windowDisplay);
      }

      entries.delete(display);
      sharedControls?.delete(element);
      element.remove();
    });

    listen(scope, element, 'focus', () => {
      element.style.outline = '2px solid white';
      element.style.boxShadow = '0 0 0 4px #111';

      if (region) {
        return;
      }

      const shift = { x: 0, y: 0 };

      for (const ancestor of containingRegions(display)) {
        const applied = ancestor.reveal(display, control.boxSize.peek(), shift);

        // Include the inner list's queued movement when revealing the same button in an outer list.
        shift.x += applied.x;
        shift.y += applied.y;
      }
    });
    listen(scope, element, 'blur', () => {
      element.style.outline = '';
      element.style.boxShadow = '';
    });
    listen(scope, element, 'keydown', (event: KeyboardEvent) => {
      if (
        element.hidden ||
        isDisabled(element) ||
        event.isComposing ||
        event.ctrlKey ||
        event.altKey ||
        event.metaKey
      ) {
        return;
      }

      const ancestors = [...containingRegions(display)];
      const handled = Boolean(region?.key(event, true)) || ancestors.some((ancestor) => ancestor.key(event, false));

      if (handled) {
        event.preventDefault();
      }

      const arrow = event.key === 'ArrowUp' || event.key === 'ArrowDown';
      const inRegion = region !== undefined || ancestors.length > 0;

      if (handled || (arrow && inRegion)) {
        scrollRegionKeys.set(event, handled);
      }
    });

    if (region) {
      scope.run(() => effect(() => element.setAttribute('aria-label', region.accessibleName.value)));
    } else if (!isRegion(control)) {
      registerButton(control, element as HTMLButtonElement);
    }
  }

  function registerButton(button: Button, element: HTMLButtonElement): void {
    const { scope } = button;

    element.type = 'button';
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
    const element = target && sharedControls?.get(target);

    return Boolean(element && !element.hidden && !isDisabled(element));
  }

  return { register, sync, isFocusable };
}
