import { type Container3D, type PointData3D, View3D as PixiView3D } from '@pixi/3d';
import { untracked } from '@preact/signals-core';
import { type Container, Point } from 'pixi.js';

import { UpdateAnchors } from '../app/update-anchors';
import { RenderRequest } from '../app/render-request';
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
 * @example
 * ```ts
 * import { Scene } from 'pixora';
 * import { Camera3DObject, View3D } from 'pixora/3d';
 *
 * class Diorama extends Scene {
 *   override onInit() {
 *     const view = this.add(View3D, { inputs: { width: 320, height: 180 } });
 *     const camera = view.add(Camera3DObject, {
 *       inputs: { position: { x: 0, y: 0, z: 5 } },
 *     });
 *     view.useCamera(camera);
 *   }
 * }
 * ```
 */
export class View3D extends PixiObject<PixiView3D> {
  private readonly updateAnchors = inject(UpdateAnchors);
  private readonly requestRender = inject(RenderRequest);
  private readonly defaultCamera = this.display.camera;

  private releaseCamera?: () => void;

  /** View width in logical pixels before the display transform. Defaults to 256. */
  readonly width = input(256);
  /** View height in logical pixels before the display transform. Defaults to 256. */
  readonly height = input(256);

  /** Creates the owned 3D view and binds its render dimensions to the size inputs. */
  constructor() {
    super(new PixiView3D());

    declareDisplayBinding(this.width, this.display, 'width');
    declareDisplayBinding(this.height, this.display, 'height');
  }

  /**
   * Selects a camera already added to this view. Its disposal restores the default if it is still selected.
   * @throws If the view or camera is disposed, or the camera belongs to another view.
   *
   * @experimental
   */
  useCamera(camera: Camera3DObject): void {
    if (this.scope.disposed || camera.scope.disposed || camera.display.view3d !== this.display) {
      throw new Error('Add a live camera to this View3D before selecting it.');
    }

    this.releaseCamera?.();
    this.display.camera = camera.display;
    this.requestRender();
    this.releaseCamera = camera.scope.onDestroy(() => {
      if (this.display.camera === camera.display) {
        this.display.camera = this.defaultCamera;
        this.requestRender();
      }

      this.releaseCamera = undefined;
    });
  }

  /**
   * Places a 2D object at a world-space point after bindings and layout, before PixiJS renders.
   * Both displays must be onstage to project. Hides the target when projection fails.
   * Disposing either object stops anchoring. The returned function stops it early
   * and leaves the last position and visibility in place.
   *
   * @param target - The 2D object to position in its parent's local space.
   * @param worldPoint - Reads the current 3D world-space coordinates before render.
   * @throws If either object is disposed.
   *
   * @experimental
   */
  anchor(target: GameObject<Container>, worldPoint: () => Readonly<PointData3D>): () => void {
    if (this.scope.disposed || target.scope.disposed) {
      throw new Error('Anchoring requires a live View3D and 2D game object.');
    }

    const point = new Point();
    const local = new Point();
    const project = (stage: Container) => {
      const { display } = target;
      const view = this.display;

      if (!display.parent || !isOnStage(display, stage) || !isOnStage(view, stage)) {
        return;
      }

      const projected = view.width > 0 && view.height > 0 ? view.worldToScreen(untracked(worldPoint), point) : null;
      const visible = projected !== null;

      if (projected) {
        display.parent.toLocal(projected, undefined, local);

        if (display.x !== local.x || display.y !== local.y) {
          display.position.copyFrom(local);
          this.requestRender();
        }
      }

      if (display.visible === visible) {
        return;
      }

      display.visible = visible;
      this.requestRender();
    };

    this.updateAnchors.add(project);

    const stop = () => {
      this.updateAnchors.delete(project);
      unregisterView();
      unregisterTarget();
    };
    const unregisterView = this.scope.onDestroy(stop);
    const unregisterTarget = target.scope.onDestroy(stop);

    return stop;
  }

  /** Routes game object children to the 3D root inside the 2D view. */
  protected override get childDisplay(): Container3D {
    return this.display.root;
  }

  /** Releases the view and its remaining native children after managed child teardown. */
  protected override destroyDisplay(): void {
    this.display.destroy({ children: true });
  }
}
