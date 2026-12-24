import type { APIRoute } from 'astro';

import icon192 from '../../../../../assets/brand/icon-192.png?url';
import icon512 from '../../../../../assets/brand/icon-512.png?url';
import maskableIcon from '../../../../../assets/brand/icon-maskable-512.png?url';
import { sitePath } from '../navigation';

export const GET: APIRoute = () =>
  Response.json({
    name: 'Pixora Docs',
    start_url: sitePath(),
    display: 'browser',
    background_color: '#071220',
    theme_color: '#071220',
    icons: [
      { src: icon192, sizes: '192x192', type: 'image/png' },
      { src: icon512, sizes: '512x512', type: 'image/png' },
      { src: maskableIcon, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  });
