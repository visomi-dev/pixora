import { Container, type Matrix, type PointData } from 'pixi.js';

import type { Viewport } from '../app/viewport';
import { InjectionToken } from '../di/injector';
import type { GameObject } from '../objects/game-object';
import { effect } from '../reactive/effect';
import type { Scope } from '../reactive/scope';
import { throwCollectedErrors } from '../reactive/throw-collected-errors';

import { createAnchorStack } from './anchor-stack';
import type { LayoutNode, Placement } from './layout-adapter';
import { allocationDependentRoots, layoutBoxes } from './layout-box';
import { checkKeys, length, normalize, readOptions } from './layout-options';
import type { LayoutItem, LayoutItemOptions, LayoutRect, LayoutRoot, LayoutRootOptions } from './layout-types';
import { createDisplayMeasurement, watchFonts } from './measure-display';

/** Creates layout roots owned by a scene or game object. */
export type Layout = {
  /**
   * Registers an unregistered, live host whose PixiJS display can accept children.
   * Throws for invalid hosts or options. Layout runs after display bindings and before rendering.
   */
  root: (host: GameObject<Container>, options?: LayoutRootOptions) => LayoutRoot;
};

/**
 * Injects the app's scoped layout service. Slots position display wrappers so that a game's
 * own transforms remain available for animation and other local changes.
 *
 * @example
 * ```ts
 * import { defineScene, inject, Label, Layout, onInit } from 'pixora';
 *
 * const Menu = defineScene((host) => {
 *   const layout = inject(Layout);
 *   onInit(() => {
 *     const root = layout.root(host, { direction: 'column', padding: 16 });
 *     const title = host.add(Label, { inputs: { text: 'Lantern Harbor' } });
 *     root.add(title, { width: '100%' });
 *   });
 * });
 * ```
 */
export const Layout = new InjectionToken<Layout>('Pixora layout');

type Snap = (x: number, y: number) => { x: number; y: number };

function pixelSnap(matrix: Matrix | undefined, resolution: number): Snap {
  if (!matrix?.a || !matrix.d || Math.abs(matrix.b) > 1e-10 || Math.abs(matrix.c) > 1e-10) {
    return (x, y) => ({ x, y });
  }

  const { a, d, tx, ty } = matrix;

  return (x, y) => ({
    x: (Math.round((x * a + tx) * resolution) / resolution - tx) / a,
    y: (Math.round((y * d + ty) * resolution) / resolution - ty) / d,
  });
}

type Node = {
  object: GameObject<Container>;
  scope: Scope;
  children: Set<Node>;
  options: ReturnType<typeof normalize>;
  wrapper?: Container;
  content?: Container;
  measurement?: ReturnType<typeof createDisplayMeasurement>;
  rect?: LayoutRect;
};

function snapshot(node: Node): LayoutNode<Node> {
  return { ...node.options, id: node, children: [...node.children].map(snapshot) };
}

function applyPlacement(result: Placement<Node>, snap: Snap): void {
  function place(
    placement: Placement<Node>,
    logicalOrigin: PointData,
    snappedOrigin: PointData,
    mountOrigin: PointData,
  ): void {
    const node = placement.id;

    if (node.scope.disposed) {
      return;
    }

    const { rect, padding, measurement } = placement;
    const x = logicalOrigin.x + rect.x;
    const y = logicalOrigin.y + rect.y;
    const start = snap(x, y);
    const end = snap(x + rect.width, y + rect.height);
    const applied = Object.freeze({
      x: start.x - snappedOrigin.x,
      y: start.y - snappedOrigin.y,
      width: end.x - start.x,
      height: end.y - start.y,
    });

    node.rect = applied;

    if (node.wrapper && node.content && measurement) {
      node.wrapper.position.set(applied.x + mountOrigin.x, applied.y + mountOrigin.y);
      node.content.position.set(-measurement.x, -measurement.y);
      node.content.renderable = measurement.ready !== false;
      node.measurement?.apply(applied, measurement.ready !== false);
    } else {
      layoutBoxes.get(node.object.display)?.apply(applied);
    }

    const childLogical = { x: x + padding.left, y: y + padding.top };
    const childSnapped = { x: start.x + padding.left, y: start.y + padding.top };
    const childMount = node.wrapper ? { x: padding.left, y: padding.top } : childSnapped;

    for (const child of placement.children) {
      place(child, childLogical, childSnapped, childMount);
    }
  }

  const origin = { x: 0, y: 0 };

  place(result, origin, origin, origin);
}

function observe(node: Node, fontVersion: number): void {
  node.measurement?.observe(fontVersion);

  for (const child of node.children) {
    observe(child, fontVersion);
  }
}

export function createLayoutRuntime({
  stage,
  viewport,
  document,
  scope,
  resolution,
  requestRender,
}: {
  stage: Container;
  viewport: Viewport;
  document: Document;
  scope: Scope;
  resolution: () => number;
  requestRender: () => void;
}) {
  type Root = {
    node: Node;
    bounds: 'viewport' | LayoutRect;
    snap: boolean;
    transform?: readonly number[];
    adapter: ReturnType<typeof createAnchorStack>;
  };

  const roots = new Set<Root>();
  const dirty = new Set<Root>();
  const registered = new WeakSet<GameObject>();
  const fonts = document.fonts;
  const fontVersion = watchFonts(fonts, scope, requestRender);

  function createRoot(host: GameObject<Container>, initial: LayoutRootOptions = {}): LayoutRoot {
    checkKeys(initial, true);

    if (
      registered.has(host) ||
      !(host.display instanceof Container) ||
      !host.display.allowChildren ||
      host.scope.disposed
    ) {
      throw new Error('Pixora layout needs a live, unregistered Pixi container as its root.');
    }

    const node: Node = { object: host, scope: scope.createChild(), children: new Set(), options: normalize({}) };
    const state: Root = { node, bounds: 'viewport', snap: false, adapter: createAnchorStack() };
    const unregisterHost = host.scope.onDestroy(() => node.scope.dispose());
    const invalidate = () => {
      if (!node.scope.disposed) {
        dirty.add(state);
      }
    };

    registered.add(host);
    roots.add(state);
    node.scope.onDestroy(() => {
      unregisterHost();
      registered.delete(host);
      roots.delete(state);
      dirty.delete(state);
      node.rect = undefined;
      layoutBoxes.get(host.display)?.apply();
      requestRender();
      state.adapter.dispose?.();
    });

    function bind<T extends LayoutRootOptions | LayoutItemOptions>(
      target: Node,
      defaults: T,
      apply: (options: T) => void,
    ) {
      let options = { ...defaults };
      let stop: (() => void) | undefined;

      function connect(): void {
        stop = target.scope.run(() =>
          effect(() => {
            apply(options);
            invalidate();
          }),
        );
      }

      connect();

      return (patch: T) => {
        if (target.scope.disposed) {
          return;
        }

        checkKeys(patch, target === node);
        const previous = options;

        stop?.();
        options = { ...options, ...patch };

        try {
          connect();
        } catch (error) {
          // A rejected patch leaves the previous subscription and allocation usable.
          options = previous;
          connect();

          throw error;
        }
      };
    }

    function common<T extends LayoutRootOptions | LayoutItemOptions>(target: Node, update: (options: T) => void) {
      return {
        get rect() {
          return target.rect;
        },
        add: (object: GameObject<Container>, options: LayoutItemOptions = {}) => add(target, object, options),
        invalidate: () => {
          if (!target.scope.disposed) {
            invalidate();
          }
        },
        detach: () => target.scope.dispose(),
        update,
      };
    }

    function add(parent: Node, object: GameObject<Container>, options: LayoutItemOptions): LayoutItem {
      checkKeys(options, false);
      const hostDisplay = parent.object.display;
      const { display } = object;

      if (
        parent.scope.disposed ||
        object.scope.disposed ||
        registered.has(object) ||
        !(display instanceof Container) ||
        !parent.object.children.includes(object) ||
        display.parent !== hostDisplay
      ) {
        throw new Error('Pixora layout items must be live, unregistered direct children of their layout parent.');
      }

      const wrapper = new Container();
      const content = wrapper.addChild(new Container());
      const itemScope = parent.scope.createChild();
      const item: Node = { object, scope: itemScope, wrapper, content, children: new Set(), options: normalize({}) };
      const unregisterObject = object.scope.onDestroy(() => itemScope.dispose());

      registered.add(object);
      parent.children.add(item);
      itemScope.onDestroy(() => {
        unregisterObject();
        registered.delete(object);
        parent.children.delete(item);
        item.rect = undefined;

        if (display.parent === content && !hostDisplay.destroyed) {
          const index =
            wrapper.parent === hostDisplay ? hostDisplay.getChildIndex(wrapper) : hostDisplay.children.length;

          hostDisplay.addChildAt(display, index);
        }

        wrapper.destroy({ children: true });
        requestRender();
        invalidate();
      });

      try {
        const index = hostDisplay.getChildIndex(display);

        if (parent.wrapper) {
          parent.wrapper.addChild(wrapper);
        } else {
          hostDisplay.addChildAt(wrapper, index);
        }

        content.addChild(display);
        item.measurement = createDisplayMeasurement(display, itemScope, invalidate);

        const update = bind(item, options, (values) => {
          const resolved = readOptions(values);
          const box = layoutBoxes.get(display);

          box?.size();
          item.options = normalize({ ...resolved, padding: resolved.padding ?? box?.padding() });
        });

        return common(item, update);
      } catch (error) {
        itemScope.dispose();

        throw error;
      }
    }

    try {
      const update = bind(node, initial, (options) => {
        const resolved = readOptions(options);
        const bounds = resolved.bounds ?? 'viewport';

        if (bounds !== 'viewport' && bounds !== 'safe-area') {
          length(bounds.x, 'root x', true);
          length(bounds.y, 'root y', true);
          length(bounds.width, 'root width');
          length(bounds.height, 'root height');
        }

        node.options = normalize({
          ...resolved,
          padding: resolved.padding ?? layoutBoxes.get(host.display)?.padding(),
        });
        state.bounds = bounds === 'safe-area' ? viewport.safeArea.value : bounds;
        state.snap = resolved.snap ?? false;
      });

      return common(node, update);
    } catch (error) {
      node.scope.dispose();

      throw error;
    }
  }

  function prepare(root: Root, viewportChanged: boolean) {
    const { display } = root.node.object;
    let ancestor: Container | null = display;

    while (ancestor && ancestor !== stage) {
      ancestor = ancestor.parent;
    }

    if (!ancestor) {
      return;
    }

    const matrix = root.snap ? display.getGlobalTransform() : undefined;
    const dpr = resolution();

    if (matrix) {
      const { a, b, c, d, tx, ty } = matrix;
      const transform = [a, b, c, d, tx, ty, dpr];

      if (transform.some((value, i) => value !== root.transform?.[i])) {
        root.transform = transform;
        dirty.add(root);
      }
    }

    observe(root.node, fontVersion.peek());

    if (dirty.delete(root) || (viewportChanged && root.bounds === 'viewport')) {
      const bounds = root.bounds === 'viewport' ? { x: 0, y: 0, ...viewport.size.peek() } : root.bounds;

      return { root, tree: snapshot(root.node), bounds, snap: pixelSnap(matrix, dpr) };
    }

    return undefined;
  }

  function flush(viewportChanged: boolean): void {
    const pending: NonNullable<ReturnType<typeof prepare>>[] = [];
    const dependent: { root: Root; depth: number }[] = [];
    const version = fontVersion.peek();
    const errors: unknown[] = [];

    function apply(placement: ReturnType<typeof prepare>): void {
      if (!placement || placement.root.node.scope.disposed) {
        return;
      }

      const { root, tree, bounds, snap } = placement;

      try {
        const result = root.adapter.compute(tree, bounds, (id, size) => id.measurement!.measure(size, fonts, version));

        requestRender();
        applyPlacement(result, snap);
      } catch (error) {
        errors.push(error);
      }
    }

    for (const root of roots) {
      const display = root.node.object.display;

      if (allocationDependentRoots.has(display)) {
        let depth = 0;

        for (let parent = display.parent; parent; parent = parent.parent) {
          depth++;
        }

        dependent.push({ root, depth });
      } else {
        const placement = prepare(root, viewportChanged);

        if (placement) {
          pending.push(placement);
        }
      }
    }

    pending.forEach(apply);

    // An inner scroll window can inherit its allocation from another list.
    for (const { root } of dependent.sort((a, b) => a.depth - b.depth)) {
      apply(prepare(root, viewportChanged));
    }

    throwCollectedErrors(errors, 'Pixora layout failed.');
  }

  return { layout: { root: createRoot } satisfies Layout, flush, fontVersion };
}
