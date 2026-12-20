import { type ReadonlySignal, Signal } from '@preact/signals-core';

export function isSignal(value: unknown): value is ReadonlySignal<unknown> {
  return typeof value === 'object' && value !== null && 'brand' in value && value.brand === Signal.prototype.brand;
}
