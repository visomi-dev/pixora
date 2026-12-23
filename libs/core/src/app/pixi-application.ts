import { Application, type ApplicationOptions, type ColorSource } from 'pixi.js';

/** Rendering options exposed by Pixora. */
export type AppRendererOptions = {
  /** Clear color behind the scenes and in the letterbox. Defaults to black. */
  background?: ColorSource;
  /** Enables antialiasing where the renderer supports it. Defaults to false. */
  antialias?: boolean;
  /** Selects one renderer. By default Pixora tries WebGPU, then WebGL with WebGL2 preferred. */
  preference?: 'webgpu' | 'webgl';
};

function disposeFailedApplication(pixi: Application): void {
  if (pixi.renderer) {
    pixi.destroy({ removeView: true }, { children: true });
  } else {
    pixi.stage.destroy({ children: true });
  }
}

export async function initPixiApplication(
  mount: HTMLElement,
  size: Pick<ApplicationOptions, 'width' | 'height' | 'resolution'>,
  options: AppRendererOptions = {},
): Promise<Application> {
  const preferences = options.preference ? [options.preference] : (['webgpu', 'webgl'] as const);
  const errors: unknown[] = [];

  for (const preference of preferences) {
    const pixi = new Application();
    const canvas = mount.ownerDocument.createElement('canvas');

    try {
      await pixi.init({
        ...size,
        canvas,
        autoDensity: true,
        autoStart: false,
        sharedTicker: false,
        background: options.background ?? 0x000000,
        antialias: options.antialias ?? false,
        preference: [preference],
        preferWebGLVersion: 2,
      });

      return pixi;
    } catch (error) {
      errors.push(new Error(`PixiJS ${preference} initialization failed.`, { cause: error }));

      try {
        disposeFailedApplication(pixi);
      } catch (cleanupError) {
        errors.push(cleanupError);
      } finally {
        canvas.remove();
      }
    }
  }

  throw new AggregateError(errors, `Could not initialize a PixiJS renderer (tried ${preferences.join(', ')}).`);
}
