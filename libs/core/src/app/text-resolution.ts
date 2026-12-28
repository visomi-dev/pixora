import type { ReadonlySignal } from '@preact/signals-core';
import type { Text } from 'pixi.js';

import { inject, InjectionToken } from '../di/injector';
import { effect } from '../reactive/effect';

import { RenderRequest } from './render-request';

export const TextResolution = new InjectionToken<ReadonlySignal<number | undefined>>('Pixora text resolution');
export const FontVersion = new InjectionToken<ReadonlySignal<number>>('Pixora font version');

export function bindTextResolution(text: Text): void {
  const resolution = inject(TextResolution, { optional: true });

  if (!resolution) {
    return;
  }

  const requestRender = inject(RenderRequest, { optional: true });

  effect(() => {
    const value = resolution.value;

    if (value === undefined || text.resolution === value) {
      return;
    }

    text.resolution = value;
    requestRender?.();
  });
}
