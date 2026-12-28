import { isSignal } from '../objects/is-signal';

import type { Insets, LayoutNode } from './layout-adapter';
import type { LayoutAlignment, LayoutPadding, LayoutRootOptions, LayoutSize } from './layout-types';

type Values<T> = { [K in keyof T]: Exclude<T[K], { peek: () => unknown }> };

export function readOptions<T extends object>(options: T): Values<T> {
  return Object.fromEntries(
    Object.entries(options).map(([key, value]: [string, unknown]) => [key, isSignal(value) ? value.value : value]),
  ) as Values<T>;
}

export function length(value: number, name: string, signed = false): number {
  if (!Number.isFinite(value) || (!signed && value < 0)) {
    throw new Error(`Invalid Pixora layout ${name}: ${value}.`);
  }

  return value;
}

function size(value: LayoutSize = 'intrinsic'): LayoutSize {
  if (typeof value === 'number') {
    return length(value, 'size');
  }

  if (value !== 'intrinsic') {
    if (typeof value !== 'string' || !value.endsWith('%') || !value.slice(0, -1).trim()) {
      throw new Error(`Unsupported Pixora layout size: ${value}.`);
    }

    length(Number(value.slice(0, -1)), 'percentage');
  }

  return value;
}

function alignment(value: LayoutAlignment): LayoutAlignment;
function alignment(value: LayoutAlignment | undefined): LayoutAlignment | undefined;

function alignment(value: LayoutAlignment | undefined): LayoutAlignment | undefined {
  if (value !== undefined && value !== 'start' && value !== 'center' && value !== 'end') {
    throw new Error(`Unsupported Pixora layout alignment: ${value}.`);
  }

  return value;
}

export function insets(padding: LayoutPadding = 0): Insets {
  const p = typeof padding === 'number' ? { top: padding, right: padding, bottom: padding, left: padding } : padding;

  return {
    top: length(p.top ?? 0, 'padding'),
    right: length(p.right ?? 0, 'padding'),
    bottom: length(p.bottom ?? 0, 'padding'),
    left: length(p.left ?? 0, 'padding'),
  };
}

export function normalize(
  options: Values<LayoutRootOptions> & Partial<Pick<LayoutNode, 'anchor' | 'offset' | 'width' | 'height'>>,
): Omit<LayoutNode, 'id' | 'children'> {
  const { direction = 'anchor', padding, gap = 0, align = 'start', justify = 'start', offset, anchor } = options;

  if (direction !== 'anchor' && direction !== 'row' && direction !== 'column') {
    throw new Error(`Unsupported Pixora layout direction: ${direction}.`);
  }

  return {
    direction,
    padding: insets(padding),
    gap: length(gap, 'gap'),
    align: alignment(align),
    justify: alignment(justify),
    width: size(options.width),
    height: size(options.height),
    anchor: {
      x: alignment(anchor?.x),
      y: alignment(anchor?.y),
    },
    offset: { x: length(offset?.x ?? 0, 'offset', true), y: length(offset?.y ?? 0, 'offset', true) },
  };
}

export function checkKeys(options: object, root: boolean): void {
  const keys = [
    'direction',
    'padding',
    'gap',
    'align',
    'justify',
    ...(root ? ['bounds', 'snap'] : ['width', 'height', 'anchor', 'offset']),
  ];

  for (const key of Object.keys(options)) {
    if (!keys.includes(key)) {
      throw new Error(`Unsupported Pixora layout option: ${key}.`);
    }
  }
}
