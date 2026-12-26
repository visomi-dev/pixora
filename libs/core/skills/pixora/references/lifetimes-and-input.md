# Lifetimes and input

Read this when adding services, subscriptions, controls, or teardown.

- Pass app-wide providers to `createApp({ providers })`. Put round-specific services in the options to `app.scenes.register` so each entry gets a fresh scope. Resolve them with `inject` during construction and capture the result. [Dependency injection](https://pixora.visomi.dev/docs/guides/dependency-injection/#resolve-dependencies-during-construction)
- In hooks, pass `host.scope` or `this.scope` to Pixora subscriptions that accept a scope. Put unsubscribe functions, DOM listener removal, and timer cleanup in `scope.onDestroy`. Use `onPause` and `onResume` if a resource also needs to pause under a modal. [Give resources an owner](https://pixora.visomi.dev/docs/guides/style-guide/#give-resources-an-owner)
- Use `effect` for side effects such as syncing the DOM or local storage. Create it during object construction or in a live `scope.run()`. Use `computed` for derived state and inputs for reactive display properties. [Effects](https://pixora.visomi.dev/docs/guides/signals/#give-an-effect-a-lifetime)
- For an intentional built-in 2D input replacement, use a compatible signal under the original name and read it through the setup variable. Keep unrelated state under a distinct name. [Replace a built-in input](https://pixora.visomi.dev/docs/guides/objects/#replace-a-built-in-input)

## Keyboard and button focus

- `inject(Input).keyboard` receives keys only while the canvas has focus and the input view is active. Use `keyboard.isHeld(code).value` for held keys and `onDown` or `onUp` for transitions. Game shortcuts stay inactive while a `Button` has focus. Enter and Space activate that button's `onTap`. Give icon-only buttons an `accessibleName`. [Route player actions through one event](https://pixora.visomi.dev/docs/guides/input-and-events/#route-player-actions-through-one-event)
- Pixora returns focus to the canvas when a focused button is hidden, disabled, or removed, including when its modal closes. The game needs no focus code for these cases. [Navigate buttons](https://pixora.visomi.dev/docs/guides/input-and-events/#navigate-buttons)
- Wire essential actions to `Button.onTap` and reuse the same actions for canvas shortcuts. Players can Tab or click back to the canvas. If a game action deliberately returns focus to play, app code can call `app.pixi.canvas.focus({ preventScroll: true })` directly. Use a typed `EventBus` to reach current subscribers and signals for lasting state. [Send messages with EventBus](https://pixora.visomi.dev/docs/guides/style-guide/#send-messages-with-eventbus)
- A shortcut that must fire while a button keeps focus needs a native `keydown` listener, since `Input.keyboard` has no button-focused shortcut API. Listen on the game mount for events from its buttons, route the shortcut only to the active scene or modal, and preserve native Enter and Space activation.

## Pointer drags

Call `injectPointer()` during object construction and subscribe with `onDrag`. Each sample includes a `pointerId` for the interaction, object-local `x` and `y`, and `viewport.x` and `viewport.y` in logical viewport units. Coordinates are sampled when the event is captured. [Match the input to the device](https://pixora.visomi.dev/docs/guides/input-and-events/#match-the-input-to-the-device)

- `start` fires on a primary press. `move` and `end` can occur outside the object. `end` precedes any tap from that press.
- `cancel` ends a single pointer's drag using its last sample, for example on `pointercancel` or lost pointer capture.
- Whole-view resets, such as a modal taking input, window blur, or the document becoming hidden, clear active drags and `pressed` without a final `end` or `cancel`. Disposal also clears silently. Use `pressed.value` to tell whether any pointer remains down on the object, and clear custom drag state when it resets or the object is disposed.
