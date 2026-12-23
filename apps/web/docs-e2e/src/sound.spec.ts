import { join } from 'node:path';

import { expect, type Locator, type Page, test } from '@playwright/test';
import { rolldown } from 'rolldown';

function makeTone(): Buffer {
  const rate = 8000;
  const samples = 800;
  const wav = Buffer.alloc(44 + samples * 2);

  wav.write('RIFF');
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples * 2, 40);
  for (let sample = 0; sample < samples; sample++) {
    wav.writeInt16LE(Math.round(Math.sin((2 * Math.PI * 440 * sample) / rate) * 1000), 44 + sample * 2);
  }

  return wav;
}

test.use({
  launchOptions: async ({ browserName, launchOptions }, use) => {
    await use(
      browserName === 'chromium'
        ? {
            ...launchOptions,
            args: [
              ...(launchOptions.args ?? []),
              '--autoplay-policy=document-user-activation-required',
              '--enable-unsafe-swiftshader',
            ],
          }
        : launchOptions,
    );
  },
});

let script: string;

test.beforeAll(async () => {
  const bundle = await rolldown({
    input: join(__dirname, 'sound-fixture.ts'),
    platform: 'browser',
    resolve: { conditionNames: ['@pixora/source'] },
  });

  try {
    const { output } = await bundle.generate({ format: 'es', codeSplitting: false });

    script = output[0].code;
  } finally {
    await bundle.close();
  }
});

test.beforeEach(async ({ browserName, page }) => {
  await page.route('**/vis265-tone.wav', (route) => route.fulfill({ contentType: 'audio/wav', body: makeTone() }));

  await page.route('**/vis265-music.wav', (route) => route.fulfill({ contentType: 'audio/wav', body: makeTone() }));

  await page.route('**/vis265-fixture.js', (route) => route.fulfill({ contentType: 'text/javascript', body: script }));

  await page.route(/\/vis265-(?:sound|menu|keyboard)\/$/, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html data-browser="${browserName}">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <button>Unlock sound</button><script type="module" src="./vis265-fixture.js"></script>`,
    }),
  );
});

async function openFixture(page: Page, variant: 'sound' | 'menu' | 'keyboard' = 'sound') {
  await Promise.all([
    page.waitForEvent('console', (message) => message.text() === 'Sound fixture ready'),
    page.goto(`./vis265-${variant}/`),
  ]);
}

function lockedState(browser: string) {
  // WebKit can report the cold context as interrupted while its audio clock is still at zero.
  return expect.stringMatching(browser === 'webkit' ? /^(suspended|interrupted)$/ : /^suspended$/);
}

for (const gesture of ['mouse', 'touch'] as const) {
  test.describe(`first ${gesture} gesture`, () => {
    test.use({ hasTouch: gesture === 'touch' });
    const interact = gesture === 'touch' ? (target: Locator) => target.tap() : (target: Locator) => target.click();

    test('unlocks menu music and plays the sound requested by the first tap', async ({ browserName, page }) => {
      await openFixture(page, 'menu');

      const start = page.getByRole('button', { name: 'Start' });

      await interact(start);

      await page.waitForFunction(() => window.soundFixture.menu?.tap !== undefined);

      const result = await page.evaluate(async () => {
        const { before, menu } = window.soundFixture;
        const tap = await menu?.tap;

        return { before, activated: navigator.userActivation.hasBeenActive, tap };
      });

      const locked = lockedState(browserName);

      expect(result).toEqual({
        before: { activated: false, initialState: locked, state: locked, time: 0, musicInstances: 1 },
        activated: true,
        tap: { state: locked, result: 'completed', heard: true },
      });

      await page.waitForFunction(() => {
        const { context, hasOutput, menu } = window.soundFixture;

        return context.state === 'running' && menu?.music && hasOutput(menu.music);
      });

      const loopResult = await page.evaluate(() => {
        const loop = window.soundFixture.menu!.loop!;

        loop.stop();

        return loop.finished;
      });

      expect(loopResult).toBe('stopped');
    });
  });
}

test('unlocks audio on the first keyboard activation of a Button', async ({ browserName, page }) => {
  await openFixture(page, 'keyboard');

  await page.getByRole('button', { name: 'Play sound' }).press('Enter');

  await page.waitForFunction(() => window.soundFixture.keyboardTap !== undefined);

  const activation = await page.evaluate(async () => {
    const { before, keyboardTap } = window.soundFixture;
    const tap = await keyboardTap;

    return { before, tap };
  });

  const locked = lockedState(browserName);

  expect(activation).toMatchObject({
    before: { activated: false, initialState: locked, state: locked, time: 0 },
    tap: { result: 'completed', heard: true },
  });
});

test('expires locked one-shots before unlock without playing them later', async ({ browserName, page }) => {
  await openFixture(page);

  const playback = await page.evaluateHandle(async (browser) => {
    const { context, first, tone } = window.soundFixture;

    if (browser === 'chromium' || context.state === 'running') {
      await context.suspend();
    }

    const start = AudioBufferSourceNode.prototype.start;
    let starts = 0;

    AudioBufferSourceNode.prototype.start = function (
      this: AudioBufferSourceNode,
      ...args: Parameters<AudioBufferSourceNode['start']>
    ) {
      if (this.buffer && this.buffer.length > 1) {
        starts++;
      }

      start.apply(this, args);
    };

    const a = first.player.audio.play(tone);
    const b = first.player.audio.play(tone);
    const results = await Promise.all([a.finished, b.finished]);

    return { expired: { state: context.state, results, instances: tone.instances.length }, starts: () => starts };
  }, browserName);
  const expired = await playback.evaluate((probe) => probe.expired);

  expect(expired).toEqual({ state: lockedState(browserName), results: ['stopped', 'stopped'], instances: 0 });

  await page.getByRole('button', { name: 'Unlock sound' }).click();

  await page.waitForFunction(() => window.soundFixture.context.currentTime > 0.2);

  const starts = await playback.evaluate((probe) => probe.starts());

  await playback.dispose();

  expect(starts).toBe(0);
});

test('pauses locked loops under a modal and settles locked playback on stop, destroy, or close', async ({
  browserName,
  page,
}) => {
  await openFixture(page);

  const result = await page.evaluate(async (browser) => {
    const { context, first, tone } = window.soundFixture;

    if (browser === 'chromium' || context.state === 'running') {
      await context.suspend();
    }

    const ownerLoop = first.player.audio.play(tone, { loop: true });
    const sceneLoop = first.sceneAudio.play(tone, { loop: true });
    const stoppedLoop = first.sceneAudio.play(tone, { loop: true });
    const stoppedTap = first.sceneAudio.play(tone);

    stoppedLoop.stop();
    stoppedTap.stop();

    await first.app.scenes.push('overlay', undefined, { modal: true });

    const paused = tone.instances.map((instance) => instance.paused);

    await first.app.scenes.pop();

    const unpaused = tone.instances.map((instance) => instance.paused);

    first.player.destroy();
    const afterDestroy = tone.instances.length;
    const closedTap = first.sceneAudio.play(tone);

    await context.close();

    const endings = await Promise.all([
      ownerLoop.finished,
      sceneLoop.finished,
      stoppedLoop.finished,
      stoppedTap.finished,
      closedTap.finished,
    ]);

    return { paused, unpaused, afterDestroy, endings, afterClose: tone.instances.length };
  }, browserName);

  expect(result).toEqual({
    paused: [true, true],
    unpaused: [false, false],
    afterDestroy: 1,
    endings: Array(5).fill('stopped'),
    afterClose: 0,
  });
});

test('mixes and pauses per app, then stops with each owner and the released asset', async ({ page }) => {
  await openFixture(page);

  await page.getByRole('button', { name: 'Unlock sound' }).click();

  await page.waitForFunction(() => window.soundFixture.context.state === 'running');

  const result = await page.evaluate(async () => {
    const { first, tone, create } = window.soundFixture;
    const second = await create();
    const secondTone = await second.assets.load('tone');
    const shared = secondTone === tone;
    const effects = first.player.audio.play(tone, { loop: true, volume: 0.5 });
    const music = first.sceneAudio.play(tone, { loop: true, channel: 'music' });
    const other = second.player.audio.play(tone, { loop: true });

    void tone.play({ loop: true });
    const [a, b, c, d] = tone.instances;
    const initial = tone.instances.map(({ volume }) => volume);

    first.mixer.volume.value = 0.5;
    first.mixer.effectsVolume.value = 0.4;
    first.mixer.musicVolume.value = 0.3;
    first.mixer.muted.value = true;
    const mixed = tone.instances.map(({ volume, muted }) => [volume, muted]);

    await first.app.scenes.push('overlay', undefined, { modal: true });

    const paused = tone.instances.map((instance) => instance.paused);
    const during = first.player.audio.play(tone, { loop: true });
    const duringVoice = tone.instances.at(-1)!;
    const startsPaused = duringVoice.paused;

    await first.app.scenes.pop();

    const resumed = [a.paused, b.paused, c.paused, d.paused, duringVoice.paused];

    during.stop();
    during.stop();
    first.player.destroy();
    const afterOwner = tone.instances.length;

    await first.app.scenes.goTo('overlay');

    const afterScene = tone.instances.length;

    first.app.destroy();
    // Drop the final lease while a scene in another app is still playing this asset.
    const last = await create();
    const released = last.player.audio.play(tone, { loop: true });

    second.app.destroy();
    const endings = await Promise.all([
      during.finished,
      effects.finished,
      music.finished,
      other.finished,
      released.finished,
    ]);

    last.app.destroy();

    return {
      shared,
      initial,
      mixed,
      paused,
      startsPaused,
      resumed,
      afterOwner,
      afterScene,
      endings,
      playable: Boolean(tone.isPlayable),
    };
  });

  expect(result).toMatchObject({
    shared: true,
    initial: [0.2, 0.8, 0.4, 1],
    mixed: [
      [0.1, true],
      [0.15, true],
      [0.4, false],
      [1, false],
    ],
    paused: [true, true, false, false],
    startsPaused: true,
    resumed: [false, false, false, false, false],
    afterOwner: 3,
    afterScene: 2,
    endings: Array(5).fill('stopped'),
    playable: false,
  });
});

test('settles playback failure and releases a sound when its app is destroyed during loading', async ({ page }) => {
  await openFixture(page);

  const errors: Error[] = [];

  page.on('pageerror', (error) => errors.push(error));

  await page.getByRole('button', { name: 'Unlock sound' }).click();

  await page.waitForFunction(() => window.soundFixture.context.state === 'running');

  const failure = await page.evaluate(async () => {
    const { first, tone } = window.soundFixture;
    const start = AudioBufferSourceNode.prototype.start;

    AudioBufferSourceNode.prototype.start = () => {
      throw new DOMException('Fixture start failure', 'InvalidStateError');
    };

    try {
      const result = await first.player.audio.play(tone).finished;

      return { result, instances: tone.instances.length };
    } finally {
      AudioBufferSourceNode.prototype.start = start;
    }
  });

  expect(failure).toEqual({ result: 'stopped', instances: 0 });

  let finishLoad!: () => void;
  const loading = new Promise<void>((resolve) => {
    finishLoad = resolve;
  });

  await page.route('**/vis265-pending.wav', async (route) => {
    await loading;

    await route.fulfill({ contentType: 'audio/wav', body: makeTone() });
  });

  const pending = await page.evaluateHandle(() => window.soundFixture.create('./vis265-pending.wav'));
  const requested = page.waitForRequest('**/vis265-pending.wav');
  const loadFinished = pending.evaluate(({ assets }) => assets.load('tone').catch((error: DOMException) => error.name));

  try {
    await requested;

    await pending.evaluate(({ app }) => app.destroy());

    const result = await loadFinished;

    expect(result).toBe('AbortError');
  } finally {
    finishLoad();

    await pending.dispose();
  }

  const recovered = await page.evaluate(async () => {
    const retry = await window.soundFixture.create('./vis265-pending.wav');
    const tone = await retry.assets.load('tone');
    const result = await retry.player.audio.play(tone).finished;

    retry.app.destroy();

    return result;
  });

  expect(recovered).toBe('completed');
  expect(errors).toEqual([]);
});
