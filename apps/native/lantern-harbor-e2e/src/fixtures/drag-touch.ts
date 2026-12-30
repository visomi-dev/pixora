import type { Page } from '@playwright/test';

type TouchType = 'touchStart' | 'touchMove' | 'touchEnd';
type TouchPoint = { x: number; y: number; id: number };
type SendTouch = (type: TouchType, x: number, y: number) => Promise<void>;
type WebKitPage = {
  _connection: {
    toImpl: (page: Page) => {
      delegate: {
        _pageProxySession: {
          send: (
            method: 'Input.dispatchTouchEvent',
            params: { type: TouchType; touchPoints: TouchPoint[] },
          ) => Promise<void>;
        };
      };
    };
  };
};

export async function dragTouch(page: Page, browserName: string): Promise<SendTouch> {
  if (browserName === 'chromium') {
    const session = await page.context().newCDPSession(page);

    return async (type, x, y) => {
      await session.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 0 }],
      });
    };
  }

  // Playwright's public touchscreen API only taps. The local WebKit session can send a trusted drag.
  const session = (page as unknown as WebKitPage)._connection.toImpl(page).delegate._pageProxySession;

  return (type, x, y) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x: Math.round(x), y: Math.round(y), id: 0 }] });
}
