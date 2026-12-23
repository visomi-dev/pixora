/**
 * Optional PixiJS sound integration.
 * @packageDocumentation
 * @experimental
 */
import { type PlayOptions, type Sound, sound as pixiSound, webaudio } from '@pixi/sound';
import { signal } from '@preact/signals-core';

import { DestroyRef } from './di/destroy-ref';
import { inject, type Provider } from './di/injector';
import { listen } from './input/listen';
import { getConstruction } from './objects/construction';
import { effect } from './reactive/effect';
import type { Scope } from './reactive/scope';
import { ScenePaused } from './scenes/scene';

type MixerOptions = {
  /** Initial master volume. Defaults to 1. */
  volume?: number;
  /** Initial effects volume. Defaults to 1. */
  effectsVolume?: number;
  /** Initial music volume. Defaults to 1. */
  musicVolume?: number;
  /** Initial mute state. Defaults to false. */
  muted?: boolean;
};
/**
 * Options for one playback. Loops can wait for audio to unlock. One-shots wait briefly.
 * @experimental
 * @example
 * ```ts
 * import type { SoundOptions } from 'pixora/sound';
 *
 * const menuMusic: SoundOptions = { channel: 'music', loop: true, volume: 0.6 };
 * ```
 */
export type SoundOptions = {
  /** Repeats playback until stopped. Defaults to false. */
  loop?: boolean;
  /** Playback volume before mixing, from 0 to 1. Defaults to 1. */
  volume?: number;
  /** Positive playback rate. Defaults to 1. */
  speed?: number;
  /** Mixer channel. Defaults to effects. */
  channel?: 'effects' | 'music';
};
type PlaybackResult = 'completed' | 'stopped';

/**
 * A handle for a single pending or playing sound.
 * @experimental
 * @example
 * ```ts
 * import type { Sound } from '@pixi/sound';
 * import type { SoundPlayback, SoundPlayer } from 'pixora/sound';
 *
 * function playMusic(player: SoundPlayer, track: Sound): SoundPlayback {
 *   return player.play(track, { loop: true, channel: 'music' });
 * }
 * ```
 */
export type SoundPlayback = {
  /** Stops this playback. Safe to call again or after completion. */
  stop: () => void;
  /** Resolves on completion, cancellation, or unavailable playback. */
  finished: Promise<PlaybackResult>;
};

/**
 * Plays sounds within the lifetime of one scene or game object.
 * @experimental
 * @example
 * ```ts
 * import { ContainerObject } from 'pixora';
 * import { injectSound, type SoundPlayer } from 'pixora/sound';
 *
 * class MenuButton extends ContainerObject {
 *   readonly player: SoundPlayer = injectSound();
 * }
 * ```
 */
export type SoundPlayer = {
  /** Plays an independently playable buffered Web Audio asset. */
  play: (sound: Sound, options?: SoundOptions) => SoundPlayback;
};

const oneShotUnlockWaitMs = 500;

function gain(value: number): number {
  return Math.min(1, Math.max(0, value || 0));
}

/**
 * App-local volume and mute controls. Changes apply to active playback.
 * @experimental
 * @example
 * ```ts
 * import { inject } from 'pixora';
 * import { SoundMixer } from 'pixora/sound';
 *
 * function muteMusic() {
 *   inject(SoundMixer).musicVolume.value = 0;
 * }
 * ```
 */
export class SoundMixer {
  /** Master volume from 0 to 1. */
  readonly volume;
  /** Effects volume from 0 to 1. */
  readonly effectsVolume;
  /** Music volume from 0 to 1. */
  readonly musicVolume;
  /** Whether to silence this app's sounds while playback continues. */
  readonly muted;

  /** Creates the initial signal values for one app mixer. */
  constructor(options: MixerOptions = {}) {
    this.volume = signal(gain(options.volume ?? 1));
    this.effectsVolume = signal(gain(options.effectsVolume ?? 1));
    this.musicVolume = signal(gain(options.musicVolume ?? 1));
    this.muted = signal(options.muted ?? false);
  }
}

/**
 * Registers a mixer for an app. Importing `pixora/sound` also registers the PixiJS audio loader.
 * @experimental
 * @example
 * ```ts
 * import { createApp } from 'pixora';
 * import { provideSound } from 'pixora/sound';
 *
 * const app = await createApp({ mount: document.body, providers: provideSound({ musicVolume: 0.4 }) });
 * ```
 */
export function provideSound(options?: MixerOptions): Provider[] {
  return [
    {
      provide: SoundMixer,
      deps: [DestroyRef],
      useFactory: (scope: Scope) => {
        // Native keyboard activation sends a trusted click with no pointer click count.
        listen<MouseEvent>(scope, document, 'click', resumeOnKeyboardClick, true);

        return new SoundMixer(options);
      },
    },
  ];
}

function resumeOnKeyboardClick(event: MouseEvent): void {
  if (!event.isTrusted || event.detail !== 0) {
    return;
  }

  const context = pixiSound.context;

  if (!(context instanceof webaudio.WebAudioContext) || context.paused) {
    return;
  }

  const audio = context.audioContext;

  if (audio && audio.state !== 'running' && audio.state !== 'closed') {
    void audio.resume().catch(() => undefined);
  }
}

/**
 * Creates a player owned by the object under construction. Modals pause its playback and disposal stops it.
 * Play a loaded, buffered Web Audio sound on the effects channel by default. Loops scheduled before unlock start
 * when audio runs. One-shots wait up to 500 ms for unlock before settling as `'stopped'`.
 * @experimental
 * @example
 * ```ts
 * import type { Sound } from '@pixi/sound';
 * import { asset, AssetRegistry, defineScene, inject, onEnter, onPrepare } from 'pixora';
 * import { injectSound } from 'pixora/sound';
 *
 * const manifest = { assets: { theme: asset<Sound>('/theme.mp3') } };
 * const Menu = defineScene(() => {
 *   const assets = inject<AssetRegistry<typeof manifest>>(AssetRegistry);
 *   const player = injectSound();
 *   onPrepare(async (signal) => { await assets.load('theme', signal); });
 *   onEnter(() => { player.play(assets.get('theme'), { loop: true, channel: 'music' }); });
 * });
 * ```
 */
export function injectSound(): SoundPlayer {
  const { scope } = getConstruction('Pixora injectSound() requires an active object construction.');
  const mixer = inject(SoundMixer);
  const paused = inject(ScenePaused);

  return {
    play(sound, { channel = 'effects', loop = false, volume = 1, speed = 1 } = {}) {
      let stopPlayback: (() => void) | undefined;
      const finished = new Promise<PlaybackResult>((resolve) => {
        if (
          scope.disposed ||
          !sound.isPlayable ||
          sound.singleInstance ||
          !(sound.media instanceof webaudio.WebAudioMedia)
        ) {
          resolve('stopped');

          return;
        }

        const audioContext = sound.media.context?.audioContext;

        if (!audioContext || audioContext.state === 'closed' || !Number.isFinite(speed) || speed <= 0) {
          resolve('stopped');

          return;
        }

        const channelVolume = channel === 'music' ? mixer.musicVolume : mixer.effectsVolume;
        const level = gain(volume);
        const lifetime = scope.createChild();
        let voice: webaudio.WebAudioInstance | undefined;

        stopPlayback = () => lifetime.dispose();
        lifetime.onDestroy(() => {
          stopPlayback = undefined;
          resolve('stopped');

          if (!voice) {
            return;
          }

          const active = voice;

          stopInstance(active, () => voice === active);
        });

        const onStateChange = () => {
          if (audioContext.state === 'closed') {
            lifetime.dispose();
          }
        };

        audioContext.addEventListener('statechange', onStateChange);
        lifetime.onDestroy(() => audioContext.removeEventListener('statechange', onStateChange));

        function start() {
          const instance = startInstance(sound, {
            loop,
            speed,
            volume: level * gain(mixer.volume.peek()) * gain(channelVolume.peek()),
            muted: mixer.muted.peek(),
            complete: () => resolve('completed'),
          });

          if (!instance) {
            lifetime.dispose();

            return;
          }

          voice = instance;
          const destroy = instance.destroy;

          // Sound.destroy() and replacement recycle instances without emitting stop or end.
          instance.destroy = () => {
            instance.destroy = destroy;
            voice = undefined;
            lifetime.dispose();
            destroy.call(instance);
          };

          lifetime.run(() =>
            effect(() => {
              const mixedVolume = level * gain(mixer.volume.value) * gain(channelVolume.value);
              const muted = mixer.muted.value;
              const isPaused = paused.value;

              try {
                instance.volume = mixedVolume;
                instance.muted = muted;
                instance.paused = isPaused;
              } catch {
                lifetime.dispose();
              }
            }),
          );
        }

        if (loop || audioContext.state === 'running') {
          // A buffered source scheduled on a suspended context plays when its clock resumes.
          start();
        } else {
          waitForUnlock(audioContext, lifetime, start);
        }
      });

      return { stop: () => stopPlayback?.(), finished };
    },
  };
}

function waitForUnlock(context: AudioContext, lifetime: Scope, start: () => void): void {
  const deadline = performance.now() + oneShotUnlockWaitMs;
  const timer = setTimeout(() => lifetime.dispose(), oneShotUnlockWaitMs);
  const cleanup = () => {
    clearTimeout(timer);
    context.removeEventListener('statechange', onStateChange);
  };
  const unregister = lifetime.onDestroy(cleanup);

  function onStateChange() {
    if (context.state !== 'running') {
      return;
    }

    cleanup();
    unregister();

    // The state event can arrive before an expired timer gets a turn.
    if (performance.now() < deadline) {
      start();
    } else {
      lifetime.dispose();
    }
  }

  context.addEventListener('statechange', onStateChange);
}

function startInstance(sound: Sound, options: PlayOptions): webaudio.WebAudioInstance | undefined {
  if (!sound.isPlayable || sound.singleInstance) {
    return undefined;
  }

  const count = sound.instances.length;

  try {
    const instance = sound.play(options);

    // A loaded WebAudioMedia returns an instance synchronously.
    return instance instanceof webaudio.WebAudioInstance ? instance : undefined;
  } catch {
    // Upstream registers an instance before starting its source node.
    const failed = sound.instances[count];

    if (failed instanceof webaudio.WebAudioInstance) {
      stopInstance(failed, () => sound.instances[count] === failed);
    }

    return undefined;
  }
}

function stopInstance(instance: webaudio.WebAudioInstance, isActive: () => boolean): void {
  try {
    instance.stop();
  } catch {
    // The audio device may already be unavailable.
  }

  if (isActive()) {
    instance.emit('stop');
  }
}
