import { untracked } from '@preact/signals-core';
import { Container } from 'pixi.js';

import { enableTweens } from '../animation/tween';
import { RenderRequest } from '../app/render-request';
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
  /** Attaches an initialized child owned by the parent game object. */
  // eslint-disable-next-line @typescript-eslint/method-signature-style
  addChild(child: GameObjectDisplay): unknown;
  /** Detaches a child before Pixora releases its display. */
  // eslint-disable-next-line @typescript-eslint/method-signature-style
  removeChild(child: GameObjectDisplay): unknown;
  /** Releases the display after its game object's teardown. */
  destroy: () => void;
};

type ObjectType<T extends GameObject> = new () => T;

/**
 * Owns a display object, its game object children, and a disposable scope.
 * Construct a subclass through a scene or a parent's `add()` so Pixora can track its lifetime.
 *
 * @example
 * ```ts
 * import { Container, GameObject, Scene } from 'pixora';
 *
 * class Marker extends GameObject<Container> {
 *   constructor() {
 *     super(new Container());
 *   }
 *
 *   override onUpdate(dt: number) {
 *     this.display.rotation += dt / 1000;
 *   }
 * }
 *
 * class Screen extends Scene {
 *   override onInit() {
 *     this.add(Marker);
 *   }
 * }
 * ```
 */
export abstract class GameObject<Display extends GameObjectDisplay = GameObjectDisplay> {
  readonly #ownedChildren = new Set<GameObject>();
  readonly #requestRender?: () => void;

  #injector?: Injector;
  #parent?: GameObject;
  #state: 'constructing' | 'initializing' | 'initialized' | 'destroyed' = 'constructing';

  /** The owned display. Pixora applies signal-bound properties during the frame's display write phase. */
  readonly display: Display;
  /** Owns this object's effects and other cleanup. */
  readonly scope: Scope;

  /**
   * Transfers ownership of the display object to Pixora.
   * @throws If called outside managed construction or after that construction already has an object.
   */
  protected constructor(display: Display) {
    const construction = getConstruction();

    if (construction.object) {
      throw new Error('Use add() to construct another Pixora game object.');
    }

    this.display = display;
    this.scope = construction.scope;
    enableTweens(this.scope);
    this.#injector = inject(ObjectInjector);
    this.#requestRender = inject(RenderRequest, { optional: true }) ?? undefined;
    construction.object = { instance: this, initialize: () => this.#initialize(), destroy: () => this.destroy() };
  }

  /** Returns the current children in display insertion order. */
  get children(): readonly GameObject[] {
    return [...this.#ownedChildren];
  }

  /**
   * Constructs and initializes a child, then attaches it to the parent's display tree.
   * Use from `onInit()` or later. The parent destroys the child when it is destroyed.
   *
   * @param type - A concrete, zero-argument game object constructor.
   * @param options - Input values or source signals. Required inputs must be supplied.
   * @throws If the parent is unavailable, creation fails, or the display trees are incompatible.
   */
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
        this.#requestRender?.();

        if (child.scope.disposed) {
          throw new Error('Pixora game object was disposed while being attached.');
        }

        return child;
      } catch (error) {
        return discardObject(child, error);
      }
    });
  }

  /**
   * Destroys children, runs teardown for an initialized object, disposes the scope,
   * then detaches and destroys the display. Safe to call again.
   * @throws Rethrows a cleanup failure or aggregates multiple failures after attempting every step.
   */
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
    this.#requestRender?.();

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

  /** Runs after this object's tweens on each active frame. The PixiJS ticker delta is in milliseconds. */
  onUpdate?(dt: number): void;

  /** Runs for an initialized object after child teardown and before this method's scope cleanup. */
  onDestroy?(): void;

  /** The display tree for game object children. Defaults to the owned display. */
  protected get childDisplay(): GameObjectDisplay {
    return this.display;
  }

  /** Releases the owned display. Override to release resources specific to its display tree. */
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

      // Resolve setup members and inputs before binding them. Hooks run before deferred effects.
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
