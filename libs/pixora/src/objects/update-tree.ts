import { throwCollectedErrors } from '../reactive/throw-collected-errors.js';

import type { GameObject } from './game-object.js';

function collectUpdates(object: GameObject, objects: GameObject[]): void {
  objects.push(object);

  for (const child of object.children) {
    collectUpdates(child, objects);
  }
}

export function runObjectUpdates(roots: readonly GameObject[], dt: number, isClosing = () => false): void {
  const objects: GameObject[] = [];

  const errors: unknown[] = [];

  for (const root of roots) {
    collectUpdates(root, objects);
  }

  for (const object of objects) {
    if (isClosing()) {
      break;
    }

    if (!object.scope.disposed) {
      try {
        object.onUpdate?.(dt);
      } catch (error) {
        errors.push(error);
      }
    }
  }

  throwCollectedErrors(errors, 'Pixora object updates failed.');
}
