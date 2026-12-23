---
title: Experimental sound
description: Load a sound, play it from a game object, and adjust the app mixer.
order: 10
---

Install `@pixi/sound@^6.2.0` and import `pixora/sound` before loading assets so PixiJS can register its audio loader. Pass `provideSound()` as the app's `providers` and declare audio assets with `asset<Sound>()`. Import the `Sound` type from `@pixi/sound`.

## Load and play a sound

Serve `laser.mp3` from your game, then pass `manifest` as `assets` and `providers` as `providers` to `createApp`. Register `Play` with the scene manager. Each sample prepares the effect and plays it on a canvas tap.

### Function definition

```ts include=sound-functional

```

### Class definition

```ts include=sound

```

Use loaded, buffered Web Audio assets with the default `@pixi/sound` settings. Legacy, streaming, and `singleInstance` assets settle as `'stopped'`.

Start looping music in `onEnter` and it will play when the first gesture unlocks audio. A one-shot, such as an effect triggered by the first `onTap`, waits up to 500 ms for audio to unlock before settling as `'stopped'`.

## Control playback and mix

Pass `{ channel: 'music', loop: true }` for looping music. Playback stops when its owner is destroyed and pauses and resumes with its scene under a modal. `play()` returns an idempotent `stop()` and a `finished` promise that resolves to `'completed'` after natural playback or `'stopped'` after cancellation or unavailable audio.

Import `SoundPlayer`, `SoundPlayback`, and `SoundOptions` from `pixora/sound` to type fields that hold a player, playback handle, or options.

Inject `SoundMixer` and write `volume.value`, `effectsVolume.value`, or `musicVolume.value` using values from 0 to 1. Write `muted.value` to silence the app. These changes apply to sounds already playing. Each app has its own mixer. Store any player preferences in your game.
