import { expect, test } from '@playwright/test';

test('players in separate browsers see each other move through the gateway', async ({ browser, page, baseURL }) => {
  const second = await browser.newPage({ baseURL });

  try {
    const sockets: string[] = [];

    for (const client of [page, second]) {
      client.on('websocket', (socket) => sockets.push(socket.url()));

      await client.addInitScript(() => {
        document.addEventListener('securitypolicyviolation', (event) => {
          document.documentElement.dataset['cspViolation'] = event.violatedDirective;
        });
      });
    }

    await Promise.all([page.goto('/docs/shared-world/'), second.goto('/docs/shared-world/')]);

    await Promise.all([
      page.getByRole('button', { name: 'Join room' }).click(),
      second.getByRole('button', { name: 'Join room' }).click(),
    ]);

    for (const client of [page, second]) {
      await expect(client.getByRole('status')).toHaveText('Joined plaza');

      await expect(client.locator('[data-player="other"]')).toHaveCount(1);

      await expect(client.locator('[data-world] canvas')).toBeVisible();

      await expect(client.locator('html')).not.toHaveAttribute('data-csp-violation');
    }

    expect(sockets).toHaveLength(2);

    for (const url of sockets) {
      expect(url).toMatch(/\/socket\.io\/\?EIO=4&transport=websocket/);
    }

    const firstRemote = page.locator('[data-player="other"]');
    const secondRemote = second.locator('[data-player="other"]');
    const firstPosition = await firstRemote.textContent();
    const secondPosition = await secondRemote.textContent();
    const secondCanvas = second.locator('[data-world] canvas');
    const beforeMove = await secondCanvas.screenshot();

    await page.getByLabel('Shared world game').press('ArrowRight');

    await expect(secondRemote).not.toHaveText(secondPosition!);

    await expect
      .poll(async () => {
        const afterMove = await secondCanvas.screenshot();

        return afterMove.equals(beforeMove);
      })
      .toBe(false);

    await second.getByLabel('Shared world game').press('ArrowLeft');

    await expect(firstRemote).not.toHaveText(firstPosition!);
  } finally {
    await second.close();
  }

  await expect(page.locator('[data-player="other"]')).toHaveCount(0);
});

test('accepts the Socket.IO polling handshake and preserves the engine session', async ({ request }) => {
  const endpoint = '/socket.io/?EIO=4&transport=polling';
  const handshake = await request.get(endpoint);

  await expect(handshake).toBeOK();

  const opened = await handshake.text();
  const { sid } = JSON.parse(opened.slice(1)) as { sid: string };

  expect(opened[0]).toBe('0');

  const session = `${endpoint}&sid=${sid}`;
  const connect = await request.post(session, { data: '40', headers: { 'content-type': 'text/plain' } });

  await expect(connect).toBeOK();

  const response = await request.get(session);
  const body = await response.text();

  expect(body).toMatch(/^40\{/);
});
