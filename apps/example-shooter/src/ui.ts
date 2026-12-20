import { Rectangle } from 'pixi.js';
import {
  ContainerObject,
  type GameObject,
  GraphicsObject,
  injectPointer,
  input,
  type ReadonlySignal,
  TextObject,
} from 'pixora';

import { FONT } from './settings.js';

export const INK = 0xe9faf7;
export const MINT = 0x88ead2;
export const MUTED = 0xa9c8cb;
export const AMBER = 0xffc97e;
export const PANEL = 0x102635;
export const LINE = 0x3a6270;

type LabelOptions = {
  text: string | ReadonlySignal<string>;
  x: number;
  y: number;
  size?: number;
  color?: number;
  align?: 'left' | 'center' | 'right';
  face?: 'display' | 'body';
};

export function label(
  parent: GameObject,
  { text, x, y, size = 14, color = INK, align = 'left', face = 'display' }: LabelOptions,
): TextObject {
  const centered = align === 'center';
  const heading = face === 'display';
  const object = parent.add(TextObject, {
    inputs: {
      x,
      y,
      text,
      style: {
        fontFamily: heading ? FONT : 'system-ui',
        fontSize: size,
        fontWeight: heading ? '600' : 'normal',
        letterSpacing: heading && size < 17 ? 1.15 : 0,
        fill: color,
        align,
        lineHeight: size * 1.37,
      },
    },
  });

  object.display.anchor.set(centered ? 0.5 : Number(align === 'right'), 0.5);

  return object;
}

export class Button extends ContainerObject {
  private readonly pointer = injectPointer();

  readonly width = input(320);
  readonly height = input(52);
  readonly caption = input.required<string>();
  readonly action = input.required<() => void>();
  readonly primary = input(false);

  override onInit(): void {
    this.display.cursor = 'pointer';
    const width = this.width.value;
    const height = this.height.value;

    this.display.hitArea = new Rectangle(-width / 2, -height / 2, width, height);
    this.display.interactiveChildren = false;
    this.add(GraphicsObject, {
      inputs: {
        draw: (g) => {
          const primary = this.primary.value;
          const hot = this.pointer.hovered.value || this.pointer.pressed.value;
          const primaryFill = hot ? 0xbaf7e8 : MINT;
          const secondaryFill = hot ? 0x244957 : PANEL;

          g.roundRect(-width / 2, -height / 2, width, height, 9)
            .fill(primary ? primaryFill : secondaryFill)
            .stroke({ color: primary ? primaryFill : LINE, width: 1.25 });
        },
      },
    });
    label(this, {
      text: this.caption,
      x: 0,
      y: 0,
      size: this.height.value < 48 ? 11 : 15,
      align: 'center',
      color: this.primary.value ? 0x091e24 : INK,
    });
    this.pointer.onTap(() => this.action.value());
  }
}
