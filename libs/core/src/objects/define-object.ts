import type { ReadonlySignal } from '@preact/signals-core';
import type { Container } from 'pixi.js';

import { getConstruction } from './construction';
import type { boundProperties } from './display-bindings';
import type { GameObject } from './game-object';
import { type HookName, requireSynchronous } from './hook-dispatch';
import { isSignal } from './is-signal';
import { ContainerObject, type PixiObject } from './pixi-objects';

const reserved = {
  constructor: true,
  childDisplay: true,
  destroyDisplay: true,
  onInit: true,
  onUpdate: true,
  onDestroy: true,
  onPrepare: true,
  onEnter: true,
  onExit: true,
  onPause: true,
  onResume: true,
} as const satisfies Record<HookName | 'constructor' | 'childDisplay' | 'destroyDisplay', true>;

type ObjectType<T> = new () => T;
type SetupRecord<Members> = Members extends PromiseLike<unknown> | readonly unknown[] | ((...args: never[]) => unknown)
  ? never
  : Members;
type ReplacementKeys = (typeof boundProperties)[number];

type AllowedMembers<Base, Members> = {
  [Key in keyof Members]: Key extends keyof typeof reserved
    ? never
    : Key extends keyof Base
      ? Base extends PixiObject<Container>
        ? Key extends ReplacementKeys
          ? Base[Key] extends ReadonlySignal<infer Value>
            ? ReadonlySignal<Value>
            : never
          : never
        : never
      : Members[Key];
};

/** The base object's public API with the members supplied by setup. */
export type FunctionalObject<Base extends GameObject, Members extends object> = keyof Base & keyof Members extends never
  ? Base & Members
  : GameObject<Base['display']> & Omit<Base, keyof Members> & Members;

/** Defines a game object using a concrete, zero-argument base. */
export function defineObject<Base extends GameObject, Members extends object>(
  base: ObjectType<Base>,
  setup: (host: Base) => Members & SetupRecord<Members> & AllowedMembers<Base, Members>,
): ObjectType<FunctionalObject<Base, Members>>;

/** Defines a game object backed by a PixiJS Container. */
export function defineObject<Members extends object>(
  setup: (host: ContainerObject) => Members & SetupRecord<Members> & AllowedMembers<ContainerObject, Members>,
): ObjectType<FunctionalObject<ContainerObject, Members>>;

export function defineObject<Base extends GameObject>(
  baseOrSetup: ObjectType<Base> | ((host: ContainerObject) => object),
  setup?: (host: Base) => object,
): ObjectType<GameObject> {
  if (setup) {
    return defineFrom(baseOrSetup as ObjectType<Base>, setup);
  }

  return defineFrom(ContainerObject, baseOrSetup as (host: ContainerObject) => object);
}

function defineFrom<Base extends GameObject>(
  base: ObjectType<Base>,
  setup: (host: Base) => object,
): ObjectType<GameObject> {
  const Parent: ObjectType<GameObject> = base;
  const runSetup = setup as (host: GameObject) => object;

  return class FunctionalDefinition extends Parent {
    constructor() {
      if (new.target !== FunctionalDefinition) {
        throw new Error('Pixora functional definitions cannot be subclassed.');
      }

      super();
      installMembers(this, runSetup);
    }
  };
}

function installMembers(host: GameObject, setup: (host: GameObject) => object): void {
  const { inputs, replaceableInputs } = getConstruction();
  const inherited = new Set(inputs.keys());
  const members = setup(host);

  validateRecord(members);

  const namedInputs = new Set<unknown>();

  for (const key of Reflect.ownKeys(members)) {
    const descriptor = Object.getOwnPropertyDescriptor(members, key);

    if (!descriptor) {
      throw new Error('Pixora setup record changed while installing members.');
    }

    const value: unknown = Reflect.get(members, key);
    const permitted = replaceableInputs && Object.getOwnPropertyDescriptor(replaceableInputs, key);
    const existing = Object.getOwnPropertyDescriptor(host, key);
    const replacesInput = permitted && permitted.value === existing?.value && isSignal(value);

    if (Object.hasOwn(reserved, key) || (key in host && !replacesInput)) {
      throw new Error(`Pixora setup member "${String(key)}" collides with an existing or reserved member.`);
    }

    if (inputs.has(value)) {
      if (inherited.has(value)) {
        throw new Error('Inherited Pixora inputs must keep their original names.');
      }

      if (namedInputs.has(value)) {
        throw new Error('Each Pixora setup input must appear under exactly one returned key.');
      }

      namedInputs.add(value);
    }

    Object.defineProperty(host, key, {
      configurable: true,
      enumerable: descriptor.enumerable,
      writable: true,
      value,
    });
  }

  if (inputs.size !== inherited.size + namedInputs.size) {
    throw new Error('Each Pixora setup input must appear under exactly one returned key.');
  }
}

function validateRecord(members: object): void {
  requireSynchronous(members, 'Pixora object setup must be synchronous.');

  if (members === null || typeof members !== 'object') {
    throw new Error('Pixora object setup must return a record.');
  }

  const prototype: unknown = Object.getPrototypeOf(members);

  if (prototype !== null && prototype !== Object.prototype) {
    throw new Error('Pixora object setup must return a record.');
  }
}
