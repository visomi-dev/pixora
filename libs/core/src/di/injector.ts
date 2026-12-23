import { type Injector, type Provider, ReflectiveInjector } from 'injection-js';

export {
  /** Resolves a token from the active injector. Throws without a context or if a required token is missing. */
  inject,
  /** A unique provider key. Tokens with the same descriptive name are still distinct. */
  InjectionToken,
  /** Resolves services by token, falling back to the parent injector for missing providers. */
  Injector,
  /** Uses an injector for a synchronous callback and restores the previous context even if the callback throws. */
  runInInjectionContext,
} from 'injection-js';
export type {
  /** A class or provider configuration used to register a service in an injector. */
  Provider,
  /** A constructor that can serve as a provider token. */
  Type,
} from 'injection-js';

/**
 * Creates a provider injector that falls back to its parent for missing tokens.
 *
 * @param providers - Class, value, alias, or factory providers resolved by injection-js.
 * @param parent - Optional fallback injector.
 * @throws If injection-js cannot normalize a provider definition.
 *
 * @example
 * ```ts
 * import { createInjector, inject, InjectionToken, runInInjectionContext } from 'pixora';
 *
 * const Difficulty = new InjectionToken<number>('difficulty');
 * const injector = createInjector([{ provide: Difficulty, useValue: 3 }]);
 * const difficulty = runInInjectionContext(injector, () => inject(Difficulty));
 * ```
 */
export function createInjector(providers: Provider[], parent?: Injector): Injector {
  return ReflectiveInjector.resolveAndCreate(providers, parent);
}
