import { Button, EventBus, inject, Input, Scene } from 'pixora';

type PlayEvents = { fire: { source: 'keyboard' | 'button' } };

export class Play extends Scene {
  readonly keyboard = inject(Input).keyboard;
  readonly bus = inject<EventBus<PlayEvents>>(EventBus);

  override onInit(): void {
    this.add(Button, {
      inputs: { label: 'Fire', width: 96, onTap: () => this.bus.emit('fire', { source: 'button' }) },
    });

    this.keyboard.onDown((code) => {
      if (code === 'Space') {
        this.bus.emit('fire', { source: 'keyboard' });
      }
    }, this.scope);

    this.bus.on('fire', ({ source }) => console.log(`Fired with ${source}`), this.scope);
  }
}
