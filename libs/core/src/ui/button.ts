import { computed } from '@preact/signals-core';
import { type FillInput, Rectangle, Text, type TextStyle, type TextStyleOptions } from 'pixi.js';

import { bindTextResolution } from '../app/text-resolution';
import { inject } from '../di/injector';
import { injectPointer } from '../input/inject-pointer';
import { input } from '../objects/input';
import { effect } from '../reactive/effect';

import { Panel } from './panel';
import { ButtonAccessibility } from './button-accessibility';

/** Visual state with disabled taking precedence over pressed, then hovered, then idle. */
export type ButtonState = 'idle' | 'hovered' | 'pressed' | 'disabled';

/**
 * A captioned button with a focus ring and support for pointer, keyboard, and screen reader activation.
 * Only the topmost modal's buttons are reachable while it is open. Tab continues into the surrounding page.
 */
export class Button extends Panel {
  private readonly pointer = injectPointer();
  private readonly registerAccessibility = inject(ButtonAccessibility);
  private readonly hit = new Rectangle();
  private readonly caption = this.display.addChild(new Text({ anchor: 0.5 }));
  private readonly armed = new Set<number>();

  private released = false;

  /** Intrinsic and standalone width in logical units. Defaults to 160. */
  override readonly width = input(160);
  /** Intrinsic and standalone height in logical units. Defaults to 44. */
  override readonly height = input(44);
  /** Required caption displayed at the center of the button. */
  readonly label = input.required<string>();
  /**
   * Name read by assistive technology. Supply a descriptive name for an icon such as “×”.
   * Defaults to the current `label`.
   */
  readonly accessibleName = input<string | undefined>(undefined);
  /** Caption style. Defaults to white text at 16 logical pixels. */
  readonly textStyle = input<TextStyle | TextStyleOptions>({ fill: 0xffffff, fontSize: 16 });
  /** Runs after an enabled pointer tap, Enter or Space activation, or assistive technology click. */
  readonly onTap = input.required<() => void>();
  /** Blocks activation, skips the button in Tab order, and changes the cursor and fill. Defaults to false. */
  readonly disabled = input(false);
  /** Fill while hovered. Defaults to 0x324d69. */
  readonly hoverFill = input<FillInput>(0x324d69);
  /** Fill while pressed. Defaults to 0x152438. */
  readonly pressedFill = input<FillInput>(0x152438);
  /** Fill while disabled. Defaults to 0x4d535c. */
  readonly disabledFill = input<FillInput>(0x4d535c);
  /** Visual state derived from scoped pointer input. */
  readonly state = computed<ButtonState>(() => {
    if (this.disabled.value) {
      return 'disabled';
    }

    if (this.pointer.pressed.value) {
      return 'pressed';
    }

    return this.pointer.hovered.value ? 'hovered' : 'idle';
  });

  /** Creates the owned caption and gives the whole allocated box one hit area. */
  constructor() {
    super();
    // Pixora supplies this display's native button. Pixi accessibility stays available to other displays.
    this.display.accessible = false;
    this.display.hitArea = this.hit;
    this.display.interactiveChildren = false;
    this.scope.onDestroy(() => this.caption.destroy());
    bindTextResolution(this.caption);
  }

  /** Connects scoped pointer and accessible activation after required inputs are available. */
  override onInit(): void {
    this.registerAccessibility(this);
    this.pointer.onDrag(({ phase, pointerId }) => {
      if (phase === 'start' && !this.disabled.value) {
        this.armed.add(pointerId);
      } else if (phase === 'end') {
        this.released = this.armed.delete(pointerId);
      } else if (phase === 'cancel') {
        this.armed.delete(pointerId);
      }
    });
    this.pointer.onTap(() => {
      if (this.released && !this.disabled.value) {
        this.onTap.value();
      }
    });
  }

  /** Uses the fill for the current interaction state, falling back to the panel fill when idle. */
  protected override get backgroundFill(): FillInput {
    switch (this.state.value) {
      case 'disabled':
        return this.disabledFill.value;
      case 'pressed':
        return this.pressedFill.value;
      case 'hovered':
        return this.hoverFill.value;
      default:
        return super.backgroundFill;
    }
  }

  private readonly updateHitArea = effect(() => {
    const { width, height } = this.boxSize.value;

    this.hit.width = width;
    this.hit.height = height;
    this.caption.position.set(width / 2, height / 2);
  });

  private readonly updateCaption = effect(() => {
    this.caption.text = this.label.value;
    this.caption.style = this.textStyle.value;
  });

  private readonly updateDisabled = effect(() => {
    const disabled = this.disabled.value;

    this.display.cursor = disabled ? 'default' : 'pointer';

    if (disabled) {
      this.armed.clear();
    }
  });
}
