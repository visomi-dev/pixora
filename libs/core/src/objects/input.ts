import { computed, type ReadonlySignal, signal } from '@preact/signals-core';

import { getConstruction, type InputDeclaration } from './construction';
import { isSignal } from './is-signal';

const inputMarker = Symbol('Pixora input');

/** A read-only Preact signal declared as a game object input. */
export type InputSignal<T, Required extends boolean = false> = ReadonlySignal<T> & {
  /** Carries whether add() requires this field in its inputs. */
  readonly [inputMarker]: Required;
};

function createInput<T, Required extends boolean>(required: Required, fallback: () => T): InputSignal<T, Required> {
  const { scope, inputs } = getConstruction();
  const read = signal(fallback);
  const declaration = Object.assign(
    computed(() => read.value()),
    { [inputMarker]: required },
  );

  const connect = (value: unknown) => {
    // The creator's input type is checked by add(). Input value types are erased at runtime.
    if (!isSignal(value)) {
      read.value = () => value as T;

      return;
    }

    let lastRead = fallback;

    scope.onDestroy(() => {
      // Drop the source even if an external observer is still reading this input.
      read.value = lastRead;
    });
    read.value = () => {
      const current = value.value as T;

      lastRead = () => current;

      return current;
    };
  };

  inputs.set(declaration, { required, connect });

  return declaration;
}

function optionalInput<T>(defaultValue: T): InputSignal<T> {
  return createInput(false, () => defaultValue);
}

function requiredInput<T>(): InputSignal<T, true> {
  return createInput<T, true>(true, () => {
    throw new Error('Cannot read a required Pixora input before inputs are connected. Read it in onInit or later.');
  });
}

/**
 * Declares a read-only input in a game object constructor or field.
 * The default is used when the creator omits the input.
 * Call `input.required<T>()` to require a value or a source signal. Reading a
 * required input before connection throws. Both forms throw outside construction.
 * A connected input follows its source until the object is disposed.
 *
 * @example
 * ```ts
 * import { defineObject, input, Scene } from 'pixora';
 *
 * const Actor = defineObject(() => ({
 *   name: input.required<string>(),
 *   speed: input(2),
 * }));
 *
 * class Screen extends Scene {
 *   override onInit() {
 *     this.add(Actor, { inputs: { name: 'Scout' } });
 *   }
 * }
 * ```
 */
export const input = Object.assign(optionalInput, { required: requiredInput });

export function connectInputs(object: object, declarations: Map<unknown, InputDeclaration>, values: object): void {
  if (values === null || typeof values !== 'object') {
    throw new Error('Pixora inputs must be supplied as an object.');
  }

  const fields = new Map<PropertyKey, InputDeclaration>();

  for (const key of Reflect.ownKeys(object)) {
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    const declaration = declarations.get(descriptor?.value);

    if (declaration) {
      fields.set(key, declaration);
    }
  }

  for (const key of Reflect.ownKeys(values)) {
    if (!fields.has(key)) {
      throw new Error(`Unknown Pixora input "${String(key)}".`);
    }
  }

  for (const [key, declaration] of fields) {
    if (Object.hasOwn(values, key)) {
      declaration.connect(Reflect.get(values, key));
    } else if (declaration.required) {
      throw new Error(`Missing required Pixora input "${String(key)}".`);
    }
  }
}
