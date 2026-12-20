import { Container, Rectangle } from 'pixi.js';
import { GameObject, injectPointer, signal } from 'pixora';

import { WIDTH } from './settings.js';

export class DragToSteer extends GameObject<Container> {
  private readonly pointer = injectPointer();

  private pilot?: number;

  readonly target = signal<number | undefined>(undefined);

  constructor() {
    super(new Container());
    this.display.hitArea = new Rectangle(0, 105, WIDTH, 533);
  }

  override onInit(): void {
    this.pointer.onDrag(({ phase, pointerId, viewport }) => {
      if (phase === 'start' && this.pilot === undefined) {
        this.pilot = pointerId;
      }

      if (!(this.pilot === pointerId)) {
        return;
      }

      this.target.value = phase === 'start' || phase === 'move' ? viewport.x : undefined;

      if (this.target.value === undefined) {
        this.reset();
      }
    });
  }

  read(): number | undefined {
    if (this.pointer.pressed.value) {
      return this.target.value;
    }

    this.reset();

    return undefined;
  }

  reset(): void {
    this.pilot = undefined;
    this.target.value = undefined;
  }
}
