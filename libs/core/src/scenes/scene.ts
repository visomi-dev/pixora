import type { ReadonlySignal } from '@preact/signals-core';
import { Container } from 'pixi.js';

import { inject, InjectionToken } from '../di/injector';
import { GameObject } from '../objects/game-object';

export const ScenePayload = new InjectionToken<unknown>('Pixora scene payload');
export const ScenePaused = new InjectionToken<ReadonlySignal<boolean>>('Pixora scene pause state');

/** A game object with a PixiJS container that owns one screen or overlay. */
export class Scene<Payload = undefined> extends GameObject<Container> {
  /** The payload passed to goTo() or push(), available during construction. */
  readonly payload = inject(ScenePayload) as Payload;

  /** Creates the owned container. The scene manager supplies the construction context and payload. */
  constructor() {
    super(new Container());
  }

  /** Prepares the initialized scene offstage. The manager awaits the result and aborts the signal on disposal. */
  onPrepare?(signal: AbortSignal): void | Promise<void>;

  /** Runs when the prepared scene enters the stack. */
  onEnter?(): void;

  /** Runs after removal from the update stack and before destruction. Preparation has already been aborted. */
  onExit?(): void;

  /** Runs when a modal overlay first blocks this scene's updates. */
  onPause?(): void;

  /** Runs when this scene can update again. */
  onResume?(): void;
}
