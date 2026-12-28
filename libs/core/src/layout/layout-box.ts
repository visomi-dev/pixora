import type { Container } from 'pixi.js';

import type { LayoutPadding, LayoutRect } from './layout-types';

export const layoutBoxes = new WeakMap<
  Container,
  {
    size: () => Pick<LayoutRect, 'width' | 'height'>;
    padding: () => LayoutPadding;
    apply: (size?: Pick<LayoutRect, 'width' | 'height'>) => void;
  }
>();

// A nested root whose bounds are derived from an ancestor's layout allocation.
export const allocationDependentRoots = new WeakSet<Container>();
