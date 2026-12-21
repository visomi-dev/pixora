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
