import { InjectionToken, type Injector } from '../di/injector.js';
import type { FrameWriteQueue } from '../reactive/frame-write-queue.js';
import { getActiveScope, type Scope } from '../reactive/scope.js';

import type { GameObject } from './game-object.js';

export type InputDeclaration = {
  required: boolean;
  connect: (value: unknown) => void;
};

type Construction = {
  scope: Scope;
  inputs: Map<unknown, InputDeclaration>;
  bindings: ((queue: FrameWriteQueue) => void)[];
  object?: { instance: GameObject; initialize: () => void; destroy: () => void };
};

const constructions = new WeakMap<Scope, Construction>();

export const ObjectInjector = new InjectionToken<Injector>('Pixora tree injector');
export const ObjectWriteQueue = new InjectionToken<FrameWriteQueue>('Pixora frame write queue');

export function createConstruction(scope: Scope): Construction {
  return { scope, inputs: new Map(), bindings: [] };
}

export function construct<T>(construction: Construction, create: () => T): T {
  const { scope } = construction;

  constructions.set(scope, construction);

  try {
    return scope.run(create);
  } finally {
    constructions.delete(scope);
  }
}

export function getConstruction(): Construction {
  const scope = getActiveScope();
  const construction = scope && constructions.get(scope);

  if (!scope || scope.disposed || !construction) {
    throw new Error(
      'Pixora GameObject and input() require an active object construction. Use add() to create children.',
    );
  }

  return construction;
}
