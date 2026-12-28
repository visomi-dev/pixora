import { expect, type Locator, type Page, test } from '@playwright/test';

const dragDistance = 64;

async function dragList(page: Page, canvas: Locator, browserName: string, x: number, y: number) {
  if (browserName === 'chromium') {
    const cdp = await page.context().newCDPSession(page);

    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true });

    // Give the gesture the same timing even if the browser processes commands slowly.
    let timestamp = (Date.now() - 100) / 1000;

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }], timestamp });

    for (let distance = 16; distance <= dragDistance; distance += 16) {
      timestamp += 0.016;

      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x, y: y - distance }],
        timestamp,
      });
    }

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [], timestamp: timestamp + 0.016 });

    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });

    await cdp.detach();
  } else {
    await page.mouse.move(x, y);

    // WebKit's mouse commands have no timestamp option. Time the native events as one flick.
    await canvas.evaluate((element) => {
      const controller = new AbortController();
      let timeStamp: number | undefined;

      function timeFlick(event: Event) {
        if (event.type === 'pointerdown') {
          timeStamp = event.timeStamp;
        }

        if (timeStamp !== undefined) {
          Object.defineProperty(event, 'timeStamp', { value: timeStamp });
          timeStamp += 16;
        }

        if (event.type === 'pointerup') {
          controller.abort();
        }
      }

      for (const type of ['pointerdown', 'pointermove', 'pointerup']) {
        element.ownerDocument.addEventListener(type, timeFlick, { capture: true, signal: controller.signal });
      }
    });

    await page.mouse.down();

    await page.mouse.move(x, y - dragDistance, { steps: 4 });

    await page.mouse.up();
  }
}

async function wheelList(page: Page, canvas: Locator, browserName: string, x: number, y: number) {
  if (browserName === 'webkit') {
    // Playwright's mobile WebKit project cannot send a native mouse wheel gesture.
    const consumed = await canvas.evaluate((element) => {
      const { left, top, width, height } = element.getBoundingClientRect();

      return !element.dispatchEvent(
        new WheelEvent('wheel', {
          clientX: left + width / 2,
          clientY: top + height / 2,
          deltaY: 56,
          bubbles: true,
          cancelable: true,
        }),
      );
    });

    expect(consumed).toBe(true);

    return;
  }

  await page.mouse.move(x, y);

  await page.mouse.wheel(0, 56);
}

test('scrolls the list by drag, Tab, and wheel', async ({ page, browserName }) => {
  await page.addInitScript(() => {
    const fillText = CanvasRenderingContext2D.prototype.fillText;

    CanvasRenderingContext2D.prototype.fillText = function (value, ...args) {
      const { dataset } = document.body;

      dataset['drawnText'] = `${dataset['drawnText'] ?? ''}|${value}`;

      return fillText.call(this, value, ...args);
    };
  });

  await page.setViewportSize({ width: 360, height: 680 });

  await page.goto('./guides/layout/');

  const stage = page.locator('.sample-stage[data-example="scroll-list"]');
  const sample = page.locator('figure.code').filter({ has: stage });
  const iframe = stage.locator('iframe');
  const frame = iframe.contentFrame();

  await iframe.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));

  await expect(frame.locator('body')).toHaveAttribute('data-state', 'ready');

  const body = frame.locator('body');
  const canvas = frame.locator('canvas');
  const region = frame.getByRole('group', { name: 'Harbor stops' });
  const first = frame.getByRole('button', { name: 'Lighthouse' });
  const second = frame.getByRole('button', { name: 'Fish Market' });
  const third = frame.getByRole('button', { name: 'Ferry Pier' });
  const last = frame.getByRole('button', { name: 'Harbor Office' });

  await expect(canvas).toHaveCSS('touch-action', 'none');

  await expect(body).toHaveAttribute('data-drawn-text', /Choose a stop/);

  await expect(last).toHaveCSS('height', '1px');

  const box = await second.boundingBox();
  const x = Math.round(box!.x + box!.width / 2);
  const y = Math.round(box!.y + box!.height / 2);

  const beforeDrag = await third.boundingBox();

  await dragList(page, canvas, browserName, x, y);

  // A displacement beyond the gesture distance proves coasting even if it has already finished.
  await expect
    .poll(() => third.boundingBox().then((bounds) => bounds!.y))
    .toBeLessThan(beforeDrag!.y - dragDistance - 8);

  await expect(body).not.toHaveAttribute('data-drawn-text', /Selected:/);

  await region.press('Home');

  await expect(last).toHaveCSS('height', '1px');

  await canvas.focus();

  await page.keyboard.press('Tab');

  await expect(region).toBeFocused();

  await page.keyboard.press('Tab');

  await expect(first).toBeFocused();

  for (let index = 0; index < 5; index++) {
    await page.keyboard.press('Tab');
  }

  await expect(last).toBeFocused();

  await expect.poll(() => last.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(35);

  await last.press('Enter');

  await expect(body).toHaveAttribute('data-drawn-text', /Selected: Harbor Office/);

  await region.press('Home');

  await expect(last).toHaveCSS('height', '1px');

  const beforeWheel = await second.boundingBox();

  await wheelList(page, canvas, browserName, x, y);

  await expect.poll(() => second.boundingBox().then((bounds) => bounds!.y)).toBeLessThan(beforeWheel!.y - 20);

  await sample.getByRole('button', { name: 'Class', exact: true }).press('Enter');

  await iframe.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));

  await expect(iframe).toHaveAttribute('src', /\/examples\/scroll-list\/class\/$/);

  await expect(frame.locator('body')).toHaveAttribute('data-state', 'ready');

  await region.press('End');

  await expect.poll(() => last.evaluate((element) => element.getBoundingClientRect().height)).toBeGreaterThan(35);
});
