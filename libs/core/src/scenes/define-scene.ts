import { getConstruction } from '../objects/construction';
import { requireSynchronous } from '../objects/hook-dispatch';

import { Scene } from './scene';

/** Defines a scene that reads its typed payload and captures state during synchronous setup. */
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
