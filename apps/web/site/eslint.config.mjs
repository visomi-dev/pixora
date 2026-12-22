import { configs } from 'eslint-plugin-astro';
import playwright from 'eslint-plugin-playwright';

import baseConfig from '../../../eslint.config.mjs';

export default [
  ...baseConfig,
  ...configs.recommended,
  { ...playwright.configs['flat/recommended'], files: ['e2e/**/*.ts'] },
];
