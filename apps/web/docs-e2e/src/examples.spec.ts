import { expect, type FrameLocator, type Locator, type Page, test } from '@playwright/test';

const guides = {
  'first-game': 'first-game',
  signals: 'signals',
  objects: 'objects',
  'input-and-events': 'input-and-events',
  'scenes-and-overlays': 'scenes',
  layout: 'layout',
  'assets-and-tweens': 'assets-and-tweens',
  sound: 'sound',
  'optional-3d': 'optional-3d',
} as const;

function embed(page: Page, name: string) {
  const stage = page.locator(`.sample-stage[data-example="${name}"]`);
  const sample = page.locator('figure.code').filter({ has: stage });
  const iframe = stage.locator('iframe');

  return { sample, stage, iframe, frame: iframe.contentFrame() };
}

async function openGuide(page: Page, guide: keyof typeof guides) {
  await page.goto(`./guides/${guide}/`);

  const example = embed(page, guides[guide]);

  await example.stage.scrollIntoViewIfNeeded();

  return example;
}

async function ready(frame: FrameLocator) {
  await expect(frame.locator('body')).toHaveAttribute('data-state', 'ready');

  await expect(frame.locator('#loader')).toBeHidden();
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;

    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      const text = document.body.dataset['drawnText'] ?? '';

      if (!text.split('|').includes(value)) {
        document.body.dataset['drawnText'] = `${text}|${value}`;
      }

      return fillText.call(this, value, ...args);
    };

    const viewportWidth = 320;
    const viewportHeight = 180;

    function readSprite(gl: WebGLRenderingContext | WebGL2RenderingContext, pilot: boolean) {
      const { drawingBufferWidth: width, drawingBufferHeight: height } = gl;
      const fitWidth = Math.min(width, (height * viewportWidth) / viewportHeight);
      const y = pilot ? height / 2 - (fitWidth * 10) / viewportWidth : height / 2;
      const row = new Uint8Array(4 * width);

      gl.readPixels(0, Math.floor(y), width, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);

      let left = -1;
      let right = -1;

      for (let x = 0; x < width; x++) {
        const blue = row[x * 4 + 2];
        const green = row[x * 4 + 1];
        const found = pilot ? green > 160 && blue > 110 : blue > 220 && green > 120;

        if (found) {
          left = left < 0 ? x : left;
          right = x;
        }
      }

      if (left < 0) {
        return;
      }

      // The pilot sprite is 48px wide and anchored at its left edge.
      const point = pilot ? (left + right) / 2 : left;

      return ((point - (width - fitWidth) / 2) * viewportWidth) / fitWidth - (pilot ? 24 : 0);
    }

    for (const renderer of [WebGLRenderingContext, WebGL2RenderingContext]) {
      const clear = renderer.prototype.clear;
      const draw = renderer.prototype.drawElements;

      renderer.prototype.clear = function (...args: Parameters<typeof clear>) {
        const { dataset } = document.body;

        dataset['draws'] = String(Number(dataset['draws'] ?? 0) + 1);

        clear.apply(this, args);
      };

      renderer.prototype.drawElements = function (...args: Parameters<typeof draw>) {
        draw.apply(this, args);

        const { dataset } = document.body;
        const name = dataset['example'];

        if (name !== 'first-game' && name !== 'assets-and-tweens') {
          return;
        }

        const pilot = name === 'assets-and-tweens';
        const position = readSprite(this, pilot);

        if (position === undefined) {
          return;
        }

        dataset['spriteX'] = String(position);

        if (pilot && dataset['state'] === 'ready') {
          dataset['firstVisibleX'] ??= dataset['spriteX'];
        }

        if (!(dataset['captureNext'] === '')) {
          return;
        }

        dataset['firstX'] = dataset['spriteX'];
        delete dataset['captureNext'];
      };
    }

    const start = AudioBufferSourceNode.prototype.start;

    AudioBufferSourceNode.prototype.start = function (...args: Parameters<typeof start>) {
      if (this.buffer && this.buffer.length > 1) {
        const { dataset } = document.body;

        dataset['audioStarts'] = String(Number(dataset['audioStarts'] ?? 0) + 1);
      }

      return start.apply(this, args);
    };
  });
});

async function checkExample(frame: FrameLocator, guide: keyof typeof guides, touch: boolean) {
  await ready(frame);

  const body = frame.locator('body');
  const canvas = frame.locator('canvas');

  if (guide === 'signals') {
    await expect(frame.getByRole('log')).toHaveText(/Score 0 · Lives 3\s+Score 10 · Lives 2/);

    await expect(canvas).toHaveCount(0);

    return;
  }

  await expect(canvas).toBeVisible();

  await expect(body).toHaveAttribute('data-draws', /[1-9]/);

  switch (guide) {
    case 'layout': {
      await expect(body).toHaveAttribute('data-drawn-text', /Score: 0/);

      const add = frame.getByRole('button', { name: 'Add point' });

      const buttonBounds = await add.boundingBox();
      const canvasBounds = await canvas.boundingBox();
      const position = {
        x: buttonBounds!.x - canvasBounds!.x + buttonBounds!.width / 2,
        y: buttonBounds!.y - canvasBounds!.y + buttonBounds!.height / 2,
      };

      await (touch ? canvas.tap({ position }) : canvas.click({ position }));

      await expect(body).toHaveAttribute('data-drawn-text', /Score: 1/);

      break;
    }
    case 'input-and-events': {
      const hint = frame.getByText('Tap Fire or press Space');
      const log = frame.getByRole('log');

      await expect(hint).toBeVisible();

      await expect(log).toBeEmpty();

      const bounds = await canvas.boundingBox();
      const { width, height } = bounds!;
      const scale = Math.min(width / 144, height / 80);
      const position = { x: (width - 144 * scale) / 2 + 20 * scale, y: (height - 80 * scale) / 2 + 16 * scale };

      await (touch ? canvas.tap({ position }) : canvas.click({ position }));

      await expect(log).toHaveText('Fired with button');

      await expect(hint).toBeHidden();

      await canvas.press('Space');

      await expect(log).toHaveText(/Fired with button\s+Fired with keyboard/);

      break;
    }
    case 'scenes-and-overlays': {
      await expect(body).toHaveAttribute('data-drawn-text', /Wave 1/);

      const before = await canvas.screenshot();

      await frame.getByRole('button', { name: 'Pause' }).click();

      await expect(body).toHaveAttribute('data-drawn-text', /Paused/);

      const paused = await canvas.screenshot();

      expect(paused).not.toEqual(before);

      await frame.getByRole('button', { name: 'Resume' }).click();

      await expect(frame.getByRole('button', { name: 'Pause' })).toBeEnabled();

      const resumed = await canvas.screenshot();

      expect(resumed).toEqual(before);

      break;
    }
    case 'assets-and-tweens':
      await expect(frame.getByRole('button', { name: 'Replay' })).toBeEnabled();

      await expect(frame.getByRole('button', { name: /Pause|^Play$/ })).toHaveCount(0);

      await expectPilotX(body, 'data-first-visible-x', 24);

      await expectPilotX(body, 'data-sprite-x', 160);

      break;
    case 'sound':
      await expect(frame.getByText('Tap here to play the sound')).toBeVisible();

      await expect(body).not.toHaveAttribute('data-audio-starts');

      await frame.getByRole('button', { name: 'Tap to play' }).press('Enter');

      await expect(body).toHaveAttribute('data-audio-starts', '1');

      await (touch ? canvas.tap() : canvas.click());

      await expect(body).toHaveAttribute('data-audio-starts', '2');

      await expect(frame.getByText('Tap here to play the sound')).toBeVisible();

      break;
    case 'first-game':
    case 'objects':
    case 'optional-3d':
      break;
  }
}

async function expectPilotX(body: Locator, attribute: string, target: number) {
  await expect
    .poll(async () => {
      const value = await body.getAttribute(attribute);

      return value ? Math.abs(Number(value) - target) : Infinity;
    })
    .toBeLessThan(3);
}

async function selectForm(sample: Locator, form: string) {
  if (form === 'class/') {
    await sample.getByRole('button', { name: 'Class', exact: true }).click();
  }
}

for (const [guide, name] of Object.entries(guides) as [keyof typeof guides, string][]) {
  const forms = name === 'signals' || name === 'optional-3d' ? [''] : ['function/', 'class/'];

  test(`runs the ${guide} guide example`, async ({ page, hasTouch }) => {
    const errors: string[] = [];

    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });
    page.on('requestfailed', (request) => errors.push(request.url()));
    page.on('response', (response) => {
      if (response.status() >= 400) {
        errors.push(`${response.status()} ${response.url()}`);
      }
    });

    const { sample, stage, iframe, frame } = await openGuide(page, guide);

    for (const form of forms) {
      await selectForm(sample, form);

      await stage.scrollIntoViewIfNeeded();

      await expect(iframe).toHaveAttribute('src', new RegExp(`/examples/${name}/${form}$`));

      await expect(frame.locator('meta[name=robots]')).toHaveAttribute('content', 'noindex');

      await checkExample(frame, guide, hasTouch);
    }

    expect(errors).toEqual([]);
  });
}

test('loads near the viewport and follows the code form from another tab', async ({ page, context }) => {
  await page.setViewportSize({ width: 360, height: 600 });

  const requests: string[] = [];

  page.on('request', (request) => {
    if (request.isNavigationRequest() && request.url().includes('/examples/')) {
      requests.push(request.url());
    }
  });

  await page.goto('./guides/');

  await page
    .getByRole('main')
    .getByRole('link', { name: /Layout/ })
    .click();

  const { stage, iframe, frame } = embed(page, 'layout');

  await expect(page.locator('html')).toHaveAttribute('data-docs-ready');

  const bounds = await iframe.boundingBox();

  expect(bounds!.y).toBeGreaterThan(800);
  const src = await iframe.getAttribute('src');

  expect(src).toBeNull();
  expect(requests).toEqual([]);

  await stage.evaluate((element) => window.scrollBy({ top: element.getBoundingClientRect().top - innerHeight - 150 }));

  await expect(iframe).toHaveAttribute('src', /\/function\/$/);

  await stage.scrollIntoViewIfNeeded();

  await ready(frame);

  const historyLength = await page.evaluate(() => history.length);
  const other = await context.newPage();

  await other.goto('./guides/layout/');

  await embed(other, 'layout').sample.getByRole('button', { name: 'Class', exact: true }).click();

  await other.close();

  await expect(page.locator('html')).toHaveAttribute('data-form', 'class');

  await expect(iframe).toHaveAttribute('src', /\/class\/$/);

  await ready(frame);

  const current = await iframe.boundingBox();

  expect(current!.height).toBe(bounds!.height);
  const currentHistoryLength = await page.evaluate(() => history.length);

  expect(currentHistoryLength).toBe(historyLength);

  await page.goBack();

  await expect(page).toHaveURL(/\/guides\/$/);
});

test('restart reloads the sample, resets its score, and keeps focus', async ({ page }) => {
  const { frame } = await openGuide(page, 'layout');
  const restart = frame.getByRole('button', { name: 'Restart' });
  const body = frame.locator('body');

  await ready(frame);

  await frame.getByRole('button', { name: 'Add point' }).press('Enter');

  await expect(body).toHaveAttribute('data-drawn-text', /Score: 1/);

  const historyLength = await page.evaluate(() => history.length);

  await Promise.all([
    page.waitForEvent('framenavigated', (navigated) => navigated.url().includes('/examples/layout/')),
    restart.press('Enter'),
  ]);

  await ready(frame);

  await expect(restart).toBeFocused();

  await expect(body).toHaveAttribute('data-drawn-text', /Score: 0/);

  await expect(body).not.toHaveAttribute('data-drawn-text', /Score: 1/);

  const currentHistoryLength = await page.evaluate(() => history.length);

  expect(currentHistoryLength).toBe(historyLength);
});

test('holds animation off screen and resumes with the same state and a normal delta', async ({ page }) => {
  const { frame, iframe, stage } = await openGuide(page, 'first-game');
  const body = frame.locator('body');

  await ready(frame);

  await expect
    .poll(() => body.evaluate((element) => Number(element.getAttribute('data-sprite-x'))))
    .toBeGreaterThan(26);

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));

  await expect(iframe).not.toBeInViewport();

  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );

  const draws = await body.getAttribute('data-draws');
  const position = await body.getAttribute('data-sprite-x');
  const start = await page.evaluate(() => performance.now());

  // Let the real clock advance past Pixi's maximum frame delta while the animation is held.
  await page.waitForFunction((time) => performance.now() - time > 250, start);

  await expect(body).toHaveAttribute('data-draws', draws!);

  await body.evaluate((element) => element.setAttribute('data-capture-next', ''));

  await stage.scrollIntoViewIfNeeded();

  await expect(body).toHaveAttribute('data-first-x', /\d/);

  const first = await body.getAttribute('data-first-x');

  expect(Math.abs(Number(first) - Number(position))).toBeLessThan(3);

  await expect(body).not.toHaveAttribute('data-draws', draws!);
});

test('reduced motion holds the first drawing until Play', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const { frame } = await openGuide(page, 'first-game');
  const body = frame.locator('body');
  const play = frame.getByRole('button', { name: 'Play', exact: true });

  await ready(frame);

  await expect(play).toBeEnabled();

  await expect(body).toHaveAttribute('data-sprite-x', /\d/);

  const draws = await body.getAttribute('data-draws');
  const start = await page.evaluate(() => performance.now());

  await page.waitForFunction((time) => performance.now() - time > 150, start);

  await expect(body).toHaveAttribute('data-draws', draws!);

  await play.press('Enter');

  await expect(frame.getByRole('button', { name: 'Pause' })).toBeEnabled();

  await expect(body).not.toHaveAttribute('data-draws', draws!);
});

test('shows the start of the tween after loading in a short landscape viewport', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 150 });

  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });

  await page.route('**/pilot.*.png', async (route) => {
    await held;

    await route.continue();
  });

  await page.goto('./guides/assets-and-tweens/');

  const { stage, frame } = embed(page, 'assets-and-tweens');

  await stage.evaluate((element) =>
    window.scrollBy({ top: element.getBoundingClientRect().top - innerHeight + 24, behavior: 'instant' }),
  );

  await expect(frame.getByRole('button', { name: 'Replay' })).toBeAttached();

  await expect(frame.locator('body')).not.toHaveAttribute('data-state');

  await stage.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));

  try {
    await expect(frame.locator('#loader')).toHaveCSS('opacity', '1');
  } finally {
    release();
  }

  await ready(frame);

  await expectPilotX(frame.locator('body'), 'data-first-visible-x', 24);

  await expectPilotX(frame.locator('body'), 'data-sprite-x', 160);
});

test('plays the held tween once and Replay restores the reduced-motion starting pose', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  const { frame } = await openGuide(page, 'assets-and-tweens');
  const body = frame.locator('body');
  const play = frame.getByRole('button', { name: 'Play', exact: true });
  const replay = frame.getByRole('button', { name: 'Replay' });

  await ready(frame);

  await expectPilotX(body, 'data-sprite-x', 24);

  await play.press('Enter');

  await expect(play).toBeHidden();

  await expect(replay).toBeFocused();

  await expectPilotX(body, 'data-sprite-x', 160);

  await Promise.all([
    page.waitForEvent('framenavigated', (navigated) => navigated.url().includes('/examples/assets-and-tweens/')),
    replay.press('Enter'),
  ]);

  await ready(frame);

  await expect(play).toBeEnabled();

  await expectPilotX(body, 'data-sprite-x', 24);
});

test('shows an error when WebGL is disabled', async ({ page }) => {
  await page.addInitScript(() => {
    const context = HTMLCanvasElement.prototype.getContext;

    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof context>) {
      return args[0].startsWith('webgl') ? null : context.apply(this, args);
    } as typeof context;
  });

  const { frame } = await openGuide(page, 'first-game');

  await expect(frame.getByText('WebGL is unavailable. This example needs WebGL.')).toBeVisible();

  await expect(frame.locator('#loader')).toBeHidden();
});

test('fits live examples at 320px and 360px', async ({ page }) => {
  const { frame } = await openGuide(page, 'scenes-and-overlays');

  await ready(frame);

  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 720 });

    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    await expect.poll(() => frame.locator('html').evaluate((root) => root.scrollWidth - root.clientWidth)).toBe(0);

    await expect(frame.getByRole('button', { name: 'Restart' })).toHaveCSS('min-height', '44px');
  }
});

test('allows vertical touch gestures to start on the canvas', async ({ page, browserName }) => {
  await page.setViewportSize({ width: 360, height: 640 });

  const { frame, iframe } = await openGuide(page, 'layout');

  await ready(frame);

  await iframe.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));

  await expect(frame.locator('canvas')).toHaveCSS('touch-action', 'pan-y');

  await verifySwipe(page, frame, browserName);
});

async function verifySwipe(page: Page, frame: FrameLocator, browser: string) {
  // WebKit's Playwright touch API supports taps. The swipe uses Chromium's CDP.
  if (browser !== 'chromium') {
    return;
  }

  const bounds = await frame.locator('canvas').boundingBox();
  const { x, y, width, height } = bounds!;
  const before = await page.evaluate(() => scrollY);
  const cdp = await page.context().newCDPSession(page);
  const point = { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };

  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });

  for (let distance = 20; distance <= 120; distance += 20) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ ...point, y: point.y - distance }],
    });
  }

  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });

  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(before);

  await cdp.detach();
}

test('replaces the loader if an example cannot load its asset', async ({ page }) => {
  await page.route('**/*.gltf', (route) => route.abort());

  const diagnostic = page.waitForEvent(
    'console',
    (message) => message.type() === 'error' && message.text().includes('Live example failed to start'),
  );

  const { frame } = await openGuide(page, 'optional-3d');

  await expect(frame.getByText('This example could not run. Try restarting it.')).toBeVisible();

  await expect(frame.locator('#loader')).toBeHidden();

  await expect(frame.getByRole('button', { name: 'Restart' })).toBeEnabled();

  await diagnostic;
});

test.describe('with JavaScript disabled', () => {
  test.use({ javaScriptEnabled: false });

  test('provides a link to the standalone example', async ({ page }) => {
    await page.goto('./guides/signals/');

    const stage = page.locator('.sample-stage');

    await expect(stage.getByRole('link', { name: 'Open the live example' })).toHaveAttribute(
      'href',
      /\/examples\/signals\/$/,
    );

    await expect(stage.locator('iframe')).toBeHidden();
  });
});
