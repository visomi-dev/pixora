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
  /** Local position in metres. Defaults to the origin. */
  readonly position = input<Readonly<PointData3D>>(origin);
  /** Local Euler rotation in radians. Defaults to zero on all axes. */
  readonly rotation = input<Readonly<PointData3D>>(origin);
  /** Local uniform or per-axis scale. Defaults to one. */
  readonly scale = input<number | Readonly<PointData3D>>(1);
  /** Whether to draw the node and its descendants. Defaults to true. */
  readonly visible = input(true);

  /** Takes ownership of the node and binds position along with the shared transform inputs. */
  protected constructor(display: Display) {
    super(display);

    const transform: { position: Readonly<PointData3D> } = display;

    declareDisplayBinding(this.position, transform, 'position');
  }

  /** Destroys the owned node and remaining native children. */
  protected override destroyDisplay(): void {
    this.display.destroy({ children: true });
  }
}

/** An empty 3D node for grouping objects and their transforms. @experimental */
export class Container3DObject extends Object3D {
  /** Creates an owned, initially empty 3D container. */
  constructor() {
    super(new Container3D());
  }
}

/** Draws a mesh using caller-owned geometry, material, and textures. @experimental */
export class Mesh3DObject extends Container3DObject {
  #mesh?: Mesh3D;

  /** Required geometry, material, and options. Read once during initialization. */
  readonly options = input.required<Omit<Mesh3DOptions, 'parent' | 'children'>>();

  /** The owned mesh, available after initialization. */
  get mesh(): Mesh3D {
    return this.#mesh!;
  }

  /** Creates and attaches the owned mesh after its required options connect. */
  override onInit(): void {
    this.#mesh = new Mesh3D(this.options.value);
    this.display.addChild(this.#mesh);
  }
}

/** Creates a model instance that shares resources with its loaded glTF source. @experimental */
export class Model3DObject extends Container3DObject {
  #model?: Model3D;

  /** Required retained glTF source. Keep the source loaded for the model's lifetime. */
  readonly source = input.required<GltfSource>();

  /** The owned model instance, available after initialization. */
  get model(): Model3D {
    return this.#model!;
  }

  /** Instantiates and attaches the model after the source input connects. */
  override onInit(): void {
    this.#model = new Model3D(this.source.value);
    this.display.addChild(this.#model);
  }
}

/** A 3D camera with bindable projection and transform inputs. @experimental */
export class Camera3DObject extends Object3D<Camera3D> {
  /** Perspective or orthographic projection. Defaults to perspective. */
  readonly mode = input<CameraMode>('perspective');
  /** Vertical field of view in degrees for perspective projection. Defaults to 60. */
  readonly fov = input(60);
  /** Magnification of the projection. Defaults to one. */
  readonly zoom = input(1);
  /** Near clipping distance in metres. Defaults to 0.1. */
  readonly near = input(0.1);
  /** Far clipping distance in metres. Defaults to 1000. */
  readonly far = input(1000);
  /** Half the orthographic projection width at a zoom of one, in metres. Defaults to 5. */
  readonly orthographicSize = input(5);

  /** Creates an owned camera and binds the projection settings to its inputs. */
  constructor() {
    super(new Camera3D());

    for (const property of ['mode', 'fov', 'zoom', 'near', 'far', 'orthographicSize'] as const) {
      declareDisplayBinding(this[property], this.display, property);
    }
  }
}
