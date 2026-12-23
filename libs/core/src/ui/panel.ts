import { computed, signal } from '@preact/signals-core';
import { Graphics, type FillInput, type StrokeInput } from 'pixi.js';

import { layoutBoxes } from '../layout/layout-box';
import type { LayoutPadding, LayoutRect } from '../layout/layout-types';
import { input } from '../objects/input';
import { ContainerObject } from '../objects/pixi-objects';
import { effect } from '../reactive/effect';

/** A rounded box whose registered layout children can use its padding. */
export class Panel extends ContainerObject {
  private readonly allocated = signal<Pick<LayoutRect, 'width' | 'height'> | undefined>(undefined);
  private readonly background = this.display.addChild(new Graphics());

  /** Intrinsic and standalone box width in logical units. Defaults to zero. */
  readonly width = input(0);
  /** Intrinsic and standalone box height in logical units. Defaults to zero. */
  readonly height = input(0);
  /** Corner radius in local units. Defaults to 8. */
  readonly radius = input(8);
  /** Background fill when drawn. Defaults to 0x203044. */
  readonly fill = input<FillInput>(0x203044);
  /** Optional outline. The default leaves the outline off. */
  readonly stroke = input<StrokeInput | undefined>(undefined);
  /** Default inset for registered layout children in local units. Defaults to zero. */
  readonly padding = input<LayoutPadding>(0);
  /** Current size in logical units, using the last layout allocation when one is available. */
  readonly boxSize = computed(() => this.allocated.value ?? this.intrinsicSize());

  /** Creates the owned background and makes its sizing available to layout. */
  constructor() {
    super();
    this.background.eventMode = 'none';
    layoutBoxes.set(this.display, {
      size: () => this.intrinsicSize(),
      padding: () => this.padding.value,
      apply: (size) => {
        const previous = this.allocated.peek();

        if (previous?.width !== size?.width || previous?.height !== size?.height) {
          this.allocated.value = size && { width: size.width, height: size.height };
        }
      },
    });
    this.scope.onDestroy(() => this.background.destroy());
  }

  /** Override to choose a fill from subclass state. The default uses the fill input. */
  protected get backgroundFill(): FillInput {
    return this.fill.value;
  }

  private intrinsicSize() {
    return { width: this.width.value, height: this.height.value };
  }

  private readonly drawBackground = effect(() => {
    const { width, height } = this.boxSize.value;
    const stroke = this.stroke.value;

    this.background.clear();

    if (width <= 0 || height <= 0) {
      return;
    }

    this.background.roundRect(0, 0, width, height, this.radius.value).fill(this.backgroundFill);

    if (stroke !== undefined) {
      this.background.stroke(stroke);
    }
  });
}
