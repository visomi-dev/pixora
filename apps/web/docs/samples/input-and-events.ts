import { EventBus, inject, injectPointer, Input, Scene, TextObject } from 'pixora';

type PlayEvents = { fire: { source: 'keyboard' | 'pointer' } };

class FireButton extends TextObject {
  readonly pointer = injectPointer();
  readonly bus = inject<EventBus<PlayEvents>>(EventBus);

  override onInit(): void {
    this.pointer.onTap(() => this.bus.emit('fire', { source: 'pointer' }), this.scope);
  }
}

export class Play extends Scene {
  readonly keyboard = inject(Input).keyboard;
  readonly bus = inject<EventBus<PlayEvents>>(EventBus);

  override onInit(): void {
    this.add(FireButton, { inputs: { text: 'Fire' } });

    this.keyboard.onDown((code) => {
      if (code === 'Space') {
        this.bus.emit('fire', { source: 'keyboard' });
      }
    }, this.scope);

    this.bus.on('fire', ({ source }) => console.log(`Fired with ${source}`), this.scope);
  }
}
