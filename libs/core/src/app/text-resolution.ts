import type { ReadonlySignal } from '@preact/signals-core';
import type { Text } from 'pixi.js';

import { inject, InjectionToken } from '../di/injector';
import { effect } from '../reactive/effect';

export const TextResolution = new InjectionToken<ReadonlySignal<number | undefined>>('Pixora text resolution');

export function bindTextResolution(text: Text): void {
  const resolution = inject(TextResolution, { optional: true });

  if (resolution) {
    effect(() => {
      const value = resolution.value;

      if (value !== undefined && text.resolution !== value) {
        text.resolution = value;
      }
    });
  }
}
