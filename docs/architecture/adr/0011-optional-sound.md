# ADR 0011 · Optional sound through @pixi/sound

## Status

Accepted. Michael approved this change on 2026-12-23.

## Context

Games need sound effects and music with scene ownership. `@pixi/sound` 6.2.0 supports PixiJS 8, integrates with Assets, and manages Web Audio unlock and recovery.

## Decision

Expose experimental `pixora/sound` with `@pixi/sound` as an optional peer. Use the existing asset registry for loading, app signals for mixing, and the object and scene lifecycles for playback. Import upstream symbols directly from `@pixi/sound`.

## Alternatives considered

- **Build an audio engine.** Pixora would maintain browser decoding, autoplay unlock, and interruption handling.
- **Document direct usage.** Each game would implement mixer isolation and scene cleanup.
- **Use Howler.** It would need a separate loading and asset retention integration.

## Consequences

Core consumers can omit the audio peer. Audio consumers share PixiJS's unlock and focus handling and play independent buffered Web Audio instances. Loops can be scheduled before unlock and start with the audio context. One-shots wait up to 500 ms and expire while audio is locked so stale effects cannot play after a later gesture.
