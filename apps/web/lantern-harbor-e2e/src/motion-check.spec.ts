import { expect, type Page, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

async function openMotionCheck(page: Page, permission: 'granted' | 'denied') {
  await page.addInitScript((result) => {
    const requestPermission = async () => {
      const fromTap = navigator.userActivation.isActive;

      document.documentElement.dataset['motionTap'] = String(fromTap);

      return fromTap ? result : 'denied';
    };

    Object.defineProperty(DeviceMotionEvent, 'requestPermission', { value: requestPermission });
    Object.defineProperty(DeviceOrientationEvent, 'requestPermission', { value: requestPermission });

    // Keep real platform samples from overwriting the readings supplied by this test.
    for (const type of ['devicemotion', 'deviceorientation']) {
      window.addEventListener(
        type,
        (event) => {
          if (event.isTrusted) {
            event.stopImmediatePropagation();
          }
        },
        { capture: true },
      );
    }
  }, permission);

  await page.goto('./motion-check.html');

  await expect(page.getByRole('heading', { name: 'iPhone motion check' })).toBeVisible();

  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex');

  await expect(page.getByRole('status')).toContainText('Supported');

  await expect(page.getByRole('status')).toContainText('Prompt');

  await expect(page.getByRole('status')).toContainText('Inactive');

  await expect(page.getByRole('button', { name: 'Stop' })).toBeDisabled();

  await expect(page.locator('html')).not.toHaveAttribute('data-motion-tap', /.+/);
}

async function movePhone(page: Page, direction: number) {
  await page.evaluate((sign) => {
    // WebKit exposes the motion API but does not allow constructing these sensor events.
    window.dispatchEvent(
      Object.assign(new Event('devicemotion'), {
        acceleration: { x: sign, y: 2, z: 3 },
        accelerationIncludingGravity: { x: 4, y: 5, z: 6 },
        rotationRate: { alpha: 7, beta: 8, gamma: 9 },
      }),
    );
    window.dispatchEvent(
      Object.assign(new Event('deviceorientation'), { alpha: 10, beta: 20 * sign, gamma: 30 * sign }),
    );

    return new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  }, direction);
}

test('starts on a native tap, renders motion readings and tilt, and freezes readings on Stop', async ({ page }) => {
  await openMotionCheck(page, 'granted');

  const canvas = page.locator('#tilt canvas');
  const restingDot = await canvas.screenshot();

  await movePhone(page, -1);

  await expect(page.locator('#acceleration')).toHaveText('x — y — z —');

  await page.getByRole('button', { name: 'Start' }).tap();

  await expect(page.locator('html')).toHaveAttribute('data-motion-tap', 'true');

  await expect(page.getByRole('status')).toContainText('Granted');

  await expect(page.getByRole('status')).toContainText('Active');

  await movePhone(page, 1);

  await expect(page.locator('#acceleration')).toHaveText('x 1.00 y 2.00 z 3.00');

  await expect(page.locator('#gravity')).toHaveText('x 4.00 y 5.00 z 6.00');

  await expect(page.locator('#rotation')).toHaveText('α 7.00 β 8.00 γ 9.00');

  await expect(page.locator('#orientation')).toHaveText('α 10.00 β 20.00 γ 30.00');

  const tiltedDot = await canvas.screenshot();

  expect(tiltedDot.equals(restingDot)).toBe(false);

  await page.getByRole('button', { name: 'Stop' }).tap();

  await expect(page.getByRole('status')).toContainText('Inactive');

  await movePhone(page, -1);

  await expect(page.locator('#acceleration')).toHaveText('x 1.00 y 2.00 z 3.00');

  await expect(page.locator('#orientation')).toHaveText('α 10.00 β 20.00 γ 30.00');

  const stoppedDot = await canvas.screenshot();

  expect(stoppedDot.equals(tiltedDot)).toBe(true);
});

test('explains how to retry after permission is denied and leaves the sensors inactive', async ({ page }) => {
  await openMotionCheck(page, 'denied');

  const start = page.getByRole('button', { name: 'Start' });

  await start.tap();

  await expect(page.locator('html')).toHaveAttribute('data-motion-tap', 'true');

  await expect(page.getByRole('status')).toContainText('Motion permission denied. On iOS, quit and reopen Safari');

  await expect(page.getByRole('status')).toContainText('Inactive');

  await expect(page.getByRole('button', { name: 'Stop' })).toBeDisabled();

  await expect(start).toBeEnabled();

  await movePhone(page, 1);

  await expect(page.locator('#acceleration')).toHaveText('x — y — z —');

  await expect(page.locator('#orientation')).toHaveText('α — β — γ —');
});
