import { configs } from 'eslint-plugin-astro';

import baseConfig from '../../../eslint.config.mjs';

export default [...baseConfig, ...configs.recommended];
