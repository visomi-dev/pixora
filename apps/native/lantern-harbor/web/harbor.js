import { runWeb } from './pixora-web/host.mjs';

const status = document.querySelector('#status');

runWeb({
  canvas: document.querySelector('canvas'),
  status,
  wasm: './lantern-harbor.wasm',
  exports: {
    destroy: 'harbor_destroy',
  },
}).catch((error) => {
  console.error(error);
  status.textContent = 'Lantern Harbor could not start. Reload to try again.';
});
