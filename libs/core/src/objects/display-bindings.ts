import type { ReadonlySignal } from '@preact/signals-core';

import { bindFrameWrite, type FrameWriteQueue } from '../reactive/frame-write-queue';
import type { Scope } from '../reactive/scope';

import { getConstruction } from './construction';
import { isSignal } from './is-signal';

export const boundProperties = ['x', 'y', 'rotation', 'scale', 'alpha', 'visible', 'tint'] as const;

type BindableProperties = Partial<Record<(typeof boundProperties)[number], unknown>>;

export function declareDisplayBinding<T extends object, Key extends keyof T>(
  source: ReadonlySignal<T[Key]>,
  target: T,
  property: Key,
): void {
  const { bindings, scope } = getConstruction();

  bindings.push((queue) => bindFrameWrite(scope, queue, source, target, property));
}

export function bindDisplayProperties(object: object, display: object, scope: Scope, queue: FrameWriteQueue): void {
  const fields = object as BindableProperties;
  const target = display as BindableProperties;

  for (const property of boundProperties) {
    const source = fields[property];

    if (!isSignal(source)) {
      continue;
    }

    if (!(property in display)) {
      throw new Error(`Cannot bind Pixora signal "${property}": the display object has no "${property}" property.`);
    }

    bindFrameWrite(scope, queue, source, target, property);
  }
}
