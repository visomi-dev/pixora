import { CanvasTextMetrics, type TextStyle } from 'pixi.js';

import type { Size } from './layout-adapter';

const precision = 0.5;

export function validateMinFontSize(value: number | undefined): number | undefined {
  if (value !== undefined && (!Number.isFinite(value) || value <= 0)) {
    throw new Error(`Invalid Pixora minFontSize: ${value}. Expected a positive, finite font size.`);
  }

  return value;
}

export function createTextFit(singleLine = false) {
  let previous: readonly unknown[] = [];
  let fitted: TextStyle;

  return (text: string, style: TextStyle, minimum: number, { width, height }: Size): TextStyle => {
    const key = [text, style.styleKey, minimum, width, height];

    if (key.every((value, index) => value === previous[index])) {
      return fitted;
    }

    fitted = fit(text, style, minimum, { width, height }, singleLine);
    previous = key;

    return fitted;
  };
}

function fit(text: string, source: TextStyle, minimum: number, { width, height }: Size, singleLine: boolean) {
  const style = singleLine && source.wordWrap ? source.clone() : source;

  if (style !== source) {
    style.wordWrap = false;
  }

  const maximum = style.fontSize;

  if (minimum >= maximum || (width === undefined && height === undefined)) {
    return style;
  }

  function fits(candidate: TextStyle): boolean {
    const bounds = CanvasTextMetrics.measureText(text, candidate);

    return (width === undefined || bounds.width <= width) && (height === undefined || bounds.height <= height);
  }

  if (fits(style)) {
    return style;
  }

  const candidate = style === source ? style.clone() : style;
  const { lineHeight, letterSpacing, leading } = source;

  function resize(size: number): void {
    const ratio = size / maximum;

    candidate.fontSize = size;
    candidate.lineHeight = lineHeight * ratio;
    candidate.letterSpacing = letterSpacing * ratio;
    candidate.leading = leading * ratio;
  }

  resize(minimum);

  if (!fits(candidate)) {
    return candidate;
  }

  let low = minimum;
  let high = maximum;

  // Check half-unit steps above the minimum, with a cap even for unusually large style sizes.
  for (let step = 0; step < 32 && high - low > precision; step++) {
    const middle = low + Math.max(1, Math.floor((high - low) / (2 * precision))) * precision;

    if (middle <= low || middle >= high) {
      break;
    }

    resize(middle);

    if (fits(candidate)) {
      low = middle;
    } else {
      high = middle;
    }
  }

  resize(low);

  return candidate;
}
