import { computed, ContainerObject, EventBus, GraphicsObject, inject, signal, tween, VirtualGamepad } from 'pixora';

import { drawBody, drawShip } from '../flight-art.js';
import { DragToSteer } from '../flight-controls.js';
import { type Body, GameState, type PlayEvents } from '../game-state.js';
import { BREACH_Y, SHIP_Y, TouchControls, WIDTH } from '../settings.js';
import { AMBER, Button, INK, label, LINE, MINT, MUTED } from '../ui.js';
import { WAVES } from '../waves.js';

import { HarborScene } from './harbor-scene.js';

export class PlayScene extends HarborScene {
  private readonly state = inject(GameState);
  private readonly events = inject<EventBus<PlayEvents>>(EventBus);
  private readonly touch = inject(TouchControls);
  private readonly drawing = new Map<Body, GraphicsObject>();
  private readonly left = computed(() => this.keyboard.isHeld('ArrowLeft').value || this.keyboard.isHeld('KeyA').value);
  private readonly right = computed(
    () => this.keyboard.isHeld('ArrowRight').value || this.keyboard.isHeld('KeyD').value,
  );
  private readonly fire = this.keyboard.isHeld('Space');
  private readonly waveNotice = signal('');
  private readonly waveAlpha = signal(0);
  private readonly shipAlpha = signal(1);
  private readonly alarmAlpha = signal(0);

  private pad?: VirtualGamepad;
  private drag?: DragToSteer;
  private shotRequested = false;

  override onEnter(): void {
    this.state.start();
  }

  override onPause(): void {
    this.drag?.reset();
    this.shotRequested = false;
  }

  override onUpdate(dt: number): void {
    const target = this.drag?.read();
    const keys = Number(this.right.value) - Number(this.left.value);
    const axis = keys || (this.pad?.direction.value.x ?? 0);
    const fire =
      this.shotRequested || this.fire.value || Boolean(this.pad?.buttonsPressed.value.size) || target !== undefined;

    this.state.advance(dt, { axis, fire, target });
    this.shotRequested = false;

    const outcome = this.state.outcome.value;

    if (!outcome) {
      return;
    }

    const score = this.state.score.value;

    this.best.value.value = Math.max(score, this.best.value.value);
    void this.nav.go(outcome, { score, wave: this.state.wave.value + 1 });
  }

  protected override compose(): void {
    this.add(GraphicsObject, {
      inputs: {
        draw: (g) => {
          g.rect(0, 0, WIDTH, 101).fill(0x0b1e2d).rect(0, 640, WIDTH, 100).fill(0x0b1e2d);
          g.moveTo(0, 100).lineTo(WIDTH, 100).moveTo(0, 640).lineTo(WIDTH, 640).stroke({ color: LINE, width: 1 });
          for (let x = 12; x < WIDTH; x += 16) {
            g.moveTo(x, BREACH_Y).lineTo(x + 8, BREACH_Y);
          }

          g.stroke({ color: AMBER, alpha: 0.55, width: 1 });
          g.rect(6, 105, WIDTH - 12, 528).stroke({ color: 0x5a9b9d, alpha: 0.19, width: 1 });
        },
      },
    });

    const field = this.add(ContainerObject);

    field.add(GraphicsObject, { inputs: { x: this.state.shipX, y: SHIP_Y, alpha: this.shipAlpha, draw: drawShip } });
    this.add(GraphicsObject, {
      inputs: {
        alpha: this.alarmAlpha,
        draw: (g) => g.rect(8, 107, WIDTH - 16, 524).stroke({ color: AMBER, width: 4 }),
      },
    });

    if (this.touch) {
      this.drag = this.add(DragToSteer);
    }

    this.addHud();
    this.events.on(
      'spawn',
      (body) => {
        this.drawing.set(
          body,
          field.add(GraphicsObject, {
            inputs: { x: body.x, y: body.y, draw: (g) => drawBody(g, body.kind) },
          }),
        );
      },
      this.scope,
    );
    this.events.on(
      'remove',
      (body) => {
        this.drawing.get(body)?.destroy();
        this.drawing.delete(body);
      },
      this.scope,
    );
    this.events.on('burst', ({ x, y, points }) => this.burst(field, x, y, points), this.scope);
    this.events.on('wave', ({ name }) => this.announce(name), this.scope);
    this.events.on('damage', () => this.flashDamage(), this.scope);

    this.keyboard.onDown((code) => {
      if (code === 'Escape' || code === 'KeyP') {
        void this.nav.pause();
      } else if (code === 'Space') {
        this.shotRequested = true;
      }
    }, this.scope);
  }

  private addHud(): void {
    const score = computed(() => this.state.score.value.toString().padStart(4, '0'));
    const wave = computed(() => `WAVE  ${this.state.wave.value + 1} / ${WAVES.length}`);

    label(this, { text: 'SCORE', x: 19, y: 24, size: 10, color: MUTED });
    label(this, { text: score, x: 19, y: 48, size: 20 });
    label(this, { text: wave, x: 210, y: 27, size: 11, color: MINT, align: 'center' });
    this.add(GraphicsObject, {
      inputs: {
        draw: (g) => {
          for (let i = 0; i < 3; i++) {
            const x = 186 + i * 24;

            g.poly([x, 42, x + 7, 49, x, 56, x - 7, 49])
              .fill(i < this.state.lives.value ? MINT : 0x182f3f)
              .stroke({ color: MINT, width: 1 });
          }
        },
      },
    });
    this.add(Button, {
      inputs: { x: 350, y: 38, width: 102, height: 46, caption: 'Pause', action: () => void this.nav.pause() },
    });
    label(this, { text: 'TIDE LINE', x: 400, y: 564, size: 9, color: AMBER, align: 'right' });
    const fading = this.add(ContainerObject, { inputs: { alpha: this.waveAlpha } });
    const notice = label(fading, { text: this.waveNotice, x: 210, y: 141, size: 19, color: INK, align: 'center' });

    notice.display.style.stroke = { color: 0x0b1e2d, width: 4 };

    if (this.touch) {
      this.pad = this.add(VirtualGamepad, { inputs: { x: 20, y: 653, joystickSize: 72, buttonSize: 34 } });
      label(this, { text: 'STICK TO STEER\nHOLD A BUTTON TO FIRE', x: 202, y: 687, size: 10, color: MUTED });
    } else {
      label(this, {
        text: 'A / D   STEER     ·     SPACE   FIRE     ·     ESC   PAUSE',
        x: 210,
        y: 687,
        align: 'center',
        size: 11,
        color: MUTED,
      });
    }
  }

  private announce(name: string): void {
    this.waveNotice.value = name;
    this.waveAlpha.value = 0;
    tween(
      this.waveAlpha,
      [
        { to: 1, durationMs: 240, easing: 'ease-out' },
        { to: 0, delayMs: 650, durationMs: 260 },
      ],
      this.scope,
    );
  }

  private flashDamage(): void {
    this.shipAlpha.value = 0.25;
    this.alarmAlpha.value = 0.9;
    tween(this.shipAlpha, { to: 1, durationMs: 650 }, this.scope);
    tween(this.alarmAlpha, { to: 0, durationMs: 450 }, this.scope);
  }

  private burst(field: ContainerObject, x: number, y: number, points: number): void {
    const progress = signal(0);
    const flash = field.add(ContainerObject, {
      inputs: { x, y, alpha: computed(() => 1 - progress.value) },
    });

    flash.add(GraphicsObject, {
      inputs: { draw: (g) => g.circle(0, 0, 6 + progress.value * 28).stroke({ color: MINT, width: 1.75 }) },
    });

    if (points) {
      label(flash, { text: `+${points}`, x: 0, y: -21, size: 11, color: INK, align: 'center' });
    }

    tween(progress, { to: 1, durationMs: 310, easing: 'ease-out', onComplete: () => flash.destroy() }, flash.scope);
  }
}
