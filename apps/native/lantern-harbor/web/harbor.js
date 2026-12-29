import { runWeb } from './pixora-web/host.mjs';

const status = document.querySelector('#status');

runWeb({
  canvas: document.querySelector('canvas'),
  status,
  actions: document.querySelector('#actions'),
  wasm: './lantern-harbor.wasm',
  keyCodes: new Map(
    ['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'Escape', 'KeyP', 'Enter', 'KeyI'].map((code, i) => [code, i]),
  ),
  exports: {
    activate: 'harbor_activate',
    pointer: 'harbor_pointer',
    key: 'harbor_key',
    blur: 'harbor_blur',
    destroy: 'harbor_destroy',
  },
}).catch((error) => {
  console.error(error);
  status.textContent = 'Lantern Harbor could not start. Reload to try again.';
});
