import { type Sound, sound, webaudio } from '@pixi/sound';
import {
  asset,
  AssetRegistry,
  Button,
  ContainerObject,
  createApp,
  defineScene,
  inject,
  injectPointer,
  onEnter,
  onInit,
  onPrepare,
  Scene,
} from 'pixora';
import { injectSound, provideSound, SoundMixer, type SoundPlayback, type SoundPlayer } from 'pixora/sound';

class Player extends ContainerObject {
  readonly audio: SoundPlayer = injectSound();
}

type ToneManifest = { assets: { tone: ReturnType<typeof asset<Sound>>; music: ReturnType<typeof asset<Sound>> } };
type TapResult = { state: AudioContextState; result: 'completed' | 'stopped'; heard: boolean };
type Menu = {
  context: AudioContext;
  releaseResume?: () => void;
  music?: Sound;
  loop?: SoundPlayback;
  tap?: Promise<TapResult>;
};

async function createSoundApp(url = './vis265-tone.wav', menu?: Menu) {
  const mount = document.createElement('div');

  mount.style.height = '160px';

  document.body.append(mount);

  const assets: ToneManifest = { assets: { tone: asset<Sound>(url), music: asset<Sound>('./vis265-music.wav') } };
  const app = await createApp<{ game: undefined; overlay: undefined }>({
    assets,
    mount,
    providers: provideSound({ volume: 0.8, effectsVolume: 0.5 }),
    renderer: { preference: 'webgl' },
  });

  let player!: Player;
  let sceneAudio!: SoundPlayer;
  const Game = defineScene((host) => {
    sceneAudio = injectSound();
    onInit(() => {
      player = host.add(Player);
    });

    if (!menu) {
      return;
    }

    const registry = inject<AssetRegistry<ToneManifest>>(AssetRegistry);
    const pointer = injectPointer();

    onPrepare(async (abort) => {
      await Promise.all([registry.load('tone', abort), registry.load('music', abort)]);
    });
    onEnter(() => {
      menu.music = registry.get('music');
      menu.loop = sceneAudio.play(menu.music, { loop: true, channel: 'music' });
    });
    onInit(() => {
      host.display.hitArea = { contains: () => true };
      pointer.onTap(() => {
        const tone = registry.get('tone');
        const state = menu.context.state;
        const playback = player.audio.play(tone, { speed: 1.5 });

        menu.tap = observePlayback(tone, playback, state);
        menu.releaseResume?.();
      }, host.scope);
    });
  });

  app.scenes.register('game', Game);
  app.scenes.register('overlay', Scene);

  await app.scenes.goTo('game');

  if (menu) {
    app.pixi.canvas.setAttribute('role', 'button');
    app.pixi.canvas.setAttribute('aria-label', 'Start');
  }

  return {
    app,
    player,
    sceneAudio,
    mixer: app.injector.get<SoundMixer>(SoundMixer),
    assets: app.injector.get<AssetRegistry<ToneManifest>>(AssetRegistry),
  };
}

function hasOutput(tone: Sound): boolean {
  if (!(tone.media instanceof webaudio.WebAudioMedia)) {
    return false;
  }

  const analyser = tone.media.nodes.analyser;
  const samples = new Uint8Array(analyser.fftSize);

  analyser.getByteTimeDomainData(samples);

  return samples.some((sample) => sample !== 128);
}

async function observePlayback(tone: Sound, playback: SoundPlayback, state: AudioContextState): Promise<TapResult> {
  let heard = false;
  let frame = 0;

  function sample() {
    heard = hasOutput(tone);

    if (!heard) {
      frame = requestAnimationFrame(sample);
    }
  }

  sample();
  const result = await playback.finished;

  cancelAnimationFrame(frame);

  return { state, result, heard: heard || hasOutput(tone) };
}

async function holdResumeUntilTap(context: AudioContext): Promise<Menu> {
  // A manual suspension prevents Chromium's buffer-source autoplay heuristic from racing the tap.
  await context.suspend();

  const resume = context.resume.bind(context);
  let releaseResume!: () => void;
  const ready = new Promise<void>((resolve) => {
    releaseResume = resolve;
  });

  context.resume = async () => {
    await ready;

    return resume();
  };

  return { context, releaseResume };
}

declare global {
  var soundFixture: {
    create: typeof createSoundApp;
    context: AudioContext;
    first: Awaited<ReturnType<typeof createSoundApp>>;
    tone: Sound;
    before: {
      activated: boolean;
      initialState: AudioContextState;
      state: AudioContextState;
      time: number;
      musicInstances: number;
    };
    menu?: Menu;
    keyboardTap?: Promise<TapResult>;
    hasOutput: typeof hasOutput;
  };
}

if (!(sound.context instanceof webaudio.WebAudioContext)) {
  throw new Error('The sound fixture requires Web Audio.');
}

const context = sound.context.audioContext;
const initialState = context.state;
const keyboard = location.pathname.endsWith('/vis265-keyboard/');
const chromium = document.documentElement.dataset['browser'] === 'chromium';
let menu: Menu | undefined;

// WebKit's suspend() can stay pending on a cold, autoplay-locked context.
if (keyboard && chromium) {
  await context.suspend();
}

if (location.pathname.endsWith('/vis265-menu/')) {
  menu = { context };

  if (chromium) {
    const heldMenu = await holdResumeUntilTap(context);

    menu = heldMenu;
  }
}

const first = await createSoundApp(undefined, menu);
const tone = await first.assets.load('tone');
const before = {
  activated: navigator.userActivation.hasBeenActive,
  initialState,
  state: context.state,
  time: context.currentTime,
  musicInstances: menu?.music?.instances.length ?? 0,
};

window.soundFixture = { create: createSoundApp, context, first, tone, before, menu, hasOutput };

if (keyboard) {
  first.player.add(Button, {
    inputs: {
      label: 'Play sound',
      onTap: () => {
        const state = context.state;
        const playback = first.player.audio.play(tone);

        window.soundFixture.keyboardTap = observePlayback(tone, playback, state);
      },
    },
  });
}

console.info('Sound fixture ready');
