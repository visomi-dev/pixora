import { snapshotTweens } from '../animation/tween';
import { throwCollectedErrors } from '../reactive/throw-collected-errors';

import { type HookScope, registeredHooks, runRegisteredUpdates } from './hook-dispatch';
import type { GameObject } from './game-object';

type Update = { object: GameObject; tweens: ReturnType<typeof snapshotTweens> };

function collectUpdates(object: GameObject, objects: Update[]): void {
  objects.push({ object, tweens: snapshotTweens(object.scope) });

  for (const child of object.children) {
    collectUpdates(child, objects);
  }
}

export function runObjectUpdates(roots: readonly GameObject[], dt: number, isClosing = () => false): void {
  const objects: Update[] = [];

  const errors: unknown[] = [];

  // Snapshot before any update can add children or start tweens for the next frame.
  for (const root of roots) {
    collectUpdates(root, objects);
  }

  for (const { object, tweens } of objects) {
    if (isClosing()) {
      break;
    }

    for (const tween of tweens) {
      if (isClosing()) {
        break;
      }

      tween.advance(dt);
    }

    if (object.scope.disposed || isClosing()) {
      continue;
    }

    try {
      const scope: HookScope = object.scope;
      const callbacks = scope[registeredHooks]?.onUpdate;

      if (callbacks) {
        runRegisteredUpdates(object, callbacks, dt);
      } else {
        object.onUpdate?.(dt);
      }
    } catch (error) {
      errors.push(error);
    }
  }

  throwCollectedErrors(errors, 'Pixora object updates failed.');
}
