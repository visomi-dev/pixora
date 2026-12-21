import { type Injector, type Provider, ReflectiveInjector } from 'injection-js';

export { inject, InjectionToken, Injector, runInInjectionContext } from 'injection-js';
export type { Provider, Type } from 'injection-js';

/** Creates a provider injector that falls back to its parent for missing tokens. */
export function createInjector(providers: Provider[], parent?: Injector): Injector {
  return ReflectiveInjector.resolveAndCreate(providers, parent);
}
