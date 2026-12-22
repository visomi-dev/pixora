import { computed } from '@preact/signals-core';
import { type FillInput, Rectangle, Text, type TextStyle, type TextStyleOptions } from 'pixi.js';

import { bindTextResolution } from '../app/text-resolution';
import { injectPointer } from '../input/inject-pointer';
import { input } from '../objects/input';
import { effect } from '../reactive/effect';

import { Panel } from './panel';

export type ButtonState = 'idle' | 'hovered' | 'pressed' | 'disabled';

/** A pointer button with a centered caption and reactive visual states. */
export class Button extends Panel {
  private readonly pointer = injectPointer();
  private readonly hit = new Rectangle();
  private readonly caption = this.display.addChild(new Text({ anchor: 0.5 }));
  private readonly armed = new Set<number>();

  private released = false;

  override readonly width = input(160);
  override readonly height = input(44);
  readonly label = input.required<string>();
  readonly textStyle = input<TextStyle | TextStyleOptions>({ fill: 0xffffff, fontSize: 16 });
  readonly onTap = input.required<() => void>();
  readonly disabled = input(false);
  readonly hoverFill = input<FillInput>(0x324d69);
  readonly pressedFill = input<FillInput>(0x152438);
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

  constructor() {
    super();
    this.display.hitArea = this.hit;
    this.display.interactiveChildren = false;
    this.scope.onDestroy(() => this.caption.destroy());
    bindTextResolution(this.caption);
  }

  override onInit(): void {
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
