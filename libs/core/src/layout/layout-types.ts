import type { ReadonlySignal } from '@preact/signals-core';
import type { Container } from 'pixi.js';

import type { GameObject } from '../objects/game-object';

/** A rectangle in logical units. Item coordinates use the immediate parent's content origin. */
export type LayoutRect = Readonly<{ x: number; y: number; width: number; height: number }>;

/** Fixed logical pixels, measured content, or a percentage of the parent's content on this axis. */
export type LayoutSize = number | 'intrinsic' | `${number}%`;
export type LayoutAlignment = 'start' | 'center' | 'end';
export type LayoutPadding = number | Readonly<Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>>;
type Axes<T> = Readonly<{ x?: T; y?: T }>;
type Reactive<T> = { [K in keyof T]: T[K] | ReadonlySignal<T[K]> };

type ContainerOptions = {
  direction?: 'anchor' | 'row' | 'column';
  padding?: LayoutPadding;
  gap?: number;
  /** Default cross-axis alignment in a stack. */
  align?: LayoutAlignment;
  /** Placement of the entire stack on its main axis. */
  justify?: LayoutAlignment;
};

export type LayoutRootOptions = Reactive<
  ContainerOptions & {
    /** Defaults to the logical viewport, expressed in the host's local space. */
    bounds?: 'viewport' | LayoutRect;
    /** Align slot edges to renderer pixels for axis-aligned roots. Defaults to false. */
    snap?: boolean;
  }
>;

export type LayoutItemOptions = Reactive<
  ContainerOptions & {
    width?: LayoutSize;
    height?: LayoutSize;
    /** Aligns each axis in anchor mode. In a stack, overrides cross-axis alignment. */
    anchor?: Axes<LayoutAlignment>;
    /** Translates the slot without changing stack spacing. */
    offset?: Axes<number>;
  }
>;

type LayoutParent = {
  /** Last applied allocation, or undefined before the first pass or after detaching. */
  readonly rect: LayoutRect | undefined;
  /** Registers a directly owned PixiJS game object as a layout item. */
  add: (object: GameObject<Container>, options?: LayoutItemOptions) => LayoutItem;
  /** Requests a new measurement during the next layout phase. */
  invalidate: () => void;
  /** Removes this layout and its slots. The game objects stay alive. */
  detach: () => void;
};

export type LayoutRoot = LayoutParent & { update: (options: LayoutRootOptions) => void };
export type LayoutItem = LayoutParent & { update: (options: LayoutItemOptions) => void };
