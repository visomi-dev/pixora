import { expect, it } from 'vitest';

import { installCommand, landing } from '../src/landing-copy';

it('installs the Pixora alpha alongside its PixiJS peer', () => {
  expect(installCommand).toBe('npm install pixora@next pixi.js@^8.24.0');
  expect(landing.en.stH).toContain('from npm');
  expect(landing.es.stH).toContain('desde npm');
  expect(landing.en.stP).toContain('PixiJS 8');
  expect(landing.es.stP).toContain('PixiJS 8');
});
