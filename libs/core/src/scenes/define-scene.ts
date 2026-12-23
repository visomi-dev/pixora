import { getConstruction } from '../objects/construction';
import { requireSynchronous } from '../objects/hook-dispatch';

import { Scene } from './scene';

/**
 * Defines a scene whose setup runs during construction with access to its payload.
 * Register the returned class with the scene manager.
 * @param setup - A synchronous callback that returns undefined and registers hooks or captures state.
 * @throws On construction if setup returns a value, declares an object input, or runs on a subclass.
 *
 * @example
 * ```ts
 * import { defineScene, onEnter } from 'pixora';
 *
 * const Title = defineScene<{ title: string }>((host) => {
 *   onEnter(() => console.log(host.payload.title));
 * });
 * ```
 */
export function defineScene<Payload = undefined>(setup: (host: Scene<Payload>) => undefined): new () => Scene<Payload> {
  return class FunctionalScene extends Scene<Payload> {
    constructor() {
      if (new.target !== FunctionalScene) {
        throw new Error('Pixora functional definitions cannot be subclassed.');
      }

      super();
      const result: unknown = setup(this);

      requireSynchronous(result, 'Pixora scene setup must be synchronous.');

      if (result !== undefined) {
        throw new Error('Pixora scene setup must return undefined.');
      }

      if (getConstruction().inputs.size > 0) {
        throw new Error(
          'Pixora scene setup receives data through the payload. Inputs require a returned object member.',
        );
      }
    }
  };
}
