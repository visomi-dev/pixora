import type { ReadonlySignal } from '@preact/signals-core';
import type { Container } from 'pixi.js';

import type { GameObject } from '../objects/game-object';

/** A rectangle in logical units. Item coordinates use the immediate parent's content origin. */
export type LayoutRect = Readonly<{
  /** Horizontal offset from the content origin, or from the host origin for a root. */
  x: number;
  /** Vertical offset from the content origin, or from the host origin for a root. */
  y: number;
  /** Horizontal extent before the display's transform. */
  width: number;
  /** Vertical extent before the display's transform. */
  height: number;
}>;

/** Fixed logical pixels, measured content, or a percentage of the parent's content on this axis. */
export type LayoutSize = number | 'intrinsic' | `${number}%`;
/** Where to put the available space on an axis. Start is left or top, and end is right or bottom. */
export type LayoutAlignment = 'start' | 'center' | 'end';
/** Non-negative inset in logical units. A single number applies to all sides. Omitted sides are zero. */
export type LayoutPadding = number | Readonly<Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>>;
/** Per-axis overrides. Omitted axes use the container's defaults. */
type Axes<T> = Readonly<{
  /** Horizontal override. */
  x?: T;
  /** Vertical override. */
  y?: T;
}>;
/** Allows each option to come from a signal. */
type Reactive<T> = { [K in keyof T]: T[K] | ReadonlySignal<T[K]> };

/** Controls the placement of a layout node's children. */
type ContainerOptions = {
  /** Defaults to independent placement with anchor. Row and column stack children in registration order. */
  direction?: 'anchor' | 'row' | 'column';
  /** Shrinks the content area. Defaults to the host panel's padding, when present, or zero. */
  padding?: LayoutPadding;
  /** Distance between stack items in logical units. Defaults to zero and is ignored in anchor mode. */
  gap?: number;
  /** Default cross-axis alignment in a stack. Defaults to start. */
  align?: LayoutAlignment;
  /** Placement of the entire stack on its main axis. Defaults to start. */
  justify?: LayoutAlignment;
};

/** Options for laying out a host's children. Each field accepts a value or a read-only signal. */
export type LayoutRootOptions = Reactive<
  ContainerOptions & {
    /**
     * Defaults to the full logical viewport. Use 'safe-area' to avoid browser safe-area insets.
     * All bounds are expressed in the host's local space.
     */
    bounds?: 'viewport' | 'safe-area' | LayoutRect;
    /** Align slot edges to renderer pixels for axis-aligned roots. Defaults to false. */
    snap?: boolean;
  }
>;

/** Options for a slot and its nested items. Each field accepts a value or a read-only signal. */
export type LayoutItemOptions = Reactive<
  ContainerOptions & {
    /** Slot width, defaulting to intrinsic. A percentage requires a resolved parent width. */
    width?: LayoutSize;
    /** Slot height, defaulting to intrinsic. A percentage requires a resolved parent height. */
    height?: LayoutSize;
    /** Aligns each axis in anchor mode. In a stack, overrides cross-axis alignment. */
    anchor?: Axes<LayoutAlignment>;
    /** Translates the slot in signed logical units without changing stack spacing. Defaults to zero. */
    offset?: Axes<number>;
  }
>;

/** Shared operations for roots and nested layout items. */
type LayoutParent = {
  /** Last applied allocation, or undefined before the first pass or after detaching. */
  readonly rect: LayoutRect | undefined;
  /** Registers a live, unregistered direct game object and display child. Throws for an invalid child or options. */
  add: (object: GameObject<Container>, options?: LayoutItemOptions) => LayoutItem;
  /** Marks the root for measurement on a later frame while it is attached to the stage. */
  invalidate: () => void;
  /** Disposes the slots and restores wrapped displays to their owning game objects. */
  detach: () => void;
};

/** Layout attached to a host. It detaches when the host or app is disposed. */
export type LayoutRoot = LayoutParent & {
  /** Merges changed options into the current options. A rejected patch keeps the previous options. */
  update: (options: LayoutRootOptions) => void;
};
/** Layout slot for a game object. It detaches with the parent layout or when the object is disposed. */
export type LayoutItem = LayoutParent & {
  /** Merges changed options into the current options. Pass undefined for a field to restore its default. */
  update: (options: LayoutItemOptions) => void;
};
