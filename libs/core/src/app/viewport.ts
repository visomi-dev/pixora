import { batch, computed, type ReadonlySignal, signal } from '@preact/signals-core';
import { type Application, Bounds, type Container, Graphics, Matrix } from 'pixi.js';

import { InjectionToken } from '../di/injector';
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

export function createViewport(
  mount: HTMLElement,
  pixi: Application,
  root: Container,
  scope: Scope,
  design?: ViewportSize,
) {
  let desired = readMount(mount);
  const size = signal<ViewportSize>(design ?? Object.freeze(desired));
  const scale = signal(1);
  const textResolution = design ? signal<number>() : undefined;
  const orientation = signal<'landscape' | 'portrait'>('landscape');
  const viewport: Viewport = {
    size: computed(() => size.value),
    scale: computed(() => scale.value),
    orientation: computed(() => orientation.value),
  };
  const mask = design ? pixi.stage.addChild(new Graphics()) : undefined;
  let applied: ViewportSize | undefined;
  let resolution: number | undefined;

  if (mask) {
    root.mask = mask;
  }

  const observer = new ResizeObserver(([entry]) => {
    if (!entry) {
      return;
    }

    const { width, height } = entry.contentRect;

    desired = { width, height };
  });

  scope.onDestroy(() => observer.disconnect());
  observer.observe(mount);

  function apply(): boolean {
    const nextResolution = readResolution(mount);
    const { width, height } = desired;
    const sizeChanged = applied?.width !== width || applied.height !== height;

    if (!sizeChanged && resolution === nextResolution) {
      return false;
    }

    const backing = rendererSize(desired, nextResolution);
    const { canvas } = pixi;

    pixi.renderer.resize(backing.width, backing.height, backing.resolution);
    applied = desired;
    resolution = nextResolution;
    canvas.hidden = width === 0 || height === 0;
    canvas.style.display = canvas.hidden ? 'none' : 'block';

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

    batch(() => {
      if (textResolution && factor > 0) {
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
    });

    return true;
  }

  apply();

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
