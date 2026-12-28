---
title: Input and events
description: Turn keyboard and pointer actions into typed game messages.
order: 9
---

## Route player actions through one event

Use `inject(Input).keyboard` for key presses and `Button` for accessible controls. The Fire button and the canvas shortcut send the same action through a typed `EventBus`. Use `injectPointer()` for interactions such as dragging a game object.

```ts include=input-and-events forms demo

```

Tap **Fire** or focus the canvas and press Space to see the event in the example console. By default, keyboard input requires canvas focus. Tab to the canvas or click it. When focused, unmodified arrows and Space suppress scrolling. Use `keyboard.isHeld(code).value` for movement that continues while a key is down. Use `onDown` and `onUp` for transitions. Pixora publishes both before game updates if they occur in the same frame.

## Navigate buttons

Tab and Shift+Tab move between enabled `Button` controls in scene order. A focus ring shows which button has focus. Enter, Space, and screen reader activation call the same `onTap` as a pointer tap. Screen readers announce the current `label` and disabled state. Use `accessibleName` to give a descriptive name to a caption such as “×”.

Only the topmost modal's buttons are reachable while it is open. Tab and Shift+Tab still move between the game and the surrounding page. A focused button keeps focus while it is available. If it is hidden, disabled, or removed, including when its modal closes, focus returns to the canvas without scrolling the page.

Set `createApp({ mount, shareButtonKeys: true })` to keep game keys active while a `Button` has focus. Enter (including NumpadEnter) and Space still activate the button, and Tab still moves focus. Unmodified arrows suppress scrolling, and Pixora ignores events during IME composition. Held keys survive focus moves between the canvas and its buttons and clear when focus leaves them. Requires Pixora `1.0.0-beta.1` or later.

## Match the input to the device

- Pointer samples include object-local coordinates and a `viewport` point in logical game units. Use `onDrag` to follow contact through movement and release outside the object.
- Every drag that starts finishes with one `end` or `cancel`. A release sends `end`. Pointer cancellation, lost pointer capture, a modal taking input, window blur, a hidden document, scene exit, and object or app destruction send `cancel` with the last sample. Clean up drag state on both terminal phases.
- The gesture view reports taps, swipes, long presses, pinch, and spread.
- Use the `buttons` input on `VirtualGamepad` to choose which on-screen buttons appear. Place `VirtualJoystick` and `VirtualButton` in separate layout slots to position them independently.
- For motion, call `requestPermission()` from a native click or tap, then `start()` after approval. On December 23, 2026, the production motion check reported **Supported** on an iPhone in an app’s built-in browser. Tapping **Start** opened the iOS motion and orientation permission prompt. The dot moved when the phone was tilted. Tapping **Stop** changed **Sensor** to **Inactive**, and the readings held steady. The test did not cover standalone Safari or permission denial, and the iPhone model and iOS version were not recorded.

Bus messages reach current subscribers synchronously. Use a signal for lasting state. To isolate events to one scene, provide a scene-local `EventBus` using `createEventBus` as a factory with `deps: [DestroyRef]`.
