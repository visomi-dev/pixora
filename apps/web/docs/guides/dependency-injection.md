---
title: Dependency injection
description: Share app services and give each scene entry its own state.
order: 5
---

## Choose the lifetime of a provider

Put shared configuration and services in `createApp({ providers })`. Put per-entry services in the options for `app.scenes.register`. The scene injector uses its own providers first, then falls back to the app injector.

### Function definition

```ts include=dependency-injection-functional

```

### Class definition

```ts include=dependency-injection

```

Every entry into `play` gets its own `Patrol`. It reads the shared `StartingLives` token from the app and registers cleanup with the scene's `DestroyRef`. When used in a game object, `DestroyRef` follows that object's lifetime.

## Resolve dependencies during construction

Use `inject` in class fields, constructors, or synchronous setup. Pixora opens a synchronous injection context while it constructs scenes and game objects. Keep the resolved service in a field or capture it in a closure for later hooks and asynchronous work.

Use `useValue` for configuration and `useFactory` with explicit `deps` when a factory takes positional dependencies. Pass a class directly when it resolves its own dependencies with field injection.
