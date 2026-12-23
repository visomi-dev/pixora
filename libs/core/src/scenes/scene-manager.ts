import { batch, computed, type ReadonlySignal, signal } from '@preact/signals-core';
import type { Container } from 'pixi.js';

import { runFrameStep } from '../app/report-frame-error';
import { InjectionToken, type Injector, type Provider } from '../di/injector';
import { runNotification, runPreparation } from '../objects/hook-dispatch';
import { runObjectUpdates } from '../objects/update-tree';
import { throwCollectedErrors } from '../reactive/throw-collected-errors';

import { createSceneEntry, disposeScene, routeSceneInput, type SceneDefinition, type SceneEntry } from './scene-entry';
import { Scene } from './scene';

type SceneKey<Scenes> = Extract<keyof Scenes, string>;
type SceneClass<Payload> = new () => Scene<Payload>;
type SceneFactory<Payload> = () => Scene<Payload>;
type SceneSource<Payload> = SceneClass<Payload> | SceneFactory<Payload>;

type PushOptions = {
  /** Pauses updates below this overlay and routes input to the top scene. Defaults to false. */
  modal?: boolean;
};

type ChangeArgs<Scenes, Options extends unknown[]> = {
  [Key in SceneKey<Scenes>]: [Scenes[Key]] extends [undefined]
    ? [key: Key, payload?: undefined, ...options: Options]
    : [key: Key, payload: Scenes[Key], ...options: Options];
}[SceneKey<Scenes>];

type SceneRegistration = {
  /** Providers created separately for each entry of this scene. */
  providers?: readonly Provider[];
};

/**
 * Registers scenes and advances queued transitions in order at the start of a frame.
 * The current stack keeps running during offstage preparation. Requests resolve after
 * commit and reject on construction, preparation, or attachment failure, or app destruction.
 */
export type SceneManager<Scenes extends object = Record<string, unknown>> = {
  /** Scene keys in drawing order, from the base scene to the top overlay. */
  readonly stack: ReadonlySignal<readonly SceneKey<Scenes>[]>;

  /**
   * Registers a class or a synchronous factory that creates one fresh scene per entry.
   * Throws for a duplicate key or a destroyed app. Registration providers are scoped per entry.
   */
  register: <Key extends SceneKey<Scenes>, Payload extends NoInfer<Scenes[Key]>>(
    key: Key,
    source: SceneSource<Payload> &
      (unknown extends Scenes[Key] ? unknown : [Scenes[Key]] extends [Payload] ? unknown : never),
    options?: SceneRegistration,
  ) => void;

  /** Replaces the base scene and closes overlays from top to bottom. Rejects for an unregistered key. */
  goTo: (...args: ChangeArgs<Scenes, []>) => Promise<void>;

  /** Adds a non-modal overlay by default. Rejects if there is no base scene or the key is unregistered. */
  push: (...args: ChangeArgs<Scenes, [options?: PushOptions]>) => Promise<void>;

  /** Removes the top overlay, if present. An empty stack or a lone base scene is left in place. */
  pop: () => Promise<void>;
};

/** Injects the app's scene manager. Use inject<SceneManager<MyScenes>>(SceneManager) for typed keys and payloads. */
export const SceneManager = new InjectionToken<SceneManager>('Pixora scene manager');

type Request<Key extends string> =
  { kind: 'goTo' | 'push'; key: Key; payload: unknown; modal: boolean } | { kind: 'pop' };

type Pending<Key extends string> = {
  request: Request<Key>;
  resolve: () => void;
  reject: (error: unknown) => void;
  entry?: SceneEntry<Key>;
  result?: { ready: true } | { ready: false; error: unknown };
};

function isSceneClass(source: SceneSource<unknown>): source is SceneClass<unknown> {
  return source === Scene || source.prototype instanceof Scene;
}

export function createSceneManager<Scenes extends object>(
  root: Container,
  getInjector: () => Injector,
  isClosing: () => boolean,
  runtime: Parameters<typeof createSceneEntry>[3] & {
    setAppInputActive: (active: boolean) => void;
    requestRender: () => void;
  },
) {
  type Key = SceneKey<Scenes>;

  const registrations = new Map<Key, SceneDefinition>();
  const requests: Pending<Key>[] = [];
  const entries: SceneEntry<Key>[] = [];
  const keys = signal<readonly Key[]>(Object.freeze([]));
  let current: Pending<Key> | undefined;

  function enqueue(request: Request<Key>): Promise<void> {
    if (isClosing()) {
      return Promise.reject(new Error('Cannot change scenes after the Pixora app is destroyed.'));
    }

    return new Promise((resolve, reject) => {
      requests.push({ request, resolve, reject });
    });
  }

  const manager: SceneManager<Scenes> = {
    stack: computed(() => keys.value),
    register(key, source, options) {
      if (isClosing()) {
        throw new Error('Cannot register scenes after the Pixora app is destroyed.');
      }

      if (registrations.has(key)) {
        throw new Error(`Pixora scene "${key}" is already registered.`);
      }

      const create = isSceneClass(source) ? () => new source() : source;

      registrations.set(key, { create, providers: [...(options?.providers ?? [])] });
    },
    goTo: (...[key, payload]) => enqueue({ kind: 'goTo', key, payload, modal: false }),
    push: (...[key, payload, options]) => enqueue({ kind: 'push', key, payload, modal: options?.modal ?? false }),
    pop: () => enqueue({ kind: 'pop' }),
  };

  function prepare(job: Pending<Key>): void {
    const { request } = job;

    try {
      if (request.kind === 'pop') {
        job.result = { ready: true };

        return;
      }

      if (request.kind === 'push' && entries.length === 0) {
        throw new Error('A Pixora overlay requires a base scene.');
      }

      const definition = registrations.get(request.key);

      if (!definition) {
        throw new Error(`Pixora scene "${request.key}" is not registered.`);
      }

      const entry = createSceneEntry(getInjector(), definition, request, runtime);

      job.entry = entry;

      if (isClosing()) {
        return;
      }

      const preparation = runPreparation(entry.scene, entry.preparation.signal);

      if (preparation) {
        void preparation.then(
          () => {
            job.result = { ready: true };
          },
          (error: unknown) => {
            job.result = { ready: false, error };
          },
        );
      } else {
        job.result = { ready: true };
      }
    } catch (error) {
      job.result = { ready: false, error };
    }
  }

  function removeTop(): void {
    const entry = entries.pop();

    if (entry) {
      disposeScene(entry, true);
    }
  }

  function publishStack(): void {
    keys.value = Object.freeze(entries.map(({ key }) => key));
  }

  function refreshPauseState(): void {
    let blocked = false;

    for (const entry of [...entries].reverse()) {
      if (entry.paused !== blocked) {
        entry.paused = blocked;
        runFrameStep(() => runNotification(entry.scene, blocked ? 'onPause' : 'onResume'));
      }

      blocked ||= entry.modal;
    }
  }

  function commit(job: Pending<Key>): void {
    const { entry, request } = job;

    if (entry) {
      // Attachment can run Pixi display listeners. Keep the old stack intact if it fails.
      root.addChild(entry.scene.display);
      runtime.requestRender();
    }

    if (request.kind === 'goTo') {
      while (entries.length > 0) {
        runFrameStep(removeTop);
      }
    } else if (request.kind === 'pop') {
      if (entries.length <= 1) {
        return;
      }

      runFrameStep(removeTop);
      runtime.requestRender();
    }

    if (entry) {
      entries.push(entry);
      job.entry = undefined;
    }

    const modal = entries.some((currentEntry) => currentEntry.modal);
    const top = entries.at(-1);

    runFrameStep(() =>
      batch(() => {
        runtime.setAppInputActive(!modal);

        for (const currentEntry of entries) {
          runFrameStep(() => routeSceneInput(currentEntry, root, !modal || currentEntry === top));
        }
      }),
    );

    runFrameStep(publishStack);
    refreshPauseState();

    if (!entry) {
      return;
    }

    runFrameStep(() => runNotification(entry.scene, 'onEnter'));
    entry.entered = true;
  }

  function failTransition(job: Pending<Key>, error: unknown): void {
    const { entry } = job;

    job.entry = undefined;

    try {
      if (entry) {
        disposeScene(entry, false);
      }

      job.reject(error);
    } catch (cleanupError) {
      job.reject(new AggregateError([error, cleanupError], 'Pixora scene transition and cleanup failed.'));
    }
  }

  function advance(): void {
    if (!current) {
      current = requests.shift();

      if (current) {
        prepare(current);
      }
    }

    const job = current;

    if (!job?.result || isClosing()) {
      return;
    }

    try {
      if (!job.result.ready) {
        throw job.result.error;
      }

      commit(job);

      if (isClosing()) {
        return;
      }

      job.resolve();
    } catch (error) {
      failTransition(job, error);
    }

    current = undefined;
  }

  function update(dt: number): void {
    runObjectUpdates(
      entries.filter((entry) => !entry.paused).map(({ scene }) => scene),
      dt,
      isClosing,
      runtime.requestRender,
    );
  }

  function destroy(): void {
    const error = new Error('Pixora app was destroyed during a scene transition.');
    const errors: unknown[] = [];
    const entry = current?.entry;

    current?.reject(error);

    if (current) {
      current.entry = undefined;
      current = undefined;
    }

    for (const job of requests.splice(0)) {
      job.reject(error);
    }

    registrations.clear();

    for (const dispose of [
      () => {
        if (entry) {
          disposeScene(entry, false);
        }
      },
      ...entries.map(() => removeTop),
      publishStack,
    ]) {
      try {
        dispose();
      } catch (failure) {
        errors.push(failure);
      }
    }

    throwCollectedErrors(errors, 'Pixora scenes failed to close.');
  }

  function buttonScenes() {
    const modal = [...entries].reverse().find((entry) => entry.modal);
    const candidates = modal ? [modal] : entries;

    return {
      modal: Boolean(modal),
      displays: candidates.filter((entry) => entry.entered).map((entry) => entry.scene.display),
    };
  }

  return { manager, advance, update, destroy, buttonScenes };
}
