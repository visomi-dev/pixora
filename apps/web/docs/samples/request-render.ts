import { type App, type Container } from 'pixora';

export function dimSelection(app: App, selection: Container): void {
  selection.alpha = 0.5;
  app.requestRender();
}
