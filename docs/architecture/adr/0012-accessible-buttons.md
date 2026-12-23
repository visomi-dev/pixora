# ADR 0012 · Accessible buttons

## Status

Accepted. Michael approved this change on 2026-12-23.

## Context

A published Pixora game had to overlay its own HTML controls to make canvas buttons operable with a keyboard or screen reader. Pixora already owns the inputs, layout, and scene lifetime needed to keep those controls in sync.

## Decision

Each `Button` owns a native button in a layer beside its app's canvas. It exposes the current caption or optional `accessibleName` and the native disabled state. Enter, Space, and assistive technology clicks call `onTap`. The layer ignores pointer hit tests. Pixora applies positioning and the focus ring through CSSOM, which works with the gateway's CSP.

Buttons follow scene order. Only buttons in the topmost modal are reachable while it is open. The browser's Tab order lets users leave the game and return without relying on game shortcuts. When a focused button becomes unavailable, focus returns to that app's canvas so its keyboard input can resume. Activation that leaves the button available keeps focus on it. [WCAG 2.1.2 No Keyboard Trap](https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html)

## Alternatives considered

- **PixiJS AccessibilitySystem.** It already mirrors opted-in display objects into DOM controls. Its current implementation sets the name on creation, lacks a disabled state, updates positions on render, and uses mouse-move deactivation and a mobile hook. Meeting Pixora's requirements there would require managing or changing several PixiJS behaviors.
- **Pixora-owned native buttons.** Native semantics and activation cover the button-specific behavior. PixiJS still manages displays that opt into its accessibility system.

## Consequences

The app synchronizes native control bounds after display bindings and layout without requesting a draw. Pixora owns the additional DOM and focus behavior for its buttons. Games with abbreviated captions can provide a descriptive name, and games with canvas-specific shortcuts can still use the focused canvas.
