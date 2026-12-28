import { computed, signal } from '@preact/signals-core';
import { Graphics, NineSliceSprite, Texture, type FillInput, type StrokeInput } from 'pixi.js';

import { RenderRequest } from '../app/render-request';
import { inject } from '../di/injector';
import { layoutBoxes } from '../layout/layout-box';
import type { LayoutPadding, LayoutRect } from '../layout/layout-types';
import { input } from '../objects/input';
import { ContainerObject } from '../objects/pixi-objects';
import { effect } from '../reactive/effect';

/** Texture and nine-slice borders for a panel or button background. */
export type PanelArt = {
  /** Background texture owned by the caller or asset registry. */
  texture: Texture;
  /** Border widths in texture pixels. A number applies to all four edges. */
  slice:
    | number
    | Readonly<{
        /** Top border height. */
        top: number;
        /** Right border width. */
        right: number;
        /** Bottom border height. */
        bottom: number;
        /** Left border width. */
        left: number;
      }>;
  /** Logical units per texture pixel. Defaults to one. */
  scale?: number;
};

export function validatePanelArt(art: PanelArt | undefined, name: string): PanelArt | undefined {
  if (art === undefined) {
    return;
  }

  const { slice, scale = 1 } = art;
  const edges = typeof slice === 'number' ? [slice] : [slice.top, slice.right, slice.bottom, slice.left];

  for (const edge of edges) {
    if (!Number.isFinite(edge) || edge < 0) {
      throw new Error(`Invalid Pixora ${name} slice: ${edge}. Expected a finite, non-negative border.`);
    }
  }

  if (!Number.isFinite(scale) || scale <= 0) {
    throw new Error(`Invalid Pixora ${name} scale: ${scale}. Expected a positive, finite scale.`);
  }

  return art;
}

/** A box with a rounded fill or an art background whose registered layout children can use its padding. */
export class Panel extends ContainerObject {
  private readonly allocated = signal<Pick<LayoutRect, 'width' | 'height'> | undefined>(undefined);
  private readonly background = this.display.addChild(new Graphics());
  private readonly requestArtRender = inject(RenderRequest, { optional: true });

  private artSprite?: NineSliceSprite;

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
  /** Optional nine-slice background in place of fill, stroke, and radius. The caller owns the texture. */
  readonly art = input<PanelArt | undefined>(undefined);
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
    this.scope.onDestroy(() => {
      if (!this.artSprite) {
        return;
      }

      // Pixi detaches a dynamic texture's update listener when the texture is replaced.
      this.artSprite.texture = Texture.EMPTY;
      this.artSprite.destroy();
    });
  }

  /** Override to choose a fill from subclass state. The default uses the fill input. */
  protected get backgroundFill(): FillInput {
    return this.fill.value;
  }

  /** Override to choose art from subclass state. The default uses the art input. */
  protected get backgroundArt(): PanelArt | undefined {
    return validatePanelArt(this.art.value, 'panel art');
  }

  /** Allows a subclass to request a redraw when the background uses its fill. */
  protected get redrawBackground(): boolean {
    return false;
  }

  private intrinsicSize() {
    return { width: this.width.value, height: this.height.value };
  }

  private drawArt({ texture, slice, scale = 1 }: PanelArt, width: number, height: number): void {
    const sprite = (this.artSprite ??= this.display.addChildAt(
      new NineSliceSprite({ texture, anchor: { x: 0, y: 0 }, eventMode: 'none' }),
      1,
    ));
    const resolution = texture.source.resolution;
    const spriteScale = scale * resolution;
    const { top, right, bottom, left } =
      typeof slice === 'number' ? { top: slice, right: slice, bottom: slice, left: slice } : slice;

    sprite.texture = texture;
    sprite.topHeight = top / resolution;
    sprite.rightWidth = right / resolution;
    sprite.bottomHeight = bottom / resolution;
    sprite.leftWidth = left / resolution;
    // Pixi fits the corners to the local box. Scaling the sprite keeps its UVs in texture units.
    sprite.scale.set(spriteScale);
    sprite.setSize(width / spriteScale, height / spriteScale);
    sprite.visible = true;
  }

  private readonly drawBackground = effect(() => {
    const { width, height } = this.boxSize.value;
    const art = this.backgroundArt;

    this.background.clear();

    if (art || this.artSprite || this.redrawBackground) {
      this.requestArtRender?.();
    }

    if (art && width > 0 && height > 0) {
      this.drawArt(art, width, height);

      return;
    }

    if (this.artSprite) {
      this.artSprite.visible = false;
      this.artSprite.texture = Texture.EMPTY;
    }

    if (art) {
      return;
    }

    const stroke = this.stroke.value;

    if (width <= 0 || height <= 0) {
      return;
    }

    this.background.roundRect(0, 0, width, height, this.radius.value).fill(this.backgroundFill);

    if (stroke !== undefined) {
      this.background.stroke(stroke);
    }
  });
}
