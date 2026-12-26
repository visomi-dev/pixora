import { Container, GameObject, injectPointer, Rectangle, signal } from 'pixora';

import { WIDTH } from '../shared/settings';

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

      if (phase === 'end' || phase === 'cancel') {
        this.pilot = undefined;
        this.target.value = undefined;
      } else {
        this.target.value = viewport.x;
      }
    });
  }
}
