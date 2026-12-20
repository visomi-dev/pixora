import type { ReadonlySignal } from '@preact/signals-core';

import { bindFrameWrite, type FrameWriteQueue } from '../reactive/frame-write-queue.js';
import type { Scope } from '../reactive/scope.js';

import { getConstruction } from './construction.js';
import { isSignal } from './is-signal.js';

const properties = ['x', 'y', 'rotation', 'scale', 'alpha', 'visible', 'tint'] as const;

type BindableProperties = Partial<Record<(typeof properties)[number], unknown>>;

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

  for (const property of properties) {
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
