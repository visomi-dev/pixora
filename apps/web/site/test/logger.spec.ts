import { expect, it, vi } from 'vitest';

import logger from '../src/logger';

it('logs only fixed Astro failure and warning events', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
  const destination = logger();

  try {
    for (const level of ['error', 'warn', 'info', 'debug']) {
      destination.write({ level, message: 'synthetic-private-value' });
    }

    expect(error.mock.calls).toEqual([['{"event":"site.render_failed"}']]);
    expect(warn.mock.calls).toEqual([['{"event":"site.render_warning"}']]);
    expect(info).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
  }
});
