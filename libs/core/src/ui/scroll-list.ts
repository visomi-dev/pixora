import { computed, type ReadonlySignal, signal } from '@preact/signals-core';
import { Bounds, type Container, FederatedWheelEvent, Graphics, type PointData, Rectangle } from 'pixi.js';

import { tween, type Tween } from '../animation/tween';
import { inject } from '../di/injector';
import { injectPointer, type PointerDrag, pointerSampleTime, tapTolerance } from '../input/inject-pointer';
import { InputView } from '../input/input-runtime';
import { allocationDependentRoots, layoutBoxes } from '../layout/layout-box';
import { insets } from '../layout/layout-options';
import { Layout } from '../layout/layout-runtime';
import type { LayoutItem } from '../layout/layout-types';
import type { GameObject } from '../objects/game-object';
import { input } from '../objects/input';
import { ContainerObject } from '../objects/pixi-objects';
import { effect } from '../reactive/effect';

import { ButtonAccessibility } from './button-accessibility';
import { Panel, requestPanelRender } from './panel';

const sampleWindow = 100;
const frictionTime = 325;
const minSpeed = 0.01;
const wheelOwner = new WeakMap<object, ScrollList>();
const lists = new WeakMap<Container, ScrollList>();

type Sample = { time: number; y: number };

function ownsDescendant(parent: GameObject, object: GameObject): boolean {
  return parent.children.some((child) => child === object || ownsDescendant(child, object));
}

type Drag = {
  start: PointerDrag;
  samples: Sample[];
  claimed: boolean;
  lastMotion?: number;
  y: number;
};

/**
 * A clipped vertical column with drag, inertia, wheel, and keyboard scrolling.
 * All items remain live, including items outside the window. Requires Pixora `1.0.0-beta.2` or later.
 */
export class ScrollList extends Panel {
  private readonly pointer = injectPointer();
  private readonly view = inject(InputView);
  private readonly layoutService = inject(Layout);
  private readonly registerAccessibility = inject(ButtonAccessibility);
  private readonly offset = signal(0);
  private readonly contentHeight = signal(0);
  private readonly hit = new Rectangle();
  private readonly clip = new Rectangle();
  private readonly window = computed(() => {
    const box = this.boxSize.value;
    const { top, right, bottom, left } = insets(this.padding.value);

    return {
      x: left,
      y: top,
      width: Math.max(0, box.width - left - right),
      height: Math.max(0, box.height - top - bottom),
    };
  });

  private column!: ContainerObject;
  private columnLayout!: Pick<LayoutItem, 'add' | 'invalidate'>;
  private frame!: ContainerObject;
  private host!: ContainerObject;
  private mask!: Graphics;
  private drag?: Drag;
  private inertia?: Tween;
  private queued?: { generation: number; position: number };
  private previousHeight = 0;
  private previousWindow = 0;

  /** Name of the native scroll region for assistive technology. */
  readonly accessibleName = input.required<string>();
  /** Space between items, in logical units. Defaults to zero. */
  readonly gap = input(0);
  /** Greatest allowed scroll position, in logical units. */
  readonly maxPosition: ReadonlySignal<number> = computed(() =>
    Math.max(0, this.contentHeight.value - this.window.value.height),
  );
  /** Distance scrolled from the top, in logical units. */
  readonly position: ReadonlySignal<number> = computed(() => this.clamp(this.offset.value, this.maxPosition.value));

  /** Owns the list items. Add each item here before registering it with `layout.add()`. */
  get content(): ContainerObject {
    return this.column;
  }

  /** Registers and measures the list's column items. */
  get layout(): Pick<LayoutItem, 'add' | 'invalidate'> {
    return this.columnLayout;
  }

  /** Sets up the inner layout and input. Call `super.onInit()` before adding items in a subclass. */
  override onInit(): void {
    lists.set(this.display, this);
    this.display.hitArea = this.hit;
    this.frame = this.add(ContainerObject);
    this.frame.display.hitArea = this.clip;
    this.frame.display.renderable = false;
    this.mask = this.display.addChild(new Graphics({ eventMode: 'none' }));
    this.frame.display.mask = this.mask;
    this.scope.onDestroy(() => this.mask.destroy());

    this.host = this.frame.add(ContainerObject, { inputs: { y: computed(() => -this.position.value) } });
    this.column = this.host.add(ContainerObject);
    layoutBoxes.set(this.column.display, {
      size: () => ({ width: 0, height: 0 }),
      padding: () => 0,
      apply: (size) => {
        this.contentHeight.value = size?.height ?? 0;
        this.frame.display.renderable = size !== undefined;
      },
    });
    allocationDependentRoots.add(this.host.display);
    const item = this.layoutService.root(this.host, { bounds: this.window }).add(this.column, {
      direction: 'column',
      width: '100%',
      gap: this.gap,
    });

    this.columnLayout = { add: item.add, invalidate: item.invalidate };
    this.registerAccessibility({
      scope: this.scope,
      display: this.display,
      boxSize: this.boxSize,
      windowDisplay: this.frame.display,
      window: this.clip,
      accessibleName: this.accessibleName,
      maxPosition: this.maxPosition,
      key: (event, onRegion) => this.onKey(event, onRegion),
      reveal: (display, size, shift) => this.reveal(display, size, shift),
    });
    this.pointer.onDrag((drag) => this.onDrag(drag));
    this.display.on('wheel', this.onWheel);
    this.view.canvas.addEventListener('wheel', this.preventPageScroll, { passive: false });
    this.scope.onDestroy(() => {
      lists.delete(this.display);
      this.display.off('wheel', this.onWheel);
      this.view.canvas.removeEventListener('wheel', this.preventPageScroll);
    });
  }

  /**
   * Sets the position immediately, clamped to the scroll range, and stops inertia.
   * @throws If the requested position is not finite.
   */
  scrollTo(position: number): void {
    if (!Number.isFinite(position)) {
      throw new Error('Pixora ScrollList.scrollTo() requires a finite position.');
    }

    this.queued = undefined;
    this.stopInertia();
    this.offset.value = this.clamp(position);
  }

  /**
   * Scrolls the smallest distance needed to reveal a descendant of `content`.
   * A descendant taller than the window aligns at the top.
   * @throws If the object is not a live descendant of `content`.
   */
  scrollIntoView(object: GameObject<Container>): void {
    if (object.scope.disposed || !ownsDescendant(this.column, object)) {
      throw new Error('Pixora ScrollList.scrollIntoView() requires a live descendant of content.');
    }

    this.reveal(object.display, object instanceof Panel ? object.boxSize.peek() : undefined);
  }

  private reveal(display: Container, size?: { width: number; height: number }, shift?: PointData): PointData {
    const window = this.window.peek();
    const { minX, minY, maxX, maxY } = size
      ? { minX: 0, minY: 0, maxX: size.width, maxY: size.height }
      : display.getLocalBounds();
    const global = this.display.getGlobalTransform();
    const transform = display.getGlobalTransform();

    if (shift) {
      transform.translate(shift.x, shift.y);
    }

    const { c, d } = global;
    const bounds = new Bounds();

    transform.prepend(global.invert());

    bounds.addFrame(minX, minY, maxX, maxY, transform);
    // Remove the last applied display offset so consecutive calls use the same content coordinates.
    const top = bounds.minY - this.host.display.y - window.y;
    const bottom = top + bounds.height;
    const current = this.position.peek();

    this.scrollTo(bounds.height > window.height || top < current ? top : Math.max(current, bottom - window.height));

    const delta = -this.position.peek() - this.host.display.y;

    return { x: delta * c, y: delta * d };
  }

  private clamp(position: number, max = this.maxPosition.peek()): number {
    return Math.min(max, Math.max(0, position));
  }

  private stopInertia(): void {
    this.inertia?.cancel();
    this.inertia = undefined;
  }

  private onDrag(point: PointerDrag): void {
    const { phase, pointerId, y } = point;
    const time = pointerSampleTime(point);

    if (phase === 'start') {
      this.beginDrag(point, time);

      return;
    }

    const drag = this.drag;

    if (drag?.start.pointerId !== pointerId) {
      return;
    }

    if (phase === 'cancel' || phase === 'end') {
      this.clearDrag(pointerId);
    }

    if (phase === 'cancel' || (!drag.claimed && phase === 'end')) {
      return;
    }

    if (!drag.claimed && !this.claimDrag(drag, point)) {
      return;
    }

    const delta = drag.y - y;

    drag.y = y;
    this.scrollTo(this.position.peek() + delta);
    this.recordSample(drag, time, y, delta !== 0);

    if (phase === 'end' && time !== undefined) {
      this.finishDrag(drag, { time, y });
    }
  }

  private recordSample(drag: Drag, time: number | undefined, y: number, moved: boolean): void {
    const previous = drag.samples.at(-1);

    // An untimed sample still moves the list but breaks the velocity history.
    if (time === undefined || (previous && time < previous.time)) {
      drag.samples.length = 0;
      drag.lastMotion = undefined;
    }

    if (time === undefined) {
      return;
    }

    if (moved) {
      drag.lastMotion = time;
    }

    if (previous?.time === time) {
      previous.y = y;
    } else {
      drag.samples.push({ time, y });
    }

    while (drag.samples.length > 2 && drag.samples[1].time <= time - sampleWindow) {
      drag.samples.shift();
    }
  }

  private beginDrag(point: PointerDrag, time: number | undefined): void {
    if (this.drag) {
      return;
    }

    const y = point.y;
    const drag: Drag = { start: point, samples: time === undefined ? [] : [{ time, y }], claimed: false, y };

    this.drag = drag;
    this.view.offerPointer(point.pointerId, this.scope, () => this.maxPosition.peek() > 0);

    if (this.maxPosition.peek() > 0 && this.stopCoastingUnderPointer()) {
      drag.claimed = this.view.claimPointer(point.pointerId, this.scope);
    }
  }

  private stopCoastingUnderPointer(): boolean {
    let stopped = false;

    // The innermost scrollable list handles the press, including when an ancestor is moving.
    for (let display: Container | null = this.display; display; display = display.parent) {
      const list = lists.get(display);

      if (list?.inertia) {
        list.stopInertia();
        stopped = true;
      }
    }

    return stopped;
  }

  private clearDrag(pointerId: number): void {
    this.drag = undefined;
    this.view.withdrawPointer(pointerId, this.scope);
  }

  private claimDrag(drag: Drag, point: PointerDrag): boolean {
    const xDistance = point.viewport.x - drag.start.viewport.x;
    const yDistance = point.viewport.y - drag.start.viewport.y;
    const distance = Math.hypot(xDistance, yDistance);

    if (distance <= tapTolerance) {
      return false;
    }

    if (Math.abs(xDistance) >= Math.abs(yDistance)) {
      this.clearDrag(point.pointerId);

      return false;
    }

    if (!this.maxPosition.peek() || !this.view.claimPointer(point.pointerId, this.scope) || this.scope.disposed) {
      return false;
    }

    drag.claimed = true;
    drag.y += ((point.y - drag.y) * tapTolerance) / distance;

    if (drag.samples[0]) {
      drag.samples[0].y = drag.y;
    }

    return true;
  }

  private finishDrag(drag: Drag, { time, y }: Sample): void {
    if (drag.lastMotion === undefined || time - drag.lastMotion >= sampleWindow) {
      return;
    }

    const [first, second] = drag.samples;
    const start = Math.max(first.time, time - sampleWindow);

    if (time <= start) {
      return;
    }

    const startY =
      first.time === start
        ? first.y
        : first.y + ((second.y - first.y) * (start - first.time)) / (second.time - first.time);

    this.coast((startY - y) / (time - start));
  }

  private coast(velocity: number): void {
    const speed = Math.abs(velocity);
    const from = this.position.peek();
    const edge = velocity < 0 ? 0 : this.maxPosition.peek();
    const limit = Math.abs(edge - from);
    const projected = speed * frictionTime;

    if (!Number.isFinite(projected) || speed <= minSpeed || limit <= 0) {
      return;
    }

    const distance = Math.min(limit, (speed - minSpeed) * frictionTime);
    const fraction = distance / projected;
    const durationMs = -frictionTime * Math.log1p(-fraction);

    this.inertia = tween(
      this.offset,
      {
        to: distance === limit ? edge : from + Math.sign(velocity) * distance,
        durationMs,
        easing: (t) => -Math.expm1((-t * durationMs) / frictionTime) / fraction,
        onComplete: () => {
          this.inertia = undefined;
        },
      },
      this.scope,
    );
  }

  private queueScroll(resolve: (position: number) => number): boolean {
    const generation = this.view.generation;
    const queued = this.queued?.generation === generation ? this.queued : undefined;
    const current = this.clamp(queued?.position ?? this.position.peek());
    const position = this.clamp(resolve(current));

    if (position === current || !Number.isFinite(position)) {
      return false;
    }

    if (queued) {
      queued.position = position;

      return true;
    }

    const next = { generation, position };

    if (
      !this.view.enqueue(() => {
        if (!this.scope.disposed && this.queued === next) {
          this.scrollTo(next.position);
        }
      })
    ) {
      return false;
    }

    this.queued = next;

    return true;
  }

  private readonly onWheel = (event: FederatedWheelEvent): void => {
    const { nativeEvent, ctrlKey, deltaX, deltaY, deltaMode } = event;

    if (!nativeEvent || wheelOwner.has(nativeEvent) || ctrlKey || Math.abs(deltaX) >= Math.abs(deltaY)) {
      return;
    }

    const { width, height } = this.view.canvas.getBoundingClientRect();
    const screen = this.view.screen();
    const { c, d } = this.display.getGlobalTransform();
    const cssPerUnit = Math.hypot((c * width) / screen.width, (d * height) / screen.height);
    const delta =
      deltaMode === FederatedWheelEvent.DOM_DELTA_PAGE
        ? deltaY * this.window.peek().height
        : (deltaY * (deltaMode === FederatedWheelEvent.DOM_DELTA_LINE ? 16 : 1)) / cssPerUnit;

    if (Number.isFinite(delta) && this.queueScroll((position) => position + delta)) {
      wheelOwner.set(nativeEvent, this);
    }
  };

  private readonly preventPageScroll = (event: WheelEvent): void => {
    if (wheelOwner.get(event) !== this) {
      return;
    }

    wheelOwner.delete(event);
    event.preventDefault();
  };

  private onKey(event: KeyboardEvent, onRegion: boolean): boolean {
    const page = this.window.peek().height * 0.9;

    switch (event.key) {
      case 'ArrowUp':
        return this.queueScroll((position) => position - 40);
      case 'ArrowDown':
        return this.queueScroll((position) => position + 40);
      case 'PageUp':
        return this.queueScroll((position) => position - page);
      case 'PageDown':
        return this.queueScroll((position) => position + page);
      case ' ':
        return onRegion && this.queueScroll((position) => position + (event.shiftKey ? -page : page));
      case 'Home':
        return this.queueScroll(() => 0);
      case 'End':
        return this.queueScroll(() => this.maxPosition.peek());
      default:
        return false;
    }
  }

  private readonly updateWindow = effect(() => {
    const { width, height } = this.boxSize.value;
    const window = this.window.value;

    this.hit.width = width;
    this.hit.height = height;
    this.clip.set(window.x, window.y, window.width, window.height);
    this.mask.clear().rect(window.x, window.y, window.width, window.height).fill(0xffffff);
    this[requestPanelRender]?.();
  });

  private readonly clampOnResize = effect(() => {
    const height = this.contentHeight.value;
    const window = this.window.value.height;

    if (height < this.previousHeight || window > this.previousWindow) {
      this.stopInertia();
    }

    this.previousHeight = height;
    this.previousWindow = window;
    this.offset.value = this.clamp(this.offset.peek(), Math.max(0, height - window));
  });
}
