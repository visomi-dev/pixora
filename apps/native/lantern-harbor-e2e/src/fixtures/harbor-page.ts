import { expect, type Page } from '@playwright/test';

export const harborWidth = 420;
export const harborHeight = 740;

type Bounds = readonly [x: number, y: number, width: number, height: number];

export function stageFit(width: number, height: number) {
  const scale = Math.min(width / harborWidth, height / harborHeight);

  return { scale, left: (width - harborWidth * scale) / 2, top: (height - harborHeight * scale) / 2 };
}

export function harborPage(page: Page) {
  return {
    canvas: page.getByLabel('Lantern Harbor', { exact: true }),
    status: page.getByRole('status'),
    button: (name: string) => page.getByRole('button', { name, exact: true }),
  };
}

export async function expectActions(page: Page, actions: Record<string, Bounds>) {
  const { width, height } = page.viewportSize()!;
  const { scale, left, top } = stageFit(width, height);
  const { button } = harborPage(page);

  await expect(page.getByRole('button')).toHaveCount(Object.keys(actions).length);

  for (const [name, [x, y, w, h]] of Object.entries(actions)) {
    const action = button(name);
    const expected = [left + x * scale, top + y * scale, w * scale, h * scale];

    await expect(action).toBeEnabled();

    await expect
      .poll(async () => {
        const bounds = await action.boundingBox();

        if (!bounds) {
          return Infinity;
        }

        const actual = [bounds.x, bounds.y, bounds.width, bounds.height];

        return Math.max(...actual.map((value, index) => Math.abs(value - expected[index])));
      })
      .toBeLessThan(0.1);
  }
}

export async function supplyTouchPoints(page: Page) {
  // Playwright's iPhone emulation in WebKit omits the touch-point count.
  await page.addInitScript(() => Object.defineProperty(navigator, 'maxTouchPoints', { value: 5 }));
}
