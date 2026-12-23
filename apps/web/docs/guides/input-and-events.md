---
title: Input and events
description: Turn keyboard and pointer actions into typed game messages.
order: 7
---

## Route player actions through one event

Use `inject(Input).keyboard` for key presses and `injectPointer()` for PixiJS object interactions. Use a typed `EventBus` when several controls can perform the same action.

### Function definition

```ts include=input-and-events-functional

```

### Class definition

```ts include=input-and-events

```

The canvas needs focus to receive keyboard input. Tab to it or click it. When focused, unmodified arrows and Space suppress scrolling. Use `keyboard.isHeld(code).value` for movement that continues while a key is down. Use `onDown` and `onUp` for transitions. Pixora publishes both before game updates if they occur in the same frame.

## Match the input to the device

- Pointer samples include object-local coordinates and a `viewport` point in logical game units. Use `onDrag` to follow contact through movement and release outside the object.
- The gesture view reports taps, swipes, long presses, pinch, and spread. For on-screen controls, configure `VirtualGamepad` through its `buttons` input, or place `VirtualJoystick` and `VirtualButton` independently in layout slots.
- For motion, call `requestPermission()` from a native click or tap, then `start()` after approval. iOS motion sensors have yet to be verified on a device.

Bus messages reach current subscribers synchronously. Use a signal for lasting state. To isolate events to one scene, provide a scene-local `EventBus` using `createEventBus` as a factory with `deps: [DestroyRef]`.
