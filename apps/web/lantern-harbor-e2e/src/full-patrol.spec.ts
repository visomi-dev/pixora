import { expect, type Locator, type Page, test } from '@playwright/test';

import { dragTouch } from './fixtures/drag-touch';
import { harborHeight, harborWidth, observePatrolText, readPatrolFrame } from './fixtures/patrol-view';

type Pilot = {
  confirm: (button: Locator) => Promise<void>;
  steer: (x: number | undefined, ship: number | undefined, frameMs: number) => Promise<void>;
  release: () => Promise<void>;
};

function keyboardPilot(page: Page): Pilot {
  let direction: 'ArrowLeft' | 'ArrowRight' | undefined;
  let firing = false;

  return {
    confirm: () => page.keyboard.press('Enter'),
    async steer(x, ship, frameMs) {
      if (!firing) {
        await page.keyboard.down('Space');

        firing = true;
      }

      const offset = x === undefined || ship === undefined ? 0 : x - ship;
      const tolerance = Math.max(5, Math.min(16, frameMs * 0.16));
      const arrow = offset < 0 ? 'ArrowLeft' : 'ArrowRight';
      const next = Math.abs(offset) <= tolerance ? undefined : arrow;

      if (next === direction) {
        return;
      }

      if (direction) {
        await page.keyboard.up(direction);
      }

      if (next) {
        await page.keyboard.down(next);
      }

      direction = next;
    },
    async release() {
      if (direction) {
        await page.keyboard.up(direction);
      }

      await page.keyboard.up('Space');
    },
  };
}

async function touchPilot(page: Page, browserName: string): Promise<Pilot> {
  const { width, height } = page.viewportSize()!;
  const scale = Math.min(width / harborWidth, height / harborHeight);
  const left = (width - harborWidth * scale) / 2;
  const top = (height - harborHeight * scale) / 2;
  const send = await dragTouch(page, browserName);
  const dragY = top + 400 * scale;
  let finger: number | undefined;

  return {
    async confirm(button) {
      const box = await button.boundingBox();

      if (!box) {
        throw new Error('The patrol button has no visible bounds.');
      }

      await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    },
    async steer(x) {
      const next = Math.round(left + (x ?? harborWidth / 2) * scale);

      if (next === finger) {
        return;
      }

      await send(finger === undefined ? 'touchStart' : 'touchMove', next, dragY);

      finger = next;
    },
    async release() {
      if (finger !== undefined) {
        await send('touchEnd', finger, dragY);
      }
    },
  };
}

async function createPilot(page: Page, browserName: string, hasTouch: boolean): Promise<Pilot> {
  if (!hasTouch) {
    return keyboardPilot(page);
  }

  await page.addInitScript(() => {
    // Supply the iPhone touch-point count that Playwright's WebKit emulation omits.
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 });
  });

  return touchPilot(page, browserName);
}

async function flyPatrol(page: Page, pilot: Pilot): Promise<void> {
  let previous: Awaited<ReturnType<typeof readPatrolFrame>> | undefined;
  let reference: typeof previous;

  while (true) {
    const frame = await readPatrolFrame(page);

    if (frame.result) {
      break;
    }

    const target = frame.target;
    const before = reference?.target;
    let aim = target?.x;

    if (target && target.shard === before?.shard) {
      const drop = target.y - before.y;
      const drift = target.x - before.x;

      // Lead the lowest threat by its sideways drift while the next shot travels up to it.
      if (drop >= 3 && drop <= 22 && Math.abs(drift) <= 24) {
        const fallBeforeImpact = (572 - target.y) * 0.13 + 8;

        aim = target.x + Math.max(-30, Math.min(30, (drift / drop) * fallBeforeImpact));
      }
    }

    await pilot.steer(aim, frame.ship, frame.time - (previous?.time ?? frame.time));

    if (!reference || frame.time - reference.time >= 90) {
      reference = frame;
    }

    previous = frame;
  }

  await pilot.release();
}

for (const { name, width, height, hasTouch, deviceScaleFactor, input } of [
  { name: 'desktop', width: 1440, height: 900, hasTouch: false, deviceScaleFactor: 1, input: 'the keyboard' },
  { name: 'phone', width: 390, height: 844, hasTouch: true, deviceScaleFactor: 2, input: 'touch' },
]) {
  test.describe(name, () => {
    test.use({ viewport: { width, height }, hasTouch, isMobile: hasTouch, deviceScaleFactor });

    test(`plays a full patrol with ${input}`, async ({ page, browserName }, testInfo) => {
      // A full patrol can take several minutes when software rendering runs below the game's tick rate.
      test.setTimeout(240_000);

      const errors: string[] = [];

      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') {
          errors.push(message.text());
        }
      });

      const pilot = await createPilot(page, browserName, hasTouch);

      await observePatrolText(page);

      await page.goto('./');

      const menu = page.getByRole('button', { name: 'Start patrol', exact: true });
      const view = page.locator('html');

      await expect(page.getByLabel('Lantern Harbor', { exact: true })).toBeFocused();

      await expect(menu).toBeVisible();

      await pilot.confirm(menu);

      await expect(view).toHaveAttribute('data-patrol-waves', '1');

      await flyPatrol(page, pilot);

      await expect(view).toHaveAttribute('data-patrol-result', 'Harbor secured');

      await expect(view).toHaveAttribute('data-patrol-waves', '123');

      await expect(view).toHaveAttribute('data-patrol-score', /^[1-9]\d*$/);

      const back = page.getByRole('button', { name: 'Back to menu', exact: true });

      await expect(back).toBeVisible();

      await page.screenshot({ path: testInfo.outputPath('victory.png') });

      await pilot.confirm(back);

      await expect(menu).toBeVisible();

      expect(errors).toEqual([]);
    });
  });
}
