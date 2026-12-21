import type { LayoutAdapter, LayoutNode, Measurement, Placement, Size } from './layout-adapter';
import type { LayoutAlignment, LayoutRect, LayoutSize } from './layout-types';

const fraction = { start: 0, center: 0.5, end: 1 } satisfies Record<LayoutAlignment, number>;

function resolve(size: LayoutSize, available: number | undefined, axis: string): number | undefined {
  if (size === 'intrinsic' || typeof size === 'number') {
    return size === 'intrinsic' ? undefined : size;
  }

  if (available === undefined) {
    throw new Error(`Pixora layout cannot resolve percentage ${axis} against an intrinsic parent.`);
  }

  return (available * Number(size.slice(0, -1))) / 100;
}

function contentSize(size: number | undefined, padding: number): number | undefined {
  return size === undefined ? undefined : Math.max(0, size - padding);
}

export function createAnchorStack(): LayoutAdapter {
  return {
    compute<Id extends object>(root: LayoutNode<Id>, bounds: LayoutRect, measure: (id: Id, size: Size) => Measurement) {
      function arrange(node: LayoutNode<Id>, width?: number, height?: number, isRoot = false): Placement<Id> {
        const { id, direction, gap, padding } = node;
        const horizontalPadding = padding.left + padding.right;
        const verticalPadding = padding.top + padding.bottom;
        const availableWidth = contentSize(width, horizontalPadding);
        const availableHeight = contentSize(height, verticalPadding);
        const row = direction === 'row';
        const column = direction === 'column';
        const measurement = isRoot ? undefined : measure(id, { width, height });
        const children = node.children.map((child) =>
          arrange(
            child,
            resolve(child.width, availableWidth, 'width'),
            resolve(child.height, availableHeight, 'height'),
          ),
        );
        let stackWidth = 0;
        let stackHeight = 0;

        for (const { rect } of children) {
          stackWidth = row ? stackWidth + rect.width : Math.max(stackWidth, rect.width);
          stackHeight = column ? stackHeight + rect.height : Math.max(stackHeight, rect.height);
        }

        const gaps = Math.max(0, children.length - 1) * gap;

        stackWidth += row ? gaps : 0;
        stackHeight += column ? gaps : 0;

        const rect: LayoutRect = {
          x: 0,
          y: 0,
          width: width ?? Math.max(measurement?.width ?? 0, stackWidth + horizontalPadding),
          height: height ?? Math.max(measurement?.height ?? 0, stackHeight + verticalPadding),
        };
        const contentWidth = Math.max(0, rect.width - horizontalPadding);
        const contentHeight = Math.max(0, rect.height - verticalPadding);
        let cursor = (row ? contentWidth - stackWidth : contentHeight - stackHeight) * fraction[node.justify];

        const positioned = children.map((child, index): Placement<Id> => {
          const options = node.children[index];
          const childRect = child.rect;
          const x = row
            ? cursor
            : (contentWidth - childRect.width) * fraction[options.anchor.x ?? (column ? node.align : 'start')];
          const y = column
            ? cursor
            : (contentHeight - childRect.height) * fraction[options.anchor.y ?? (row ? node.align : 'start')];

          cursor += (row ? childRect.width : childRect.height) + gap;

          return { ...child, rect: { ...childRect, x: x + (options.offset.x ?? 0), y: y + (options.offset.y ?? 0) } };
        });

        return { id, rect, padding, measurement, children: positioned };
      }

      return { ...arrange(root, bounds.width, bounds.height, true), rect: bounds };
    },
  };
}
