import { expect, type Locator, type Page, test } from '@playwright/test';

type AudioProbeWindow = typeof window & {
  workbenchSignal: () => number;
  workbenchContexts: number;
};

async function installAnalyser(page: Page) {
  await page.addInitScript(() => {
    const Context = window.AudioContext;
    const samples = new Float32Array(2048);

    let analyser: AnalyserNode | undefined;

    const probe = window as AudioProbeWindow;

    probe.workbenchContexts = 0;
    window.AudioContext = class extends Context {
      constructor() {
        super();
        probe.workbenchContexts++;
      }
    };

    const connect = AudioNode.prototype.connect;

    AudioNode.prototype.connect = function (this: AudioNode, destination: AudioNode, output?: number, input?: number) {
      if (destination === this.context.destination) {
        analyser = this.context.createAnalyser();
        Reflect.apply(connect, this, [analyser, 0, 0]);
      }

      return Reflect.apply(connect, this, [destination, output ?? 0, input ?? 0]) as AudioNode;
    } as typeof connect;

    probe.workbenchSignal = () => {
      if (!analyser) {
        return 0;
      }

      analyser.getFloatTimeDomainData(samples);

      return Math.max(...samples.map(Math.abs));
    };
  });
}

async function activate(page: Page, button: Locator, touch = false) {
  await expect(button).toBeVisible();

  const bounds = await button.boundingBox();

  if (!bounds) {
    throw new Error('Missing sound control bounds');
  }

  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + bounds.height / 2;

  if (touch) {
    await page.touchscreen.tap(x, y);
  } else {
    await page.mouse.click(x, y);
  }
}

test.beforeEach(async ({ page }) => {
  await installAnalyser(page);

  await page.goto('./');

  await activate(page, page.getByRole('button', { name: 'Sound', exact: true }));

  await expect(page.getByRole('status')).toHaveText('Ready');

  const contexts = await page.evaluate(() => (window as AudioProbeWindow).workbenchContexts);

  expect(contexts).toBe(0);
});

test('keyboard plays and completes a buffered tone', async ({ page }) => {
  await page.getByRole('button', { name: 'Play tone' }).press('Enter');

  await expect
    .poll(() => page.evaluate(() => (window as AudioProbeWindow).workbenchSignal()), { intervals: [20, 35, 50] })
    .toBeGreaterThan(0.02);

  await expect(page.getByRole('status')).toHaveText('Tone completed');
});

test('loop output responds to volume, mute, modal pause, resume and stop', async ({ browserName, page }) => {
  const loop = page.getByRole('button', { name: 'Loop tone' });

  await activate(page, loop, browserName === 'webkit');

  const peak = () => page.evaluate(() => (window as AudioProbeWindow).workbenchSignal());

  await expect(page.getByRole('status')).toHaveText('Looping tone');

  await expect.poll(peak).toBeGreaterThan(0.09);

  await activate(page, page.getByRole('button', { name: 'Volume 100%' }));

  await expect(page.getByRole('button', { name: 'Volume 50%' })).toBeVisible();

  await expect.poll(peak).toBeLessThan(0.075);

  await expect.poll(peak).toBeGreaterThan(0.04);

  await activate(page, page.getByRole('button', { name: 'Mute sound' }));

  await expect.poll(peak).toBeLessThan(0.002);

  await activate(page, page.getByRole('button', { name: 'Unmute sound' }));

  await expect.poll(peak).toBeGreaterThan(0.04);

  await activate(page, page.getByRole('button', { name: 'Pause sound' }));

  await expect(page.getByRole('button', { name: 'Stop sound' })).toHaveCount(0);

  await expect.poll(peak).toBeLessThan(0.002);

  await activate(page, page.getByRole('button', { name: 'Resume sound' }));

  await expect.poll(peak).toBeGreaterThan(0.04);

  await activate(page, page.getByRole('button', { name: 'Stop sound' }));

  await expect.poll(peak).toBeLessThan(0.002);

  await expect(page.getByRole('status')).toHaveText('Loop stopped');
});
