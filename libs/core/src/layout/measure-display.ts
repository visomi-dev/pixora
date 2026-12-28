import { type ReadonlySignal, signal } from '@preact/signals-core';
import { CanvasTextMetrics, type Container, Graphics, Sprite, Text, Texture, type TextStyle } from 'pixi.js';

import type { Scope } from '../reactive/scope';

import { createTextFit } from './fit-text';
import type { Measurement, Size } from './layout-adapter';
import { layoutBoxes } from './layout-box';
import type { LayoutRect } from './layout-types';

const absent = { x: 0, y: 0, width: 0, height: 0, ready: false } satisfies Measurement;

export const labelMinFontSizes = new WeakMap<Text, number | undefined>();

function fontReady(fonts: FontFaceSet | undefined, style: TextStyle, text: string): boolean {
  const family = Array.isArray(style.fontFamily) ? style.fontFamily.join(',') : style.fontFamily;

  return fonts?.check(`${style.fontStyle} ${style.fontWeight} ${style.fontSize}px ${family}`, text) ?? true;
}

export function createDisplayMeasurement(display: Container, scope: Scope, invalidate: () => void) {
  const box = layoutBoxes.get(display);
  const text = display instanceof Text ? display : undefined;
  const probe = text && new Text();
  let sourceStyle = text?.style;
  let appliedStyle: TextStyle | undefined;
  let layoutStyle: TextStyle | undefined;
  let measuredStyle: TextStyle | undefined;
  let fitText: ReturnType<typeof createTextFit> | undefined;
  let styleKey: string | undefined;
  let initialFontVersion: number | undefined;
  let observed: readonly unknown[] = [];
  let stopGraphics: (() => void) | undefined;
  let graphicsContext: Graphics['context'] | undefined;

  scope.onDestroy(() => {
    stopGraphics?.();

    if (text && text.style === appliedStyle && sourceStyle) {
      text.style = sourceStyle;
    }

    probe?.destroy();
    box?.apply();
  });

  function observe(fontVersion: number): void {
    const values: unknown[] = [display.pivot.x, display.pivot.y];

    if (text) {
      if (text.style !== appliedStyle) {
        sourceStyle = text.style;
      }

      values.push(
        text.text,
        sourceStyle?.styleKey,
        text.anchor.x,
        text.anchor.y,
        fontVersion,
        labelMinFontSizes.get(text),
      );
    } else if (display instanceof Sprite) {
      const { texture, anchor } = display;

      values.push(texture, texture.destroyed, texture.orig.width, texture.orig.height, anchor.x, anchor.y);
    } else if (display instanceof Graphics && display.context !== graphicsContext) {
      stopGraphics?.();
      graphicsContext = display.context;
      graphicsContext.on('update', invalidate);
      stopGraphics = () => graphicsContext?.off('update', invalidate);
      invalidate();
    }

    if (values.length === observed.length && values.every((value, i) => value === observed[i])) {
      return;
    }

    observed = values;
    invalidate();
  }

  function measure(size: Size, fonts: FontFaceSet | undefined, fontVersion: number): Measurement {
    const { pivot } = display;

    if (box) {
      return { ...box.size(), x: -pivot.x, y: -pivot.y };
    }

    if (text && probe && sourceStyle) {
      return measureText({ text, probe, style: sourceStyle }, size, fonts, fontVersion);
    }

    if (display instanceof Sprite) {
      const { anchor, texture } = display;
      const { width, height } = texture.orig;

      return texture === Texture.EMPTY || texture.destroyed || width <= 0 || height <= 0
        ? absent
        : { x: -anchor.x * width - pivot.x, y: -anchor.y * height - pivot.y, width, height };
    }

    const { x, y, width, height } = display.getLocalBounds();

    return { x: x - pivot.x, y: y - pivot.y, width, height };
  }

  function measureText(
    { text: displayText, probe: measuringText, style }: { text: Text; probe: Text; style: TextStyle },
    size: Size,
    fonts: FontFaceSet | undefined,
    fontVersion: number,
  ): Measurement {
    if (!fontReady(fonts, style, displayText.text)) {
      return absent;
    }

    initialFontVersion ??= fontVersion;
    const wrapWidth = labelMinFontSizes.has(displayText) || style.wordWrap ? size.width : undefined;
    const key = `${style.styleKey}:${wrapWidth}:${fontVersion}`;

    if (key !== styleKey) {
      layoutStyle = wrapWidth === undefined && initialFontVersion === fontVersion ? style : style.clone();

      if (wrapWidth !== undefined) {
        layoutStyle.wordWrap = true;
        layoutStyle.wordWrapWidth = Math.max(1, wrapWidth);
      }

      styleKey = key;
    }

    const minimum = labelMinFontSizes.get(displayText);
    const base = layoutStyle ?? style;

    measuredStyle = minimum === undefined ? base : (fitText ??= createTextFit())(displayText.text, base, minimum, size);

    if (minimum === undefined || measuringText.style !== measuredStyle) {
      measuringText.style = measuredStyle;
    }

    measuringText.text = displayText.text;
    measuringText.anchor.copyFrom(displayText.anchor);
    // Pixi measures these bounds in logical units, independently of the texture's pixel density.
    const { minX, minY, width, height } = measuringText.bounds;

    return { x: minX - displayText.pivot.x, y: minY - displayText.pivot.y, width, height };
  }

  return {
    observe,
    measure,
    apply(rect: LayoutRect, ready: boolean) {
      if (ready && text && measuredStyle) {
        appliedStyle = measuredStyle;
        text.style = measuredStyle;
      }

      box?.apply(rect);
    },
  };
}

export function watchFonts(
  fonts: FontFaceSet | undefined,
  scope: Scope,
  requestRender: () => void,
): ReadonlySignal<number> {
  const version = signal(0);

  function changed(): void {
    CanvasTextMetrics.clearMetrics();
    version.value = version.peek() + 1;
    requestRender();
  }

  for (const event of ['loading', 'loadingdone', 'loadingerror']) {
    fonts?.addEventListener(event, changed);
    scope.onDestroy(() => fonts?.removeEventListener(event, changed));
  }

  return version;
}
