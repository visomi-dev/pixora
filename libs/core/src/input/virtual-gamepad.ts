import { computed, type ReadonlySignal, signal } from '@preact/signals-core';
import { Circle, Container, Graphics } from 'pixi.js';

import { GameObject } from '../objects/game-object';
import { input } from '../objects/input';
import { ContainerObject, GraphicsObject } from '../objects/pixi-objects';
import { effect } from '../reactive/effect';

import { injectPointer, type PointerDrag } from './inject-pointer';

/** Buttons on the on-screen gamepad. */
export type GamepadButton = 'fire' | 'jump' | 'action1' | 'action2';

/** Normalized axes, direction angle in radians, and distance from center between zero and one. */
export type JoystickDirection = Readonly<{
  /** Horizontal axis, positive to the right. Zero inside the dead zone. */
  x: number;
  /** Vertical axis, positive down. Zero inside the dead zone. */
  y: number;
  /** Angle from the positive x-axis in radians. Zero inside the dead zone. */
  angle: number;
  /** Distance in joystick travel units clamped to one, including travel inside the dead zone. */
  magnitude: number;
}>;

const neutral: JoystickDirection = Object.freeze({ x: 0, y: 0, angle: 0, magnitude: 0 });
const buttons = ['fire', 'jump', 'action1', 'action2'] as const;
const buttonStyles: Record<GamepadButton, { color: number; glyph?: readonly number[] }> = {
  fire: { color: 0xb14e55 },
  jump: { color: 0x3f876b, glyph: [0, -1, 1, 0.8, -1, 0.8] },
  action1: { color: 0x4c6da1, glyph: [-0.8, -0.8, 0.8, -0.8, 0.8, 0.8, -0.8, 0.8] },
  action2: { color: 0x8865a3, glyph: [0, -1, 1, 0, 0, 1, -1, 0] },
};

function drawPad(graphics: Graphics, radius: number, color: number): void {
  graphics.clear().circle(0, 0, radius).fill({ color, alpha: 0.85 }).stroke({ color: 0x8894a6, width: 2 });
}

class Stick extends GameObject<Container> {
  private readonly pointer = injectPointer();
  private readonly position = signal(neutral);
  private readonly hit = new Circle();

  private owner?: number;

  readonly x = input(0);
  readonly y = input(0);
  readonly size = input(80);
  readonly direction = computed(() => (this.pointer.pressed.value ? this.position.value : neutral));

  constructor() {
    super(new Container());
    this.display.hitArea = this.hit;
  }

  override onInit(): void {
    const travel = computed(() => this.size.value * 0.3);
    const base = this.add(GraphicsObject, {
      inputs: { draw: (graphics) => drawPad(graphics, this.size.value / 2, 0x303e54) },
    });
    const knob = this.add(GraphicsObject, {
      inputs: {
        x: computed(() => this.direction.value.x * travel.value),
        y: computed(() => this.direction.value.y * travel.value),
        draw: (graphics) => drawPad(graphics, this.size.value * 0.2, 0xa4d5ff),
      },
    });

    base.display.eventMode = 'none';
    knob.display.eventMode = 'none';
    this.pointer.onDrag((event) => this.move(event));
  }

  private move(event: PointerDrag): void {
    if (event.phase === 'start' && this.owner === undefined) {
      this.owner = event.pointerId;
    }

    if (event.pointerId !== this.owner) {
      return;
    }

    if (event.phase === 'end' || event.phase === 'cancel') {
      this.owner = undefined;
      this.position.value = neutral;

      return;
    }

    const length = Math.hypot(event.x, event.y);
    const radius = this.size.value * 0.3;
    const magnitude = radius > 0 ? Math.min(length / radius, 1) : 0;

    this.position.value =
      magnitude > 0.3
        ? {
            x: (event.x / length) * magnitude,
            y: (event.y / length) * magnitude,
            angle: Math.atan2(event.y, event.x),
            magnitude,
          }
        : { ...neutral, magnitude };
  }

  private readonly resizeHitArea = effect(() => {
    this.hit.radius = this.size.value / 2;
  });

  private readonly release = effect(() => {
    if (this.pointer.pressed.value) {
      return;
    }

    this.owner = undefined;
    this.position.value = neutral;
  });
}

class PadButton extends GameObject<Graphics> {
  readonly x = input(0);
  readonly y = input(0);
  readonly size = input(50);
  readonly button = input.required<GamepadButton>();
  readonly pointer = injectPointer();

  constructor() {
    super(new Graphics());
  }

  private readonly draw = effect(() => {
    const { color, glyph } = buttonStyles[this.button.value];
    const pressed = this.pointer.pressed.value;
    const radius = this.size.value * 0.18;

    drawPad(this.display, this.size.value / 2, pressed ? 0xffffff : color);

    if (glyph) {
      this.display.poly(glyph.map((coordinate) => coordinate * radius));
    } else {
      this.display.circle(0, 0, radius);
    }

    this.display.fill(pressed ? color : 0xffffff);
  });
}

/**
 * A touch-friendly joystick and four buttons. Add it to a scene and position it through its x and y inputs.
 * Its child objects own the pointer listeners and reset when the scene loses input.
 *
 * @example
 * ```ts
 * import { Scene, VirtualGamepad } from 'pixora';
 *
 * class Screen extends Scene {
 *   override onInit() {
 *     const pad = this.add(VirtualGamepad, { inputs: { x: 12, y: 12 } });
 *     console.log(pad.direction.value);
 *   }
 * }
 * ```
 */
export class VirtualGamepad extends ContainerObject {
  private readonly stick = signal<Stick | undefined>(undefined);
  private readonly controls = signal<readonly PadButton[]>([]);

  /** Diameter of the joystick base in local units. Defaults to 80. */
  readonly joystickSize = input(80);
  /** Diameter of each button in local units. Defaults to 50. */
  readonly buttonSize = input(50);
  /** Current joystick axes, angle, and magnitude. */
  readonly direction = computed(() => this.stick.value?.direction.value ?? neutral);
  /** Set of buttons held by at least one pointer. */
  readonly buttonsPressed: ReadonlySignal<ReadonlySet<GamepadButton>> = computed(
    () => new Set(buttons.filter((_, index) => this.controls.value[index]?.pointer.pressed.value)),
  );

  /** Creates the joystick and buttons, with positions bound to the current size inputs. */
  override onInit(): void {
    this.stick.value = this.add(Stick, {
      inputs: {
        size: this.joystickSize,
        x: computed(() => this.joystickSize.value / 2),
        y: computed(() => this.joystickSize.value / 2),
      },
    });

    this.controls.value = buttons.map((button, index) =>
      this.add(PadButton, {
        inputs: {
          size: this.buttonSize,
          x: computed(() => this.joystickSize.value + 12 + this.buttonSize.value * (0.5 + (index % 2) * 1.15)),
          y: computed(() => this.buttonSize.value * (0.5 + Math.floor(index / 2) * 1.15)),
          button,
        },
      }),
    );
  }
}
