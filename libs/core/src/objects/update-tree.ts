import { snapshotTweens } from '../animation/tween';
import { throwCollectedErrors } from '../reactive/throw-collected-errors';

import { runUpdate } from './hook-dispatch';
import type { GameObject } from './game-object';

type Update = { object: GameObject; tweens: ReturnType<typeof snapshotTweens> };

function collectUpdates(object: GameObject, objects: Update[]): void {
  objects.push({ object, tweens: snapshotTweens(object.scope) });

  for (const child of object.children) {
    collectUpdates(child, objects);
  }
}

export function runObjectUpdates(
  roots: readonly GameObject[],
  dt: number,
  isClosing = () => false,
  requestRender: () => void = () => undefined,
): void {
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

    if (tweens.length && !object.scope.disposed) {
      requestRender();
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
      runUpdate(object, dt, requestRender);
    } catch (error) {
      errors.push(error);
    }
  }

  throwCollectedErrors(errors, 'Pixora object updates failed.');
}
