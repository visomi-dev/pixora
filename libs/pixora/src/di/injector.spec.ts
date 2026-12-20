import { expect, test, vi } from 'vitest';

import {
  createInjector,
  DestroyRef,
  inject,
  InjectionToken,
  Injector,
  type Provider,
  runInInjectionContext,
  Scope,
  type Type,
} from '../index.js';

test('injects classes and factory dependencies across a provider hierarchy', () => {
  const label = new InjectionToken<string>('label');
  const other = new InjectionToken<number>('other');
  const formatted = new InjectionToken<string>('formatted');

  class Service {
    readonly label = inject(label);
    readonly injector = inject(Injector);
  }

  const serviceType: Type<Service> = Service;
  const providers: Provider[] = [{ provide: label, useValue: 'app' }, { provide: other, useValue: 5 }, serviceType];
  const app = createInjector(providers);
  const scene = createInjector(
    [
      { provide: label, useValue: 'scene' },
      { provide: formatted, deps: [label, other], useFactory: (name: string, n: number) => name.repeat(n) },
    ],
    app,
  );

  expect(runInInjectionContext(scene, () => inject(Service))).toMatchObject({ label: 'app', injector: app });
  expect(runInInjectionContext(scene, () => inject(formatted))).toBe('scenescenescenescenescene');
});

test('restores the injection context after failure and does not carry it across await', async () => {
  const app = createInjector([]);
  const scene = createInjector([], app);
  const failure = new Error('failed');

  const asynchronous = runInInjectionContext(app, async () => {
    expect(() =>
      runInInjectionContext(scene, () => {
        expect(inject(Injector)).toBe(scene);

        throw failure;
      }),
    ).toThrow(failure);
    expect(inject(Injector)).toBe(app);

    await Promise.resolve();

    expect(() => inject(Injector)).toThrow(/injection context/);
  });

  expect(() => inject(Injector)).toThrow(/injection context/);

  await asynchronous;
});

test('a service can register cleanup with its injector scope', () => {
  const cleanup = vi.fn();
  const scope = new Scope();

  class Service {
    constructor() {
      inject(DestroyRef).onDestroy(cleanup);
    }
  }

  const injector = createInjector([Service, { provide: DestroyRef, useValue: scope }]);

  injector.get(Service);
  scope.dispose();
  expect(cleanup).toHaveBeenCalledTimes(1);
});
