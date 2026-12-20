import {
  Camera3D,
  type CameraMode,
  Container3D,
  Mesh3D,
  type Mesh3DOptions,
  Model3D,
  type PointData3D,
  type Scene3DSource,
} from '@pixi/3d';

import { declareDisplayBinding } from '../objects/display-bindings';
import { GameObject } from '../objects/game-object';
import { input } from '../objects/input';

const origin = Object.freeze({ x: 0, y: 0, z: 0 });

/** A glTF source loaded by PixiJS Assets. Use with Pixora's `asset<GltfSource>()`. @experimental */
export type GltfSource = Scene3DSource;

/**
 * Base class for objects in a View3D's 3D tree. Owns the node and its native children.
 *
 * @experimental
 */
export abstract class Object3D<Display extends Container3D = Container3D> extends GameObject<Display> {
  /** Local position in metres. @experimental */
  readonly position = input<Readonly<PointData3D>>(origin);
  /** Local Euler rotation in radians. @experimental */
  readonly rotation = input<Readonly<PointData3D>>(origin);
  /** Local uniform or per-axis scale. @experimental */
  readonly scale = input<number | Readonly<PointData3D>>(1);
  /** Whether to draw the node and its descendants. @experimental */
  readonly visible = input(true);

  protected constructor(display: Display) {
    super(display);

    const transform: { position: Readonly<PointData3D> } = display;

    declareDisplayBinding(this.position, transform, 'position');
  }

  protected override destroyDisplay(): void {
    this.display.destroy({ children: true });
  }
}

/** An empty 3D node for grouping objects and their transforms. @experimental */
export class Container3DObject extends Object3D {
  constructor() {
    super(new Container3D());
  }
}

/** Draws a mesh using caller-owned geometry, material, and textures. @experimental */
export class Mesh3DObject extends Container3DObject {
  #mesh?: Mesh3D;

  /** Supplies the mesh's geometry, material, and rendering options at creation. @experimental */
  readonly options = input.required<Omit<Mesh3DOptions, 'parent' | 'children'>>();

  /** The rendered mesh, available after initialization. @experimental */
  get mesh(): Mesh3D {
    return this.#mesh!;
  }

  override onInit(): void {
    this.#mesh = new Mesh3D(this.options.value);
    this.display.addChild(this.#mesh);
  }
}

/** Creates a model instance that shares resources with its loaded glTF source. @experimental */
export class Model3DObject extends Container3DObject {
  #model?: Model3D;

  /** The retained glTF source to instantiate during initialization. @experimental */
  readonly source = input.required<GltfSource>();

  /** The instantiated model, available after initialization. @experimental */
  get model(): Model3D {
    return this.#model!;
  }

  override onInit(): void {
    this.#model = new Model3D(this.source.value);
    this.display.addChild(this.#model);
  }
}

/** A 3D camera with bindable projection and transform inputs. @experimental */
export class Camera3DObject extends Object3D<Camera3D> {
  /** Perspective or orthographic projection. @experimental */
  readonly mode = input<CameraMode>('perspective');
  /** Vertical field of view in degrees. @experimental */
  readonly fov = input(60);
  /** Magnification of the projection. @experimental */
  readonly zoom = input(1);
  /** Near clipping distance in metres. @experimental */
  readonly near = input(0.1);
  /** Far clipping distance in metres. @experimental */
  readonly far = input(1000);
  /** Half the projection width at a zoom of one, in metres. @experimental */
  readonly orthographicSize = input(5);

  constructor() {
    super(new Camera3D());

    for (const property of ['mode', 'fov', 'zoom', 'near', 'far', 'orthographicSize'] as const) {
      declareDisplayBinding(this[property], this.display, property);
    }
  }
}
