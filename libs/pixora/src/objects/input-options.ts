import type { ReadonlySignal } from '@preact/signals-core';

import type { InputSignal } from './input.js';

type InputValue<T> = T extends ReadonlySignal<infer Value> ? Value | ReadonlySignal<Value> : never;

type RequiredInputs<T> = {
  [Key in keyof T as T[Key] extends InputSignal<unknown, true> ? Key : never]-?: InputValue<T[Key]>;
};

export type ObjectInputs<T> = RequiredInputs<T> & {
  [Key in keyof T as T[Key] extends InputSignal<unknown> ? Key : never]?: InputValue<T[Key]>;
};

export type InputOptions<T, Values extends ObjectInputs<T>> = keyof RequiredInputs<T> extends never
  ? [options?: { inputs?: Values & Record<Exclude<keyof Values, keyof ObjectInputs<T>>, never> }]
  : [options: { inputs: Values & Record<Exclude<keyof Values, keyof ObjectInputs<T>>, never> }];
