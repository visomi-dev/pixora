import type { ReadonlySignal } from '@preact/signals-core';

import type { InputSignal } from './input';

type InputValue<T> = T extends ReadonlySignal<infer Value> ? Value | ReadonlySignal<Value> : never;

type RequiredInputs<T> = {
  [Key in keyof T as T[Key] extends InputSignal<unknown, true> ? Key : never]-?: InputValue<T[Key]>;
};

export type ObjectInputs<T> = RequiredInputs<T> & {
  [Key in keyof T as T[Key] extends InputSignal<unknown> ? Key : never]?: InputValue<T[Key]>;
};

export type InputOptions<T, Values extends ObjectInputs<T>> = keyof RequiredInputs<T> extends never
  ? [
      options?: {
        /** Supplies fixed values or source signals. Omitted inputs use their defaults. */
        inputs?: Values & Record<Exclude<keyof Values, keyof ObjectInputs<T>>, never>;
      },
    ]
  : [
      options: {
        /** Supplies the required inputs and any optional overrides. */
        inputs: Values & Record<Exclude<keyof Values, keyof ObjectInputs<T>>, never>;
      },
    ];
