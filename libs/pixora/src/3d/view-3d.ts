import { type Container3D, type PointData3D, View3D as PixiView3D } from '@pixi/3d';
import { type Container, Point } from 'pixi.js';

import { BeforeRender } from '../app/before-render';
import { inject } from '../di/injector';
import { declareDisplayBinding } from '../objects/display-bindings';
import type { GameObject } from '../objects/game-object';
import { input } from '../objects/input';
import { PixiObject } from '../objects/pixi-objects';

import type { Camera3DObject } from './objects-3d';

function isOnStage(display: Container, stage: Container): boolean {
  for (let node: Container | null = display; node; node = node.parent) {
    if (node === stage) {
      return true;
    }
  }

  return false;
}

/**
 * A 2D display that draws and owns a 3D scene. Add it to a 2D scene and use add() for its 3D children.
 * Uses the app's renderer. Import this entry before creating the app so PixiJS can register its 3D extensions.
 *
 * @experimental
 */
export class View3D extends PixiObject<PixiView3D> {
  private readonly beforeRender = inject(BeforeRender);
  private readonly defaultCamera = this.display.camera;

  private releaseCamera?: () => void;

  /** View width in logical pixels before the display transform. @experimental */
  readonly width = input(256);
  /** View height in logical pixels before the display transform. @experimental */
  readonly height = input(256);

  constructor() {
    super(new PixiView3D());

    declareDisplayBinding(this.width, this.display, 'width');
    declareDisplayBinding(this.height, this.display, 'height');
  }

  /**
   * Selects a camera already added to this view. Its disposal restores the default if it is still selected.
   *
   * @experimental
   */
  useCamera(camera: Camera3DObject): void {
    if (this.scope.disposed || camera.scope.disposed || camera.display.view3d !== this.display) {
      throw new Error('Add a live camera to this View3D before selecting it.');
    }

    this.releaseCamera?.();
    this.display.camera = camera.display;
    this.releaseCamera = camera.scope.onDestroy(() => {
      if (this.display.camera === camera.display) {
        this.display.camera = this.defaultCamera;
      }

      this.releaseCamera = undefined;
    });
  }

  /**
   * Places a 2D object at a world-space point after bindings and layout, before PixiJS renders.
   * Owns the target's position and visibility while active. Returns a function to stop anchoring.
   *
   * @experimental
   */
  anchor(target: GameObject<Container>, worldPoint: () => Readonly<PointData3D>): () => void {
    if (this.scope.disposed || target.scope.disposed) {
      throw new Error('Anchoring requires a live View3D and 2D game object.');
    }

    const point = new Point();
    const project = (stage: Container) => {
      const { display } = target;
      const view = this.display;

      if (!display.parent || !isOnStage(display, stage) || !isOnStage(view, stage)) {
        return;
      }

      const projected = view.width > 0 && view.height > 0 ? view.worldToScreen(worldPoint(), point) : null;

      display.visible = projected !== null;

      if (projected) {
        display.parent.toLocal(projected, undefined, display.position);
      }
    };

    this.beforeRender.add(project);

    const stop = () => {
      this.beforeRender.delete(project);
      unregisterView();
      unregisterTarget();
    };
    const unregisterView = this.scope.onDestroy(stop);
    const unregisterTarget = target.scope.onDestroy(stop);

    return stop;
  }

  protected override get childDisplay(): Container3D {
    return this.display.root;
  }

  protected override destroyDisplay(): void {
    this.display.destroy({ children: true });
  }
}
