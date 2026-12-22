import { defineObject, defineScene, EventBus, inject, injectPointer, Input, onInit, TextObject } from 'pixora';

type PlayEvents = { fire: { source: 'keyboard' | 'pointer' } };

const FireButton = defineObject(TextObject, (host) => {
  const pointer = injectPointer();
  const bus = inject<EventBus<PlayEvents>>(EventBus);

  onInit(() => {
    pointer.onTap(() => bus.emit('fire', { source: 'pointer' }), host.scope);
  });

  return {};
});

export const Play = defineScene((host) => {
  const keyboard = inject(Input).keyboard;
  const bus = inject<EventBus<PlayEvents>>(EventBus);

  onInit(() => {
    host.add(FireButton, { inputs: { text: 'Fire' } });

    keyboard.onDown((code) => {
      if (code === 'Space') {
        bus.emit('fire', { source: 'keyboard' });
      }
    }, host.scope);

    bus.on('fire', ({ source }) => console.log(`Fired with ${source}`), host.scope);
  });
});
