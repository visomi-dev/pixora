---
title: Game objects
description: Connect inputs, bind PixiJS properties, and manage object lifetimes.
order: 4
---

## Import PixiJS and Pixora together

Use one import such as `import { Graphics, GameObject, input, Scene, signal } from 'pixora'`. `Graphics` comes from PixiJS. `GameObject`, `input`, `Scene`, and `signal` are part of Pixora's API. Pixora re-exports the PixiJS package entry unchanged. [PixiJS API reference](https://pixijs.download/v8.24.0/docs/)

Install `pixi.js@^8.24.0` alongside Pixora to satisfy its peer dependency. Import subpaths such as `pixi.js/unsafe-eval` directly from PixiJS.

## Pass values and signals to children

Use `defineObject(setup)` for a container or pass a concrete zero-argument base, such as `defineObject(SpriteObject, setup)`. Setup receives the actual object and runs once per instance. Return a record of the public members and keep private state in closures. Every `input(defaultValue)` or `input.required<T>()` declared in setup needs exactly one returned key. A class declares inputs in public readonly fields. Both forms create children with `add`.

Choose a class when you need protected extension points, JavaScript private fields, a custom display constructor, or inheritance from the definition. Class parents can add function objects and function parents can add class objects.

### Function definition

```ts include=objects-functional

```

### Class definition

```ts include=objects

```

The marker reads its required radius in `onInit`, after Pixora connects inputs. The radius is a plain number and `x` follows `playerX`. Signal fields named `x`, `y`, `rotation`, `scale`, `alpha`, `visible`, and `tint` bind to matching display properties.

### Replace a built-in input

Built-in 2D bases allow setup to replace the automatically bound `x`, `y`, `rotation`, `scale`, `alpha`, `visible`, and `tint` inputs. For example, declare `const x = input.required<number>()` and return `{ x }` to require callers to supply a position. Read the replacement through the setup variable. The replacement needs a signal that fits the base’s value type. Other inherited members keep their declarations, including `SpriteObject.anchor`, whose binding captures the original signal during construction.

## Match work to the object's lifetime

Call the lifecycle registration functions during synchronous setup or class construction. Multiple helpers can register the same hook. Pixora calls the class method first, then the registrations in order. For `onDestroy`, it calls the registrations in reverse order, then the class method. Capture dependencies during construction and use them in callbacks. Setup and initialization failures release resources registered with the scope.

- Use `onInit` for initial drawing and child creation. A child added there initializes before `add` returns.
- Use `onUpdate(dt)` for active-frame work. Pixora updates parents before children. A child added mid-frame first updates on the next frame.
- Use `host.scope.onDestroy(cleanup)` in setup or `this.scope.onDestroy(cleanup)` in a class for resources such as DOM listeners. Pass the same scope when subscribing to a Pixora service in a lifecycle callback.
- Call `destroy()` to release the object, its children, bindings, and display. Use `onDestroy` for teardown work. Shared textures need an owner, such as a scene's asset registry.
