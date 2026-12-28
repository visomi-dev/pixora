import { validateMinFontSize } from '../layout/fit-text';
import { labelMinFontSizes } from '../layout/measure-display';
import { input } from '../objects/input';
import { TextObject } from '../objects/pixi-objects';
import { effect } from '../reactive/effect';

/** Styled text that wraps when a layout slot supplies its width. */
export class Label extends TextObject {
  /**
   * Smallest font size allowed when fitting text to its layout slot. The style size is the maximum.
   * The input has an effect only on explicitly sized layout axes. A Label outside layout uses its style size.
   * Requires Pixora `1.0.0-beta.1` or later.
   */
  readonly minFontSize = input<number | undefined>(undefined);

  /** Creates owned text and opts it into wrapping when layout supplies a width. */
  constructor() {
    super();
    effect(() => {
      labelMinFontSizes.set(this.display, validateMinFontSize(this.minFontSize.value));
    });
  }
}
