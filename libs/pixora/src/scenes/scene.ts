import { Container } from 'pixi.js';

import { inject, InjectionToken } from '../di/injector.js';
import { GameObject } from '../objects/game-object.js';

export const ScenePayload = new InjectionToken<unknown>('Pixora scene payload');

/** A game object with a PixiJS container that owns one screen or overlay. */
export class Scene<Payload = undefined> extends GameObject<Container> {
  /** The payload passed to goTo() or push(), available during construction. */
  readonly payload = inject(ScenePayload) as Payload;

  constructor() {
    super(new Container());
  }

  /** Prepares the initialized scene offstage. The signal aborts when the scene is disposed. */
  onPrepare?(signal: AbortSignal): void | Promise<void>;

  /** Runs when the prepared scene enters the stack. */
  onEnter?(): void;

  /** Runs after removal from the update stack and before destruction. */
  onExit?(): void;

  /** Runs when a modal overlay first blocks this scene's updates. */
  onPause?(): void;

  /** Runs when this scene can update again. */
  onResume?(): void;
}
