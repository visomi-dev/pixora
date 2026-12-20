# ADR 0007 · Dependency injection

## Status

Proposed

Direction decided by Michael: Angular-style signal inputs and injection-js.

## Context

Game objects need app services and services that live for one scene. The legacy library used `create-service-registry` for [service lookup](../legacy/specs/services.md).

## Decision

Use injection-js 2.6.1. Follow the wrapper in `visomi-stack` at `libs/backend/shared/src/lib/injection.ts`. Implement `createInjector(providers, parent)` with `ReflectiveInjector.resolveAndCreate(providers, parent)`. Use `inject`, `InjectionToken`, `Injector`, and `runInInjectionContext` from the package.

- Create one app injector for the ticker, viewport, app input view, event bus, and scene manager. The asset registry will also belong to the app.
- Create one child injector per scene or overlay. Register scene providers and the scene input view there. Look up missing tokens in the app injector. Use typed `InjectionToken` values for configuration.
- Construct each game object synchronously with `runInInjectionContext`. An object-local injector supplies its `DestroyRef` and resolves services through the shared tree injector and scene injector. A scene can create multiple instances of one class.
- Give each app and scene a scope for its providers. Expose a `DestroyRef` token with the owning scope's `onDestroy(cleanup)` for services. In an object constructor, `inject(DestroyRef)` registers cleanup with that object's scope. Object methods can also use `this.scope.onDestroy(cleanup)`.

During scene disposal, stop input and updates, then tear down the objects while their services are still available. Dispose the scene service scope and release the scene injector. Dispose app services after all scenes close. Injection-js 2.6.1 has no injector destruction API. Pixora owns cleanup through its scopes.

### Metadata and verification

Reflective constructor injection normally uses `@Injectable()`, TypeScript's `emitDecoratorMetadata`, and `reflect-metadata`. Prefer `inject(Service)` in readonly fields so providers and game objects can use constructors with no injected parameters. Use a `useFactory` provider with explicit `deps` when a factory needs positional dependencies. In 2.6.1, explicit `deps` belongs to factory providers.

The 2.6.1 declarations and runtime export both `inject()` and `runInInjectionContext()`. A Node check verified field injection in a provider and a game object without decorators or `reflect-metadata`. It also verified parent lookup, a scene override, and a factory with explicit `deps`. The installed CommonJS bundle exposes the named imports used by Pixora to Node ESM. The context restores the previous injector even if the callback throws. Calls to `inject()` outside the context throw, including after `await`.

## Consequences

App and scene injectors replace `create-service-registry`. App services can be shared across scenes. Each scene entry gets fresh scene providers. Tests can substitute providers in the injector that owns them. See [ADR 0002](0002-game-objects.md) for game object construction and [ADR 0003](0003-app-scenes-lifecycle.md) for scene transitions.
