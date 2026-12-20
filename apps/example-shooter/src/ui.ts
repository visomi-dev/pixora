import type { TextStyleOptions } from 'pixi.js';
import {
  Button,
  type GameObject,
  Label,
  type LayoutItem,
  type LayoutItemOptions,
  type LayoutRoot,
  type ReadonlySignal,
} from 'pixora';

import { FONT } from './settings';

export const INK = 0xe9faf7;
export const MINT = 0x88ead2;
export const MUTED = 0xa9c8cb;
export const AMBER = 0xffc97e;
export const PANEL = 0x102635;
export const LINE = 0x3a6270;

type TextAppearance = {
  size?: number;
  color?: number;
  align?: 'left' | 'center' | 'right';
  face?: 'display' | 'body';
  stroke?: TextStyleOptions['stroke'];
};

export function textStyle({
  size = 14,
  color = INK,
  align = 'left',
  face = 'display',
  stroke,
}: TextAppearance = {}): TextStyleOptions {
  const heading = face === 'display';

  return {
    fontFamily: heading ? FONT : 'system-ui',
    fontSize: size,
    fontWeight: heading ? '600' : 'normal',
    letterSpacing: heading && size < 17 ? 1.15 : 0,
    fill: color,
    align,
    lineHeight: size * 1.37,
    stroke,
  };
}

export function addLabel(
  parent: GameObject,
  layout: LayoutRoot | LayoutItem,
  { text, ...appearance }: TextAppearance & { text: string | ReadonlySignal<string> },
  slot?: LayoutItemOptions,
): void {
  layout.add(parent.add(Label, { inputs: { text, style: textStyle(appearance) } }), slot);
}

export function addButton(
  parent: GameObject,
  layout: LayoutRoot | LayoutItem,
  options: { label: string; onTap: () => void; primary?: boolean; width?: number; height?: number },
  slot?: LayoutItemOptions,
): void {
  const { label, onTap, primary, width = 320, height = 52 } = options;

  layout.add(
    parent.add(Button, {
      inputs: {
        label,
        onTap,
        width,
        height,
        radius: 9,
        fill: primary ? MINT : PANEL,
        hoverFill: primary ? 0xbaf7e8 : 0x244957,
        pressedFill: primary ? 0x69ceb8 : 0x183b4b,
        stroke: { color: primary ? MINT : LINE, width: 1.25 },
        textStyle: textStyle({ size: height < 48 ? 11 : 15, color: primary ? 0x091e24 : INK }),
      },
    }),
    slot,
  );
}
