import { signal, type Signal } from '@preact/signals-core';
import { Container } from 'pixi.js';

import { AssetRegistry } from '../assets/asset-registry';
import { DestroyRef } from '../di/destroy-ref';
import { createInjector, type Injector, type Provider } from '../di/injector';
import { type createInputRuntime, createInputView, Input, InputView } from '../input/input-runtime';
import { createObject } from '../objects/game-object';
import { runNotification } from '../objects/hook-dispatch';
import { Scope } from '../reactive/scope';
import { throwCollectedErrors } from '../reactive/throw-collected-errors';

import { type Scene, ScenePaused, ScenePayload } from './scene';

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
  entered: boolean;
  paused: Signal<boolean>;
  input: ReturnType<typeof createInputView>;
  blockedDisplay?: Container;
};

export function createSceneEntry<Key extends string>(
  parent: Injector,
  definition: SceneDefinition,
  options: { key: Key; payload: unknown; modal: boolean },
  runtime: { input: ReturnType<typeof createInputRuntime>; createAssets: (scope: Scope) => AssetRegistry },
): SceneEntry<Key> {
  const services = new Scope();
  const input = createInputView(runtime.input, services);
  const paused = signal(false);

  try {
    const injector = createInjector(
      [
        { provide: AssetRegistry, useFactory: () => runtime.createAssets(services) },
        { provide: Input, useValue: input.input },
        ...definition.providers,
        { provide: InputView, useValue: input },
        { provide: ScenePaused, useValue: paused },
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
      entered: false,
      paused,
      input,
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

export function routeSceneInput(entry: SceneEntry<string>, root: Container, active: boolean): void {
  const display = entry.scene.display;

  entry.input.setActive(active);

  if (display.destroyed) {
    return;
  }

  if (!active && !entry.blockedDisplay) {
    const gate = new Container({ eventMode: 'none' });
    const index = root.getChildIndex(display);

    // Break Pixi's saved press and hover paths as well as blocking fresh hit tests.
    entry.blockedDisplay = gate;
    root.addChildAt(gate, index);
    gate.addChild(display);
  } else if (active && entry.blockedDisplay) {
    const gate = entry.blockedDisplay;
    const index = root.getChildIndex(gate);

    entry.blockedDisplay = undefined;
    root.addChildAt(display, index);
    gate.destroy();
  }
}

export function disposeScene(entry: SceneEntry<string>, entered: boolean): void {
  const errors: unknown[] = [];

  for (const dispose of [
    () => entry.input.setActive(false),
    () => entry.preparation.abort(),
    () => {
      if (entered) {
        runNotification(entry.scene, 'onExit');
      }
    },
    () => entry.scene.destroy(),
    () => entry.blockedDisplay?.destroy(),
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
