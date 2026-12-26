import { Button, defineScene, EventBus, inject, Input, onInit } from 'pixora';

type PlayEvents = { fire: { source: 'keyboard' | 'button' } };

export const Play = defineScene((host) => {
  const keyboard = inject(Input).keyboard;
  const bus = inject<EventBus<PlayEvents>>(EventBus);

  onInit(() => {
    host.add(Button, {
      inputs: { label: 'Fire', width: 96, onTap: () => bus.emit('fire', { source: 'button' }) },
    });

    keyboard.onDown((code) => {
      if (code === 'Space') {
        bus.emit('fire', { source: 'keyboard' });
      }
    }, host.scope);

    bus.on('fire', ({ source }) => console.log(`Fired with ${source}`), host.scope);
  });
});
