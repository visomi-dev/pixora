import { untracked } from '@preact/signals-core';
import { Container } from 'pixi.js';

import { enableTweens } from '../animation/tween';
import { DestroyRef } from '../di/destroy-ref';
import { createInjector, inject, type Injector, runInInjectionContext } from '../di/injector';
import { deferEffects } from '../reactive/effect';
import type { FrameWriteQueue } from '../reactive/frame-write-queue';
import { Scope, withoutActiveScope } from '../reactive/scope';
import { throwCollectedErrors } from '../reactive/throw-collected-errors';

import { construct, createConstruction, getConstruction, ObjectInjector, ObjectWriteQueue } from './construction';
import { bindDisplayProperties } from './display-bindings';
import { clearRegisteredHooks, runNotification } from './hook-dispatch';
import { connectInputs } from './input';
import type { InputOptions, ObjectInputs } from './input-options';

/** Minimal display tree operations used by a game object. */
export type GameObjectDisplay = {
  // Pixi display types accept children of their own concrete type.
  // eslint-disable-next-line @typescript-eslint/method-signature-style
  addChild(child: GameObjectDisplay): unknown;
  // eslint-disable-next-line @typescript-eslint/method-signature-style
  removeChild(child: GameObjectDisplay): unknown;
  destroy: () => void;
};

type ObjectType<T extends GameObject> = new () => T;

/** Owns a display object, its game object children, and a disposable scope. */
export abstract class GameObject<Display extends GameObjectDisplay = GameObjectDisplay> {
  readonly #ownedChildren = new Set<GameObject>();

  #injector?: Injector;
  #parent?: GameObject;
  #state: 'constructing' | 'initializing' | 'initialized' | 'destroyed' = 'constructing';

  /** The display object owned by this game object. */
  readonly display: Display;
  /** Owns this object's effects and other cleanup. */
  readonly scope: Scope;

  /** Transfers ownership of the display object to Pixora. */
  protected constructor(display: Display) {
    const construction = getConstruction();

    if (construction.object) {
      throw new Error('Use add() to construct another Pixora game object.');
    }

    this.display = display;
    this.scope = construction.scope;
    enableTweens(this.scope);
    this.#injector = inject(ObjectInjector);
    construction.object = { instance: this, initialize: () => this.#initialize(), destroy: () => this.destroy() };
  }

  /** Returns the current children in display insertion order. */
  get children(): readonly GameObject[] {
    return [...this.#ownedChildren];
  }

  /** Constructs and initializes a child, then appends it to this object. */
  add<T extends GameObject, Values extends ObjectInputs<NoInfer<T>> = ObjectInputs<NoInfer<T>>>(
    type: ObjectType<T>,
    ...[options]: InputOptions<NoInfer<T>, Values>
  ): T {
    return untracked(() => {
      const injector = this.#getLiveInjector();
      const child = createObject(() => new type(), injector, options?.inputs);

      try {
        this.#getLiveInjector();
        const childDisplay = this.childDisplay;
        const isPixiTree = childDisplay instanceof Container;

        if (isPixiTree !== child.display instanceof Container) {
          throw new Error('Pixora children must use the same display tree as their parent.');
        }

        child.#parent = this;
        this.#ownedChildren.add(child);
        childDisplay.addChild(child.display);

        if (child.scope.disposed) {
          throw new Error('Pixora game object was disposed while being attached.');
        }

        return child;
      } catch (error) {
        return discardObject(child, error);
      }
    });
  }

  /** Disposes children, runs the destroy hook, disposes the scope, and destroys the display. */
  destroy(): void {
    if (this.#state === 'destroyed') {
      return;
    }

    const initialized = this.#state === 'initialized';
    const errors: unknown[] = [];
    const parent = this.#parent;

    this.#state = 'destroyed';
    this.#parent = undefined;
    this.#injector = undefined;

    if (parent) {
      parent.#ownedChildren.delete(this);
    }

    const attempt = (cleanup: () => void) => {
      try {
        cleanup();
      } catch (error) {
        errors.push(error);
      }
    };

    for (const child of this.#ownedChildren) {
      attempt(() => child.destroy());
    }

    if (initialized) {
      attempt(() => runNotification(this, 'onDestroy'));
    }

    attempt(() => clearRegisteredHooks(this.scope));
    attempt(() => this.scope.dispose());
    attempt(() => parent?.childDisplay.removeChild(this.display));
    attempt(() => this.destroyDisplay());

    throwCollectedErrors(errors, 'Pixora game object destruction failed.');
  }

  /** Runs after inputs are connected and before the object's declared effects start. */
  onInit?(): void;

  /** Runs on each active frame with the PixiJS ticker delta in milliseconds. */
  onUpdate?(dt: number): void;

  /** Runs once after the children are destroyed and before this object's scope is disposed. */
  onDestroy?(): void;

  /** The display tree that hosts this object's game object children. */
  protected get childDisplay(): GameObjectDisplay {
    return this.display;
  }

  /** Releases the owned display and any display-specific resources. */
  protected destroyDisplay(): void {
    this.display.destroy();
  }

  #getLiveInjector(): Injector {
    if (!this.#injector || this.scope.disposed || this.#state === 'constructing') {
      throw new Error('Pixora children can only be added in onInit or while the parent is live.');
    }

    return this.#injector;
  }

  #initialize(): void {
    if (this.scope.disposed) {
      throw new Error('Pixora game object was disposed before onInit.');
    }

    this.#state = 'initializing';
    runNotification(this, 'onInit');

    if (this.#state === 'initializing') {
      this.#state = 'initialized';
    }
  }
}

function discardObject(object: { destroy: () => void }, error: unknown): never {
  try {
    object.destroy();
  } catch (cleanupError) {
    throw new AggregateError([error, cleanupError], 'Pixora failed to create a game object and clean it up.', {
      cause: cleanupError,
    });
  }

  throw error;
}

export function createObject<T extends GameObject>(factory: () => T, injector: Injector, values: object = {}): T {
  const scope = new Scope();
  const construction = createConstruction(scope);

  const initializeObject = () => {
    try {
      const objectInjector = createInjector(
        [
          { provide: DestroyRef, useValue: { onDestroy: scope.onDestroy.bind(scope) } },
          { provide: ObjectInjector, useValue: injector },
        ],
        injector,
      );
      const create = () => construct(construction, factory);
      const { value: object, startEffects } = deferEffects(scope, () => runInInjectionContext(objectInjector, create));

      if (construction.object?.instance !== object) {
        throw new Error('A Pixora constructor must return the game object that owns the display.');
      }

      const queue = injector.get<FrameWriteQueue>(ObjectWriteQueue);

      connectInputs(object, construction.inputs, values);
      bindDisplayProperties(object, object.display, scope, queue);

      for (const attach of construction.bindings) {
        attach(queue);
      }

      construction.object.initialize();
      startEffects();

      if (scope.disposed) {
        throw new Error('Pixora game object was disposed during initialization.');
      }

      return object;
    } catch (error) {
      return discardObject(construction.object ?? { destroy: () => scope.dispose() }, error);
    }
  };

  return untracked(() => withoutActiveScope(initializeObject));
}

export function createRootObject<
  T extends GameObject,
  Values extends ObjectInputs<NoInfer<T>> = ObjectInputs<NoInfer<T>>,
>(
  type: ObjectType<T>,
  runtime: { injector: Injector; queue: FrameWriteQueue },
  ...[options]: InputOptions<NoInfer<T>, Values>
): T {
  const injector = createInjector([{ provide: ObjectWriteQueue, useValue: runtime.queue }], runtime.injector);

  return createObject(() => new type(), injector, options?.inputs);
}
