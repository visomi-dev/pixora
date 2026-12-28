import { batch, computed, type ReadonlySignal, signal } from '@preact/signals-core';
import { type Application, Bounds, type Container, Graphics, Matrix } from 'pixi.js';

import { InjectionToken } from '../di/injector';
import type { LayoutRect } from '../layout/layout-types';
import type { Scope } from '../reactive/scope';

/** Logical width and height in game units. */
export type ViewportSize = Readonly<{
  /** Horizontal extent in logical units. */
  width: number;
  /** Vertical extent in logical units. */
  height: number;
}>;

/** Chooses fluid sizing or a fixed design size that fits within the mount. */
export type ViewportOptions =
  | {
      /** Follow the mount's content size in CSS pixels. */
      mode: 'resize';
    }
  | {
      /** Center the design rectangle in the mount and clip the scene at its edges. */
      mode: 'fit';
      /** Positive, finite design width in logical units. */
      width: number;
      /** Positive, finite design height in logical units. */
      height: number;
    };

/** Frame-aligned viewport measurements. */
export type Viewport = {
  /** The design size in fit mode, or the mount content size in CSS pixels in resize mode. */
  readonly size: ReadonlySignal<ViewportSize>;
  /**
   * The rectangle in logical viewport coordinates that avoids the browser's safe-area insets.
   * Equals the full viewport without insets. Mount and window resizes, orientation changes,
   * and changes to the inset probe's size refresh the measurement.
   * Scrolling alone does not refresh the canvas position.
   */
  readonly safeArea: ReadonlySignal<LayoutRect>;
  /** CSS pixels per logical unit. A collapsed fit viewport has a scale of zero. */
  readonly scale: ReadonlySignal<number>;
  /** Orientation of the mount, with square mounts treated as landscape. */
  readonly orientation: ReadonlySignal<'landscape' | 'portrait'>;
};

/**
 * Injects the app's viewport. Measurements publish at the start of the frame.
 *
 * @example
 * ```ts
 * import { defineScene, inject, Viewport } from 'pixora';
 *
 * const Screen = defineScene(() => {
 *   const viewport = inject(Viewport);
 *   console.log(viewport.size.value);
 * });
 * ```
 */
export const Viewport = new InjectionToken<Viewport>('Pixora viewport');

export function getDesignSize(options?: ViewportOptions): ViewportSize | undefined {
  if (options?.mode !== 'fit') {
    return undefined;
  }

  const { width, height } = options;

  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Pixora fit viewport requires a positive, finite width and height.');
  }

  return Object.freeze({ width, height });
}

export function readMount(mount: HTMLElement): ViewportSize {
  const style = mount.ownerDocument.defaultView?.getComputedStyle(mount);
  const horizontalPadding =
    Number.parseFloat(style?.paddingLeft ?? '0') + Number.parseFloat(style?.paddingRight ?? '0');
  const verticalPadding = Number.parseFloat(style?.paddingTop ?? '0') + Number.parseFloat(style?.paddingBottom ?? '0');

  return {
    width: Math.max(0, mount.clientWidth - (horizontalPadding || 0)),
    height: Math.max(0, mount.clientHeight - (verticalPadding || 0)),
  };
}

export function readResolution(mount: HTMLElement): number {
  const resolution = mount.ownerDocument.defaultView?.devicePixelRatio ?? 1;

  return Number.isFinite(resolution) && resolution > 0 ? resolution : 1;
}

export function rendererSize({ width, height }: ViewportSize, resolution: number) {
  // Keep at least one backing pixel even when the CSS mount is collapsed.
  return {
    width: Math.max(width, 1 / resolution),
    height: Math.max(height, 1 / resolution),
    resolution,
  };
}

function intersectAxis(
  canvasStart: number,
  canvasExtent: number,
  contentFraction: number,
  logicalExtent: number,
  [safeStart, safeEnd]: [number, number],
): [start: number, extent: number] {
  // Center the fitted content within the canvas client rectangle before clipping to the safe edges.
  const contentExtent = canvasExtent * contentFraction;
  const contentStart = canvasStart + (canvasExtent - contentExtent) / 2;
  const pixelsPerUnit = contentExtent / logicalExtent;
  const toLogical = (point: number) => {
    const offset = Math.max(0, point - contentStart);

    return offset >= contentExtent ? logicalExtent : offset / pixelsPerUnit;
  };
  const start = toLogical(safeStart);

  return [start, Math.max(0, toLogical(safeEnd) - start)];
}

function readSafeArea(
  canvas: HTMLCanvasElement,
  probe: HTMLElement,
  mountSize: ViewportSize,
  logicalSize: ViewportSize,
  scale: number,
): LayoutRect {
  const fullArea = { x: 0, y: 0, ...logicalSize };
  const view = canvas.ownerDocument.defaultView;

  if (!view) {
    return fullArea;
  }

  const style = view.getComputedStyle(probe);
  const left = Number.parseFloat(style.paddingLeft) || 0;
  const right = Number.parseFloat(style.paddingRight) || 0;
  const top = Number.parseFloat(style.paddingTop) || 0;
  const bottom = Number.parseFloat(style.paddingBottom) || 0;

  if (!(left || right || top || bottom)) {
    return fullArea;
  }

  const rect = canvas.getBoundingClientRect();

  if (canvas.hidden || scale === 0 || rect.width <= 0 || rect.height <= 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const [x, width] = intersectAxis(
    rect.left,
    rect.width,
    (logicalSize.width * scale) / mountSize.width,
    logicalSize.width,
    [left, view.innerWidth - right],
  );
  const [y, height] = intersectAxis(
    rect.top,
    rect.height,
    (logicalSize.height * scale) / mountSize.height,
    logicalSize.height,
    [top, view.innerHeight - bottom],
  );

  return { x, y, width, height };
}

export function createViewport(
  mount: HTMLElement,
  pixi: Application,
  root: Container,
  scope: Scope,
  design?: ViewportSize,
) {
  let desired = readMount(mount);
  const size = signal<ViewportSize>(design ?? Object.freeze(desired));
  const safeArea = signal<LayoutRect>(Object.freeze({ x: 0, y: 0, ...size.peek() }));
  const scale = signal(1);
  const textResolution = design ? signal<number>() : undefined;
  const orientation = signal<'landscape' | 'portrait'>('landscape');
  const viewport: Viewport = {
    size: computed(() => size.value),
    safeArea: computed(() => safeArea.value),
    scale: computed(() => scale.value),
    orientation: computed(() => orientation.value),
  };
  const mask = design ? pixi.stage.addChild(new Graphics()) : undefined;
  let applied: ViewportSize | undefined;
  let resolution: number | undefined;
  let safeAreaDirty = true;

  if (mask) {
    root.mask = mask;
  }

  const document = mount.ownerDocument;
  const view = document.defaultView;
  const probe = document.createElement('div');

  probe.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 0;
    height: 0;
    box-sizing: content-box;
    visibility: hidden;
    pointer-events: none;
    padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px)
      env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
  `;
  scope.onDestroy(() => probe.remove());
  document.documentElement.appendChild(probe);

  const invalidateSafeArea = () => {
    safeAreaDirty = true;
  };
  const screenOrientation = view?.screen?.orientation;
  const orientationTarget = screenOrientation ?? view;
  const orientationEvent = screenOrientation ? 'change' : 'orientationchange';

  view?.addEventListener('resize', invalidateSafeArea);
  orientationTarget?.addEventListener(orientationEvent, invalidateSafeArea);
  scope.onDestroy(() => {
    view?.removeEventListener('resize', invalidateSafeArea);
    orientationTarget?.removeEventListener(orientationEvent, invalidateSafeArea);
  });

  const observer = new ResizeObserver((entries) => {
    const mountEntry = entries.find(({ target }) => target === mount);

    if (mountEntry) {
      const { width, height } = mountEntry.contentRect;

      desired = { width, height };
    }

    invalidateSafeArea();
  });

  scope.onDestroy(() => observer.disconnect());
  observer.observe(mount);
  // The insets change the probe's padding even when its content size stays at zero.
  observer.observe(probe, { box: 'border-box' });

  function apply(): boolean {
    const nextResolution = readResolution(mount);
    const { width, height } = desired;
    const sizeChanged = applied?.width !== width || applied.height !== height;
    const rendererChanged = sizeChanged || resolution !== nextResolution;

    if (!rendererChanged && !safeAreaDirty) {
      return false;
    }

    const { canvas } = pixi;

    if (rendererChanged) {
      const backing = rendererSize(desired, nextResolution);

      pixi.renderer.resize(backing.width, backing.height, backing.resolution);
      applied = desired;
      resolution = nextResolution;
      canvas.hidden = width === 0 || height === 0;
      canvas.style.display = canvas.hidden ? 'none' : 'block';
    }

    const factor = design ? Math.min(width / design.width, height / design.height) : 1;

    if (sizeChanged && design && mask) {
      const contentWidth = design.width * factor;
      const contentHeight = design.height * factor;
      const x = (width - contentWidth) / 2;
      const y = (height - contentHeight) / 2;

      root.position.set(x, y);
      root.scale.set(factor);
      mask.clear().rect(x, y, contentWidth, contentHeight).fill(0xffffff);
    }

    const nextSafeArea = readSafeArea(canvas, probe, desired, design ?? desired, factor);
    const previousSafeArea = safeArea.peek();

    safeAreaDirty = false;

    batch(() => {
      if (rendererChanged && textResolution && factor > 0) {
        // Keep downscaled glyphs at least 1x and cap the cost of magnifying them.
        // Include the native DPR in the range so a unit fit scale uses native density.
        const min = Math.min(1, nextResolution);
        const max = Math.max(4, nextResolution);

        textResolution.value = Math.min(max, Math.max(min, nextResolution * factor));
      }

      orientation.value = width >= height ? 'landscape' : 'portrait';
      scale.value = factor;

      if (!design && sizeChanged) {
        size.value = Object.freeze(desired);
      }

      if (
        nextSafeArea.x !== previousSafeArea.x ||
        nextSafeArea.y !== previousSafeArea.y ||
        nextSafeArea.width !== previousSafeArea.width ||
        nextSafeArea.height !== previousSafeArea.height
      ) {
        safeArea.value = Object.freeze(nextSafeArea);
      }
    });

    return rendererChanged;
  }

  const bounds = new Bounds();
  const matrix = new Matrix();
  const fitBounds =
    design &&
    (() => {
      // Pixi excludes mask graphics from measured bounds.
      bounds.clear().addFrame(0, 0, design.width, design.height, root.getGlobalTransform(matrix));

      return bounds;
    });

  return { viewport, textResolution, apply, fitBounds };
}
