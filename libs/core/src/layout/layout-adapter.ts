import type { LayoutAlignment, LayoutRect, LayoutSize } from './layout-types';

export type Insets = { top: number; right: number; bottom: number; left: number };
export type Size = { width?: number; height?: number };
export type Measurement = LayoutRect & { ready?: boolean };
export type LayoutNode<Id extends object = object> = {
  id: Id;
  children: readonly LayoutNode<Id>[];
  direction: 'anchor' | 'row' | 'column';
  padding: Insets;
  gap: number;
  align: LayoutAlignment;
  justify: LayoutAlignment;
  width: LayoutSize;
  height: LayoutSize;
  anchor: { x?: LayoutAlignment; y?: LayoutAlignment };
  offset: { x?: number; y?: number };
};

export type Placement<Id extends object> = {
  id: Id;
  rect: LayoutRect;
  padding: Insets;
  measurement?: Measurement;
  children: readonly Placement<Id>[];
};

export type LayoutAdapter = {
  compute: <Id extends object>(
    root: LayoutNode<Id>,
    bounds: LayoutRect,
    measure: (id: Id, size: Size) => Measurement,
  ) => Placement<Id>;
  dispose?: () => void;
};
