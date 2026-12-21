---
title: Game objects
description: Connect inputs, bind PixiJS properties, and manage object lifetimes.
order: 4
---

## Pass values and signals to children

Extend `GameObject` to own a PixiJS display object, or use `ContainerObject`, `SpriteObject`, `TextObject`, or `GraphicsObject`. Declare readonly fields with `input(defaultValue)` or `input.required<T>()`. Let the parent create children with `add`.

```ts include=objects

```

The marker reads its required radius in `onInit`, after Pixora connects inputs. The radius is a plain number and `x` follows `playerX`. Signal fields named `x`, `y`, `rotation`, `scale`, `alpha`, `visible`, and `tint` bind to matching display properties.

## Match work to the object's lifetime

- Use `onInit` for initial drawing and child creation. A child added there initializes before `add` returns.
- Use `onUpdate(dt)` for active-frame work. Pixora updates parents before children. A child added mid-frame first updates on the next frame.
- Use `this.scope.onDestroy(cleanup)` for resources such as DOM listeners. Pass `this.scope` when a lifecycle hook subscribes to a Pixora service.
- Call `destroy()` to release the object, its children, bindings, and display. Use `onDestroy` for teardown work. Shared textures need an owner, such as a scene's asset registry.
