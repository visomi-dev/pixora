import { DestroyRef } from '../di/destroy-ref.js';
import { createInjector, type Injector, type Provider } from '../di/injector.js';
import { createObject } from '../objects/game-object.js';
import { Scope } from '../reactive/scope.js';
import { throwCollectedErrors } from '../reactive/throw-collected-errors.js';

import { type Scene, ScenePayload } from './scene.js';

export type SceneDefinition = {
  create: () => Scene<unknown>;
  providers: Provider[];
};

export type SceneEntry<Key extends string> = {
  key: Key;
  scene: Scene<unknown>;
  services: Scope;
  preparation: AbortController;
  modal: boolean;
  paused: boolean;
};

export function createSceneEntry<Key extends string>(
  parent: Injector,
  definition: SceneDefinition,
  options: { key: Key; payload: unknown; modal: boolean },
): SceneEntry<Key> {
  const services = new Scope();

  try {
    const injector = createInjector(
      [
        ...definition.providers,
        { provide: ScenePayload, useValue: options.payload },
        { provide: DestroyRef, useValue: services },
      ],
      parent,
    );
    const scene = createObject(definition.create, injector);

    return {
      key: options.key,
      scene,
      services,
      preparation: new AbortController(),
      modal: options.modal,
      paused: false,
    };
  } catch (error) {
    try {
      services.dispose();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Pixora scene construction and cleanup failed.', {
        cause: cleanupError,
      });
    }

    throw error;
  }
}

export function disposeScene(entry: SceneEntry<string>, entered: boolean): void {
  const errors: unknown[] = [];

  for (const dispose of [
    () => entry.preparation.abort(),
    () => {
      if (entered) {
        entry.scene.onExit?.();
      }
    },
    () => entry.scene.destroy(),
    () => entry.services.dispose(),
  ]) {
    try {
      dispose();
    } catch (error) {
      errors.push(error);
    }
  }

  throwCollectedErrors(errors, 'Pixora scene disposal failed.');
}
