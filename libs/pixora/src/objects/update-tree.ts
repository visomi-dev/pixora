import type { GameObject } from './game-object.js';

function collectUpdates(object: GameObject, objects: GameObject[]): void {
  objects.push(object);

  for (const child of object.children) {
    collectUpdates(child, objects);
  }
}

export function runObjectUpdates(root: GameObject, dt: number): void {
  const objects: GameObject[] = [];

  collectUpdates(root, objects);

  for (const object of objects) {
    if (!object.scope.disposed) {
      object.onUpdate?.(dt);
    }
  }
}
