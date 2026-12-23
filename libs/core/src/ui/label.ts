import { wrapLabels } from '../layout/measure-display';
import { TextObject } from '../objects/pixi-objects';

/** Styled text that wraps when a layout slot supplies its width. */
export class Label extends TextObject {
  /** Creates owned text and opts it into wrapping when layout supplies a width. */
  constructor() {
    super();
    wrapLabels.add(this.display);
  }
}
